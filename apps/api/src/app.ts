import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import type { JwtConfig } from './auth/jwt.js';
import type { SigningKeyBundle } from './auth/keys.js';
import type { AppDatabase } from './db/client.js';
import { createAuthRoutes } from './routes/auth.js';
import { createSyncRoutes } from './routes/sync.js';

export interface CreateAppOptions {
  db: AppDatabase;
  keys: SigningKeyBundle;
  jwtConfig: JwtConfig;
  corsOrigins?: string[];
  secureCookies?: boolean;
}

export function createApp(options: CreateAppOptions) {
  const {
    db,
    keys,
    jwtConfig,
    corsOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173'],
    secureCookies = false,
  } = options;

  const app = new Hono();

  app.use(
    '/api/*',
    cors({
      origin: (origin) => {
        if (!origin) return corsOrigins[0] ?? '*';
        if (corsOrigins.includes('*') || corsOrigins.includes(origin)) {
          return origin;
        }
        return corsOrigins[0] ?? origin;
      },
      credentials: true,
      allowHeaders: ['Content-Type', 'Authorization'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    }),
  );

  app.get('/health', async (c) => {
    await db.execute(sql`SELECT 1`);
    return c.json({
      status: 'ok',
      service: 'chronos-api',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/.well-known/jwks.json', (c) => {
    c.header('Cache-Control', 'public, max-age=300');
    return c.json({
      keys: [keys.publicJwk],
    });
  });

  app.route(
    '/api/auth',
    createAuthRoutes({
      db,
      keys,
      jwtConfig,
      secureCookies,
    }),
  );

  app.route(
    '/api/sync',
    createSyncRoutes({
      db,
      keys,
      jwtConfig,
    }),
  );

  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json(
        {
          error: err.message,
          status: err.status,
        },
        err.status,
      );
    }
    console.error('[chronos-api] Unhandled error:', err);
    return c.json(
      {
        error: 'Internal server error',
        status: 500,
      },
      500,
    );
  });

  return app;
}
