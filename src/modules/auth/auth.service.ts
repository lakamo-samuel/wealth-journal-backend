import { createHash, createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';

import bcrypt from 'bcryptjs';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import jwt, { type JwtPayload } from 'jsonwebtoken';

import { env } from '../../config/env.js';
import { db } from '../../database/index.js';
import { authSessions } from '../../database/schema/auth-sessions.js';
import { pushTokens } from '../../database/schema/challenges.js';
import { assetValuations, liabilityPayments } from '../../database/schema/financial.js';
import { passwordResetCodes } from '../../database/schema/password-reset-codes.js';
import { userSettings, users } from '../../database/schema/users.js';
import { requireAccount } from '../../utils/account.js';
import { avatarOf } from '../../utils/avatar.js';
import { HttpError } from '../../utils/http-error.js';
import type { ChangePasswordInput, ForgotPasswordInput, LoginInput, RegisterInput, ResetPasswordInput } from './auth.schemas.js';
import { sendPasswordChangedNotice } from './password-reset-email.js';

const passwordCost = 12;
const resetCodeLifetimeMs = 10 * 60 * 1000;
const resetCodeCooldownMs = 60 * 1000;
const resetCodeMaxAttempts = 5;

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

type TokenPair = {
  accessToken: string;
  refreshToken: string;
  accessExpiresIn: number;
  session: {
    userId: string;
    tokenId: string;
    familyId: string;
    tokenHash: string;
    expiresAt: Date;
  };
};

function publicTokens(tokens: TokenPair) {
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    accessExpiresIn: tokens.accessExpiresIn,
  };
}

type RefreshClaims = JwtPayload & {
  tokenUse: 'refresh';
  familyId: string;
  sub: string;
  jti: string;
};

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function tokensMatch(left: string, right: string) {
  const leftBuffer = Buffer.from(left, 'hex');
  const rightBuffer = Buffer.from(right, 'hex');
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function hashResetCode(userId: string, code: string) {
  return createHmac('sha256', env.PASSWORD_RESET_SECRET ?? env.ACCESS_TOKEN_SECRET)
    .update(`${userId}:${code}`)
    .digest('hex');
}

function createTokenPair(userId: string, familyId: string = randomUUID()): TokenPair {
  const tokenId = randomUUID();
  const refreshExpiresIn = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60;
  const refreshToken = jwt.sign(
    { tokenUse: 'refresh', familyId },
    env.REFRESH_TOKEN_SECRET,
    { subject: userId, jwtid: tokenId, expiresIn: refreshExpiresIn }
  );

  return {
    accessToken: jwt.sign({ tokenUse: 'access' }, env.ACCESS_TOKEN_SECRET, {
      subject: userId,
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    }),
    refreshToken,
    accessExpiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    session: {
      userId,
      tokenId,
      familyId,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + refreshExpiresIn * 1000),
    },
  };
}

function verifyRefreshToken(token: string, ignoreExpiration = false): RefreshClaims {
  try {
    const payload = jwt.verify(token, env.REFRESH_TOKEN_SECRET, { ignoreExpiration });
    if (
      typeof payload === 'string' ||
      payload.tokenUse !== 'refresh' ||
      typeof payload.sub !== 'string' ||
      typeof payload.jti !== 'string' ||
      typeof payload.familyId !== 'string'
    ) {
      throw new Error('Invalid refresh claims');
    }
    return payload as RefreshClaims;
  } catch {
    throw new HttpError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired');
  }
}

export function safeUser(user: typeof users.$inferSelect) {
  return { id: user.id, email: user.email, displayName: user.displayName, avatar: avatarOf(user.id, user.avatar) };
}

/** Starts a signed-in session for a new device. */
async function startSession(executor: Pick<typeof db, 'insert'>, user: typeof users.$inferSelect) {
  const tokens = createTokenPair(user.id);
  await executor.insert(authSessions).values(tokens.session);
  return { user: safeUser(user), tokens: publicTokens(tokens) };
}

/** Signs every device out. Their push addresses go too, so that signed-out phones stop receiving notifications. */
async function revokeSessions(executor: Pick<typeof db, 'update' | 'delete'>, userId: string) {
  await executor
    .update(authSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(authSessions.userId, userId), isNull(authSessions.revokedAt)));
  await executor.delete(pushTokens).where(eq(pushTokens.userId, userId));
}

/** Locks the account and confirms the person using it knows its password. */
async function requirePassword(transaction: Transaction, userId: string, password: string) {
  const [record] = await transaction.select().from(users).where(eq(users.id, userId)).for('update').limit(1);
  const user = requireAccount(record);
  // Not a 401: the session itself is valid, so the app must not try to refresh it.
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(403, 'INCORRECT_PASSWORD', 'Your current password is incorrect');
  }
  return user;
}

async function notifyPasswordChanged(email: string) {
  await sendPasswordChangedNotice(email).catch(() => console.error('Password change notice email could not be sent'));
}

function isUniqueViolation(error: unknown) {
  // Drizzle wraps the PostgreSQL error and exposes it as the cause.
  const cause = error instanceof Error ? error.cause : undefined;
  return cause instanceof Error && 'code' in cause && cause.code === '23505';
}

export async function register(input: RegisterInput) {
  const email = input.email.toLowerCase();
  const passwordHash = await bcrypt.hash(input.password, passwordCost);

  try {
    return await db.transaction(async (transaction) => {
      const [user] = await transaction
        .insert(users)
        .values({ email, displayName: input.displayName, passwordHash })
        .returning();
      await transaction.insert(userSettings).values({ userId: user.id });

      return startSession(transaction, user);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists');
    }
    throw error;
  }
}

const maxFailedLogins = 5;
const lockMinutes = 15;
// Compared against when the email is unknown, so that answering takes as long either way and does not reveal
// which emails have accounts.
const unknownUserHash = bcrypt.hashSync('not a real password', 10);

export async function login(input: LoginInput) {
  const email = input.email.toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const passwordMatches = await bcrypt.compare(input.password, user?.passwordHash ?? unknownUserHash);
  if (!user) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
    throw new HttpError(429, 'ACCOUNT_LOCKED', `Too many wrong passwords. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}, or reset your password.`);
  }

  if (!passwordMatches) {
    // Counted in the database itself, so attempts made at the same moment cannot slip past the limit.
    const [counted] = await db
      .update(users)
      .set({ failedLoginCount: sql`${users.failedLoginCount} + 1` })
      .where(eq(users.id, user.id))
      .returning({ failedLoginCount: users.failedLoginCount });
    if (counted.failedLoginCount >= maxFailedLogins) {
      await db.update(users).set({ failedLoginCount: 0, lockedUntil: new Date(Date.now() + lockMinutes * 60_000) }).where(eq(users.id, user.id));
    }
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
  }

  if (user.failedLoginCount || user.lockedUntil) {
    await db.update(users).set({ failedLoginCount: 0, lockedUntil: null }).where(eq(users.id, user.id));
  }
  return startSession(db, user);
}

export async function createPasswordResetCode(input: ForgotPasswordInput) {
  const email = input.email.toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user) return null;

  const since = new Date(Date.now() - resetCodeCooldownMs);
  const [recentCode] = await db
    .select({ id: passwordResetCodes.id })
    .from(passwordResetCodes)
    .where(and(eq(passwordResetCodes.userId, user.id), gt(passwordResetCodes.createdAt, since)))
    .limit(1);
  if (recentCode) return null;

  const code = randomInt(0, 100_000_000).toString().padStart(8, '0');
  const codeHash = hashResetCode(user.id, code);
  const now = new Date();

  await db.transaction(async (transaction) => {
    await transaction
      .update(passwordResetCodes)
      .set({ usedAt: now })
      .where(and(eq(passwordResetCodes.userId, user.id), isNull(passwordResetCodes.usedAt)));
    await transaction.insert(passwordResetCodes).values({
      userId: user.id,
      codeHash,
      expiresAt: new Date(now.getTime() + resetCodeLifetimeMs),
    });
  });

  return { email: user.email, code, codeHash };
}

export async function invalidatePasswordResetCode(email: string, codeHash: string) {
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email.toLowerCase())).limit(1);
  if (!user) return;
  await db
    .update(passwordResetCodes)
    .set({ usedAt: new Date() })
    .where(and(eq(passwordResetCodes.userId, user.id), eq(passwordResetCodes.codeHash, codeHash), isNull(passwordResetCodes.usedAt)));
}

export async function resetPassword(input: ResetPasswordInput) {
  const email = input.email.toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user) throw new HttpError(400, 'INVALID_RESET_CODE', 'The reset code is invalid or has expired');

  const now = new Date();
  const reset = await db.transaction(async (transaction) => {
    const [record] = await transaction
      .select()
      .from(passwordResetCodes)
      .where(and(eq(passwordResetCodes.userId, user.id), isNull(passwordResetCodes.usedAt)))
      .orderBy(desc(passwordResetCodes.createdAt))
      .for('update')
      .limit(1);

    if (!record) return false;
    if (record.expiresAt.getTime() <= now.getTime() || record.attempts >= resetCodeMaxAttempts) {
      await transaction.update(passwordResetCodes).set({ usedAt: now }).where(eq(passwordResetCodes.id, record.id));
      return false;
    }

    const providedHash = hashResetCode(user.id, input.code);
    if (!tokensMatch(record.codeHash, providedHash)) {
      const attempts = record.attempts + 1;
      await transaction
        .update(passwordResetCodes)
        .set({ attempts, ...(attempts >= resetCodeMaxAttempts ? { usedAt: now } : {}) })
        .where(eq(passwordResetCodes.id, record.id));
      return false;
    }

    const passwordHash = await bcrypt.hash(input.password, passwordCost);
    // A reset proves who they are, so it also lifts any lock from wrong passwords.
    await transaction.update(users).set({ passwordHash, failedLoginCount: 0, lockedUntil: null, updatedAt: now }).where(eq(users.id, user.id));
    await transaction
      .update(passwordResetCodes)
      .set({ usedAt: now })
      .where(and(eq(passwordResetCodes.userId, user.id), isNull(passwordResetCodes.usedAt)));
    await revokeSessions(transaction, user.id);
    return true;
  });

  if (!reset) throw new HttpError(400, 'INVALID_RESET_CODE', 'The reset code is invalid or has expired');
  void notifyPasswordChanged(user.email);
}

/** Signs out every device and returns a new session for the one that made the change. */
export async function changePassword(userId: string, input: ChangePasswordInput) {
  const result = await db.transaction(async (transaction) => {
    const user = await requirePassword(transaction, userId, input.currentPassword);
    const now = new Date();
    await transaction
      .update(users)
      .set({ passwordHash: await bcrypt.hash(input.newPassword, passwordCost), updatedAt: now })
      .where(eq(users.id, userId));
    await transaction
      .update(passwordResetCodes)
      .set({ usedAt: now })
      .where(and(eq(passwordResetCodes.userId, userId), isNull(passwordResetCodes.usedAt)));
    await revokeSessions(transaction, userId);
    return startSession(transaction, user);
  });

  void notifyPasswordChanged(result.user.email);
  return result;
}

export async function logoutEverywhere(userId: string) {
  await revokeSessions(db, userId);
}

/** Permanently removes the account and every record that belongs to it. */
export async function deleteAccount(userId: string, password: string) {
  await db.transaction(async (transaction) => {
    await requirePassword(transaction, userId, password);
    // Valuations and payments restrict deletion of their asset or liability, so they must go first.
    await transaction.delete(assetValuations).where(eq(assetValuations.userId, userId));
    await transaction.delete(liabilityPayments).where(eq(liabilityPayments.userId, userId));
    await transaction.delete(users).where(eq(users.id, userId));
  });
}

export async function refresh(rawToken: string) {
  const claims = verifyRefreshToken(rawToken);
  const presentedHash = hashToken(rawToken);

  const result = await db.transaction(async (transaction) => {
    const [session] = await transaction
      .select()
      .from(authSessions)
      .where(eq(authSessions.tokenId, claims.jti))
      .for('update')
      .limit(1);

    if (!session) return null;

    if (
      session.revokedAt ||
      session.userId !== claims.sub ||
      session.familyId !== claims.familyId ||
      !tokensMatch(session.tokenHash, presentedHash)
    ) {
      await transaction
        .update(authSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(authSessions.familyId, session.familyId), isNull(authSessions.revokedAt)));
      return null;
    }

    if (session.expiresAt.getTime() <= Date.now()) return null;

    const [user] = await transaction.select().from(users).where(eq(users.id, session.userId)).limit(1);
    if (!user) return null;

    const tokens = createTokenPair(user.id, session.familyId);
    await transaction
      .update(authSessions)
      .set({ revokedAt: new Date(), replacedByTokenId: tokens.session.tokenId })
      .where(eq(authSessions.id, session.id));
    await transaction.insert(authSessions).values(tokens.session);

    return { user: safeUser(user), tokens: publicTokens(tokens) };
  });

  if (!result) {
    throw new HttpError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or has been revoked');
  }

  return result;
}

export async function logout(rawToken: string) {
  const claims = verifyRefreshToken(rawToken, true);
  await db
    .update(authSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(authSessions.tokenId, claims.jti), isNull(authSessions.revokedAt)));
}

export function verifyAccessToken(token: string) {
  try {
    const payload = jwt.verify(token, env.ACCESS_TOKEN_SECRET);
    if (
      typeof payload === 'string' ||
      payload.tokenUse !== 'access' ||
      typeof payload.sub !== 'string'
    ) {
      throw new Error('Invalid access claims');
    }
    return { userId: payload.sub };
  } catch {
    throw new HttpError(401, 'INVALID_ACCESS_TOKEN', 'Access token is invalid or expired');
  }
}
