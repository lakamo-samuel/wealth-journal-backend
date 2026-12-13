import { Router } from 'express';
import rateLimit from 'express-rate-limit';

import { forgotPasswordSchema, loginSchema, refreshSchema, registerSchema, resetPasswordSchema } from './auth.schemas.js';
import { createPasswordResetCode, invalidatePasswordResetCode, login, logout, refresh, register, resetPassword } from './auth.service.js';
import { sendPasswordResetCode } from './password-reset-email.js';

export const authRouter = Router();

authRouter.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  })
);

const forgotPasswordRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

const resetPasswordRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

authRouter.post('/register', async (request, response) => {
  const input = registerSchema.parse(request.body);
  const result = await register(input);
  response.status(201).json({ data: result });
});

authRouter.post('/forgot-password', forgotPasswordRateLimit, async (request, response) => {
  const startedAt = Date.now();
  const input = forgotPasswordSchema.parse(request.body);
  const resetCode = await createPasswordResetCode(input);
  const minimumResponseMs = 200;
  const remainingDelay = minimumResponseMs - (Date.now() - startedAt);
  if (remainingDelay > 0) await new Promise((resolve) => setTimeout(resolve, remainingDelay));

  response.status(202).json({
    data: { message: 'If an account exists for this email, a reset code will be sent.' },
  });

  if (resetCode) {
    void sendPasswordResetCode(resetCode.email, resetCode.code).catch(async () => {
      await invalidatePasswordResetCode(resetCode.email, resetCode.codeHash).catch(() => undefined);
      console.error('Password reset email could not be sent');
    });
  }
});

authRouter.post('/reset-password', resetPasswordRateLimit, async (request, response) => {
  const input = resetPasswordSchema.parse(request.body);
  await resetPassword(input);
  response.status(200).json({ data: { message: 'Password reset successfully. Sign in with your new password.' } });
});

authRouter.post('/login', async (request, response) => {
  const input = loginSchema.parse(request.body);
  const result = await login(input);
  response.status(200).json({ data: result });
});

authRouter.post('/refresh', async (request, response) => {
  const input = refreshSchema.parse(request.body);
  const result = await refresh(input.refreshToken);
  response.status(200).json({ data: result });
});

authRouter.post('/logout', async (request, response) => {
  const input = refreshSchema.parse(request.body);
  await logout(input.refreshToken);
  response.status(204).end();
});
