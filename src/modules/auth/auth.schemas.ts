import { z } from 'zod';

const emailSchema = z.string().trim().email().max(320);
const passwordSchema = z
  .string()
  .min(12)
  .max(72)
  .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, {
    message: 'Password must be at most 72 bytes',
  });

const existingPasswordSchema = z.string().min(1).max(72);

const displayNameSchema = z.string().trim().min(2).max(80);

// Base64 of every JPEG starts with /9j/. The app sends about 40 KB, so this limit only stops misuse.
const photoSchema = z.string().max(150_000).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/, 'Use a JPEG image');
// The name of an avatar that ships with the app.
const avatarNameSchema = z.string().regex(/^avatar-\d{1,2}$/);

export const updateProfileSchema = z
  .object({ displayName: displayNameSchema, avatar: z.union([photoSchema, avatarNameSchema]).nullable() })
  .partial()
  .refine((input) => Object.keys(input).length > 0, { message: 'Nothing to update' });

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: existingPasswordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: existingPasswordSchema,
  newPassword: passwordSchema,
});

export const deleteAccountSchema = z.object({ password: existingPasswordSchema });

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  email: emailSchema,
  code: z.string().regex(/^\d{8}$/, 'Enter the 8-digit reset code'),
  password: passwordSchema,
});

export const refreshSchema = z.object({ refreshToken: z.string().min(1) });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
