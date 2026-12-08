import { z } from 'zod';

const EnvironmentSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
    JWT_SECRET: z.string().min(32),
    JWT_ISSUER: z.string().default('service-request-tracker'),
    SMTP_HOST: z.string().default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    SMTP_FROM: z.email().default('service-requests@acme.local'),
    CORS_ORIGIN: z.url().default('http://localhost:5173'),
    /** Requests allowed per IP per minute (the credential routes have their own, tighter limit). */
    THROTTLE_LIMIT: z.coerce.number().int().min(1).default(100),
    /** Number of reverse proxies in front of the API (0 = none). Needed for correct client IPs. */
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
    REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30_000),
  })
  .superRefine((env, context) => {
    if (env.NODE_ENV !== 'production') return;
    if (
      env.JWT_SECRET.length < 48 ||
      /local-development|change-this|changeme|secret$/i.test(env.JWT_SECRET)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message:
          'In production JWT_SECRET must be a random value of at least 48 characters (not the example value).',
      });
    }
  });

export type AppEnvironment = z.infer<typeof EnvironmentSchema>;

export function validateEnvironment(
  environment: Record<string, unknown>,
): AppEnvironment {
  const result = EnvironmentSchema.safeParse(environment);

  if (!result.success) {
    throw new Error(
      `Invalid environment configuration: ${z.prettifyError(result.error)}`,
    );
  }

  return result.data;
}
