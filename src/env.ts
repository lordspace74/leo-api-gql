import { z } from 'zod'

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  // HS256 keys should carry >= 256 bits of entropy; 32+ chars is the floor.
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
})

export type Env = z.infer<typeof envSchema>

/**
 * Validate an environment source. Throws an aggregated, readable error listing
 * every invalid/missing variable. Exported for testing; the app uses `env`.
 */
export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source)
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n')
    throw new Error(`Invalid environment variables:\n${details}`)
  }
  return result.data
}

/** Validated, typed environment. Importing this fails fast at startup. */
export const env = parseEnv()
