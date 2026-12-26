import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  databaseUrl: process.env.DATABASE_URL ?? '',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  jwtSecret:
    process.env.JWT_SECRET ??
    (process.env.NODE_ENV === 'production'
      ? (() => {
          throw new Error('JWT_SECRET must be set in production');
        })()
      : 'dev-twiggy-genie-jwt-secret-change-in-production'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  confirmationTtlSeconds: Math.max(10, Number(process.env.CONFIRMATION_TTL_SECONDS ?? 300)),
  highValueThresholdInr: Math.max(100, Number(process.env.HIGH_VALUE_THRESHOLD_INR ?? 2000)),
  geminiApiKey: process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
  orderSimulatorIntervalMs: Math.max(
    1000,
    Number(process.env.ORDER_SIMULATOR_INTERVAL_MS ?? 12000)
  ),
  orderSimulatorEnabled: (process.env.ORDER_SIMULATOR_ENABLED ?? 'true').toLowerCase() !== 'false',
};

