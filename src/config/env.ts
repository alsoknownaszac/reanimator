import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default('0.0.0.0'),
  CORS_ORIGINS: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').map((o) => o.trim()) : false)),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  TRUST_PROXY_HOPS: z.coerce.number().default(1),
  RATE_LIMIT_UPLOADS: z.coerce.number().default(20),
  RATE_LIMIT_COMPUTE: z.coerce.number().default(60),
  // Worker pool and limits
  WORKER_POOL_SIZE: z.coerce
    .number()
    .default(2)
    .transform((val, ctx) => {
      // If NODE_ENV=production on a small instance, default to 1
      if (process.env.NODE_ENV === 'production' && !process.env.WORKER_POOL_SIZE) {
        return 1;
      }
      return val;
    }),
  MAX_QUEUE: z.coerce.number().default(10),
  MAX_FORMULA_CELLS: z.coerce.number().default(20000),
  MAX_SHEETS: z.coerce.number().default(100),
  ANALYSE_TIMEOUT_MS: z.coerce.number().default(20000),
  REANIMATE_TIMEOUT_MS: z.coerce.number().default(45000),
  SCENARIO_BUDGET_MS: z.coerce.number().default(15000),
  MAX_RSS_GUARD_MB: z.coerce.number().optional(),
  MAX_QUEUE_WAIT_MS: z.coerce.number().default(30000),
  WORKER_MAX_HEAP_MB: z.coerce.number().optional(),
  // Optional: shows a "Join the waitlist" link on the home page
  WAITLIST_URL: z.string().url().optional(),
  // What-if scenarios per conversion. The demo server (512 MB, 0.1 CPU) runs a fixed
  // small number; self-hosted servers can run up to 500.
  SCENARIOS_CAP: z.coerce
    .number()
    .int()
    .min(0)
    .max(500)
    .optional()
    .transform((v) => v ?? (process.env.NODE_ENV === 'production' ? 15 : 500)),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(): Env {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error(`Invalid environment variable: ${result.error.message}`);
    process.exit(1);
  }
  return result.data;
}
