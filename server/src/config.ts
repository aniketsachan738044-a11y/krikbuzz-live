import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

export type AiProvider = 'groq' | 'gemini' | 'openrouter' | 'none';

function detectAiProvider(): AiProvider {
  const explicit = (process.env.AI_PROVIDER ?? '').trim().toLowerCase();
  if (explicit === 'groq' && process.env.GROQ_API_KEY) return 'groq';
  if (explicit === 'gemini' && process.env.GEMINI_API_KEY) return 'gemini';
  if (explicit === 'openrouter' && process.env.OPENROUTER_API_KEY) return 'openrouter';
  if (process.env.GROQ_API_KEY) return 'groq';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.OPENROUTER_API_KEY) return 'openrouter';
  return 'none';
}

const nodeEnv = process.env.NODE_ENV ?? 'development';
const isTest = nodeEnv === 'test' || Boolean(process.env.VITEST);

const rawJwtSecret = (process.env.JWT_SECRET ?? '').trim();
if (nodeEnv === 'production' && !isTest && rawJwtSecret.length < 16) {
  throw new Error('JWT_SECRET must be set to a strong random string (>= 16 chars) in production.');
}

const defaultAllowedOrigins = [
  'https://krikbuzz-live-ng4g.onrender.com',
  'https://client-peach-seven-23.vercel.app',
  'http://localhost:5173',
  'http://localhost:3001',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3001',
];
const envOrigins = (process.env.CORS_ORIGIN ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
const allowedOrigins = Array.from(new Set([...defaultAllowedOrigins, ...envOrigins]));

export const config = {
  port: Number(process.env.PORT ?? 3001),
  nodeEnv,
  isTest,
  instanceId: process.env.INSTANCE_ID ?? `instance-${process.pid}`,

  jwtSecret: rawJwtSecret || 'dev-only-krikbuzz-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  jwtIssuer: 'krikbuzz-live',
  jwtAudience: 'krikbuzz-clients',
  allowedOrigins,

  adminEmail: process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live',
  adminPassword: process.env.ADMIN_PASSWORD ?? 'Admin@123',
  adminName: process.env.ADMIN_NAME ?? 'Match Admin',

  demoFanEmail: process.env.DEMO_FAN_EMAIL ?? 'fan@krikbuzz.live',
  demoFanPassword: process.env.DEMO_FAN_PASSWORD ?? 'Fan@123',
  demoFanName: process.env.DEMO_FAN_NAME ?? 'Rohit Fan',

  databaseUrl: (process.env.DATABASE_URL ?? '').trim(),
  pgliteDir: (process.env.PGLITE_DIR ?? path.resolve(process.cwd(), 'data', 'pgdata')).trim(),
  redisUrl: (process.env.REDIS_URL ?? '').trim(),

  simIntervalMs: Math.max(500, Number(process.env.SIM_INTERVAL_MS ?? 2500)),
  simAutoStart: (process.env.SIM_AUTO_START ?? 'true').toLowerCase() !== 'false',

  aiProvider: detectAiProvider(),
  groqApiKey: (process.env.GROQ_API_KEY ?? '').trim(),
  groqModel: process.env.GROQ_MODEL ?? 'llama-3.3-70b-versatile',
  geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-2.0-flash',
  openrouterApiKey: (process.env.OPENROUTER_API_KEY ?? '').trim(),
  openrouterModel: process.env.OPENROUTER_MODEL ?? 'meta-llama/llama-3.1-8b-instruct:free',
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 4000),

  vapidPublicKey: (process.env.VAPID_PUBLIC_KEY ?? '').trim(),
  vapidPrivateKey: (process.env.VAPID_PRIVATE_KEY ?? '').trim(),
  vapidSubject: process.env.VAPID_SUBJECT ?? 'mailto:admin@krikbuzz.live',

  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
};
