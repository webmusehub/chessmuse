import { z } from 'zod';
import { TimeControlPresetIdSchema, type TimeControlPresetId } from '@chessmuse/contracts';

const ServerEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  ALLOWED_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((val) =>
      val
        .split(',')
        .map((origin) => origin.trim().replace(/\/+$/, ''))
        .filter((origin) => origin.length > 0),
    ),
  MAX_ACTIVE_GAMES: z.coerce.number().int().min(1).max(500).default(20),
  ENABLE_PUBLIC_QUEUES: z
    .string()
    .default('rapid_10_0')
    .transform((val) => {
      const items = val
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      const valid: TimeControlPresetId[] = [];
      for (const item of items) {
        const parsed = TimeControlPresetIdSchema.safeParse(item);
        if (parsed.success) valid.push(parsed.data);
      }
      return valid.length > 0 ? valid : (['rapid_10_0'] as TimeControlPresetId[]);
    }),
  ENABLE_RANKED_QUEUE: z
    .string()
    .default('false')
    .transform((val) => val.toLowerCase() === 'true'),
  START_ANCHOR_DELAY_MS: z.coerce.number().int().min(0).max(10_000).default(3000),
  RESERVATION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(15_000),
  SUPABASE_URL: z.string().url().optional().or(z.literal('')),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(''),
  DATABASE_URL: z.string().optional().default(''),
});

export type ServerEnv = z.infer<typeof ServerEnvSchema>;

/**
 * Parses and validates server environment variables.
 */
export function loadServerEnv(source: NodeJS.ProcessEnv = process.env): ServerEnv {
  return ServerEnvSchema.parse(source);
}
