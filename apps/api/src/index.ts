import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { loadOrCreateSigningKeys } from './auth/keys.js';
import { createPostgresDb, runBootstrapMigrations } from './db/client.js';

async function main() {
  const port = Number(process.env.PORT ?? 3000);
  const databaseUrl =
    process.env.DATABASE_URL ??
    'postgresql://chronos:chronos_secret@localhost:5432/chronos';
  const issuer = process.env.JWT_ISSUER ?? 'chronos-api';
  const audience = process.env.JWT_AUDIENCE ?? 'powersync';
  const keysDir = process.env.KEYS_DIR ?? '.keys';
  const requireLogicalWal = process.env.REQUIRE_LOGICAL_WAL === 'true';
  const corsOriginEnv = process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://localhost:4173';
  const corsOrigins = corsOriginEnv
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  console.log('[chronos-api] Initializing Ed25519 signing keys...');
  const keys = await loadOrCreateSigningKeys(keysDir);

  console.log('[chronos-api] Connecting to PostgreSQL & running migrations...');
  const { db, close } = createPostgresDb(databaseUrl);
  const migrationStatus = await runBootstrapMigrations(db, { requireLogicalWal });
  console.log(
    `[chronos-api] Database ready (wal_level=${migrationStatus.walLevel}, publication=${migrationStatus.publicationExists})`,
  );

  const app = createApp({
    db,
    keys,
    jwtConfig: { issuer, audience },
    corsOrigins,
    secureCookies: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE === 'true',
  });

  const server = serve(
    {
      fetch: app.fetch,
      port,
      hostname: '0.0.0.0',
    },
    (info) => {
      console.log(`[chronos-api] Listening on http://0.0.0.0:${info.port}`);
    },
  );

  const shutdown = async (signal: string) => {
    console.log(`[chronos-api] Received ${signal}, shutting down...`);
    server.close();
    await close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[chronos-api] Fatal startup error:', err);
  process.exit(1);
});
