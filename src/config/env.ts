import 'dotenv/config';
import { z } from 'zod';

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().url(),
  CORS_ORIGINS: z.string().default('http://localhost:8081'),
  /**
   * How many proxies sit in front of the server, such as a hosting platform's load balancer. Without it every
   * request seems to come from the proxy, so rate limits would be shared by all users. 0 when run directly.
   */
  /** Shown in the privacy policy and terms as the way to reach whoever runs the app. */
  SUPPORT_EMAIL: z.preprocess((value) => value === '' ? undefined : value, z.email().optional()),
  /** The person or company that runs the app, as named in the privacy policy and terms. */
  OPERATOR_NAME: z.string().trim().min(1).default('the Wealth Journal team'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  ACCESS_TOKEN_SECRET: z.string().min(32),
  REFRESH_TOKEN_SECRET: z.string().min(32),
  PASSWORD_RESET_SECRET: z.string().min(32).optional(),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  RESEND_API_KEY: z.preprocess((value) => value === '' ? undefined : value, z.string().min(1).optional()),
  EMAIL_FROM: z.preprocess((value) => value === '' ? undefined : value, z.string().min(3).optional()),
});

const result = environmentSchema.superRefine((values, context) => {
  if (values.RESEND_API_KEY && !values.EMAIL_FROM) {
    context.addIssue({ code: 'custom', path: ['EMAIL_FROM'], message: 'EMAIL_FROM is required when RESEND_API_KEY is set' });
  }
  if (values.NODE_ENV === 'production' && (!values.RESEND_API_KEY || !values.EMAIL_FROM)) {
    context.addIssue({ code: 'custom', path: ['RESEND_API_KEY'], message: 'Configure Resend email delivery in production' });
  }
}).safeParse(process.env);

if (!result.success) {
  const issues = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid backend environment: ${issues.join('; ')}`);
}

export const env = result.data;
