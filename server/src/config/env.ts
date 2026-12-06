import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(8787),
  MESHY_API_KEY: z.string().default(''),
  MESHY_API_BASE: z.string().url().default('https://api.meshy.ai'),
  AI_PROVIDER: z.enum(['meshy', 'tripo', 'huggingface']).default('meshy'),
  // Free Hugging Face Space (TRELLIS). A free HF token gives your own daily GPU quota.
  HF_TOKEN: z.string().default(''),
  HF_SPACE: z.string().url().default('https://trellis-community-trellis.hf.space'),
  TRIPO_API_KEY: z.string().default(''),
  TRIPO_API_BASE: z.string().url().default('https://openapi.tripo3d.ai/v3'),
  TRIPO_MODEL: z.string().default('v3.5-20261108'),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(10),
  MAX_GENERATIONS_PER_SESSION_PER_DAY: z.coerce.number().int().nonnegative().default(10),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(60),
  TEMP_TTL_HOURS: z.coerce.number().positive().default(24),
  TEMP_DIR: z.string().default('./tmp'),
  CORS_ORIGIN: z.string().default(''),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration');
}

export const env = parsed.data;
export const isNetlify = Boolean(process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT || process.env.AWS_LAMBDA_FUNCTION_NAME);
export const TTL_MS = env.TEMP_TTL_HOURS * 3600_000;
