import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { INIT_SCHEMA_STATEMENTS } from './initSql.js';
import { pgSchema } from './schema.js';

export type AppDatabase = PgDatabase<PgQueryResultHKT, typeof pgSchema>;

export function createPostgresDb(connectionString: string): {
  db: AppDatabase;
  close: () => Promise<void>;
} {
  const queryClient = postgres(connectionString, {
    max: 15,
    idle_timeout: 20,
    connect_timeout: 10,
  });

  const db = drizzle(queryClient, { schema: pgSchema }) as unknown as AppDatabase;
  return {
    db,
    close: async () => {
      await queryClient.end({ timeout: 5 });
    },
  };
}

export async function runBootstrapMigrations(
  db: AppDatabase,
  options: { requireLogicalWal?: boolean } = {},
): Promise<{ walLevel: string; publicationExists: boolean }> {
  for (const statement of INIT_SCHEMA_STATEMENTS) {
    await db.execute(sql.raw(statement));
  }

  const walRes = await db.execute(sql`SELECT current_setting('wal_level') AS wal_level`);
  const walRow = (walRes as unknown as Array<{ wal_level?: string }>)[0] ??
    ((walRes as unknown as { rows?: Array<{ wal_level?: string }> }).rows?.[0]);
  const walLevel = walRow?.wal_level ?? 'unknown';

  const pubRes = await db.execute(
    sql`SELECT EXISTS(SELECT 1 FROM pg_publication WHERE pubname = 'powersync') AS exists`,
  );
  const pubRow = (pubRes as unknown as Array<{ exists?: boolean }>)[0] ??
    ((pubRes as unknown as { rows?: Array<{ exists?: boolean }> }).rows?.[0]);
  const publicationExists = Boolean(pubRow?.exists);

  if (options.requireLogicalWal && (walLevel !== 'logical' || !publicationExists)) {
    throw new Error(
      `PostgreSQL logical replication requirement not met: wal_level=${walLevel}, publicationExists=${publicationExists}`,
    );
  }

  return { walLevel, publicationExists };
}
