import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { handleMcpRequest } from './mcp/server.js';
import { authRouter } from './routes/auth.js';
import { chatRouter } from './routes/chat.js';
import { commerceRouter } from './routes/commerce.js';
import { CommerceGuardrailError } from './services/security.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );

  const allowedOrigins = env.corsOrigin.split(',').map((o) => o.trim()).filter(Boolean);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, true);
      },
      credentials: true,
      exposedHeaders: ['mcp-session-id'],
    })
  );

  app.use(express.json({ limit: '1mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'RATE_LIMITED', message: 'Too many requests, please slow down.' },
  });

  app.use('/api', apiLimiter);
  app.use('/mcp', apiLimiter);

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'twiggy-genie-api',
      mcpEndpoint: '/mcp',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', authRouter);
  app.use('/api', commerceRouter);
  app.use('/api', chatRouter);

  app.all('/mcp', (req, res) => {
    void handleMcpRequest(req, res);
  });

  // Serve built React frontend from apps/web/dist when present (single-server unified mode)
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const webDistDir = path.resolve(__dirname, '../../web/dist');
  const webIndexHtml = path.join(webDistDir, 'index.html');
  if (!process.env.VERCEL && fs.existsSync(webIndexHtml) && process.env.SERVE_WEB !== 'false') {
    app.use(express.static(webDistDir));
    app.use((req, res, next) => {
      if (
        req.method !== 'GET' ||
        req.path.startsWith('/api') ||
        req.path.startsWith('/mcp') ||
        req.path === '/health'
      ) {
        next();
        return;
      }
      res.sendFile(webIndexHtml);
    });
  }

  app.use((err, _req, res, _next) => {
    if (err instanceof CommerceGuardrailError) {
      res.status(err.statusCode).json({
        error: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      });
      return;
    }

    console.error('[API Error]', err);
    res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR',
      message:
        env.nodeEnv === 'development' && err instanceof Error
          ? err.message
          : 'An unexpected error occurred.',
    });
  });

  return app;
}

