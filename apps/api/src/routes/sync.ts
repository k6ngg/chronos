import { type SyncTableName, syncUploadBatchSchema } from '@chronos/shared';
import { zValidator } from '@hono/zod-validator';
import { and, eq } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import {
  type AuthenticatedUser,
  createRequireAuthMiddleware,
  type JwtConfig,
} from '../auth/jwt.js';
import type { SigningKeyBundle } from '../auth/keys.js';
import type { AppDatabase } from '../db/client.js';
import {
  events,
  projects,
  subtasks,
  tags,
  tasks,
  taskTags,
  userPreferences,
} from '../db/schema.js';
import { normalizeSyncColumns } from '../sync/normalizer.js';

interface SyncTableBinding {
  table: PgTable;
  idCol: PgColumn;
  userIdCol: PgColumn;
}

const SYNC_TABLE_MAP: Record<SyncTableName, SyncTableBinding> = {
  user_preferences: {
    table: userPreferences,
    idCol: userPreferences.id,
    userIdCol: userPreferences.user_id,
  },
  projects: {
    table: projects,
    idCol: projects.id,
    userIdCol: projects.user_id,
  },
  tasks: {
    table: tasks,
    idCol: tasks.id,
    userIdCol: tasks.user_id,
  },
  subtasks: {
    table: subtasks,
    idCol: subtasks.id,
    userIdCol: subtasks.user_id,
  },
  events: {
    table: events,
    idCol: events.id,
    userIdCol: events.user_id,
  },
  tags: {
    table: tags,
    idCol: tags.id,
    userIdCol: tags.user_id,
  },
  task_tags: {
    table: taskTags,
    idCol: taskTags.id,
    userIdCol: taskTags.user_id,
  },
};

async function assertParentOwnership(
  tx: AppDatabase,
  tableName: SyncTableName,
  cols: Record<string, unknown>,
  authUserId: string,
): Promise<void> {
  if (tableName === 'tasks' && typeof cols.project_id === 'string') {
    const [proj] = await tx
      .select({ user_id: projects.user_id })
      .from(projects)
      .where(eq(projects.id, cols.project_id))
      .limit(1);
    if (proj && proj.user_id !== authUserId) {
      throw new HTTPException(403, { message: 'Cross-tenant project_id reference forbidden' });
    }
  }

  if ((tableName === 'subtasks' || tableName === 'task_tags') && typeof cols.task_id === 'string') {
    const [parentTask] = await tx
      .select({ user_id: tasks.user_id })
      .from(tasks)
      .where(eq(tasks.id, cols.task_id))
      .limit(1);
    if (parentTask && parentTask.user_id !== authUserId) {
      throw new HTTPException(403, { message: 'Cross-tenant task_id reference forbidden' });
    }
  }

  if (tableName === 'task_tags' && typeof cols.tag_id === 'string') {
    const [parentTag] = await tx
      .select({ user_id: tags.user_id })
      .from(tags)
      .where(eq(tags.id, cols.tag_id))
      .limit(1);
    if (parentTag && parentTag.user_id !== authUserId) {
      throw new HTTPException(403, { message: 'Cross-tenant tag_id reference forbidden' });
    }
  }
}

export function createSyncRoutes(deps: {
  db: AppDatabase;
  keys: SigningKeyBundle;
  jwtConfig: JwtConfig;
}) {
  const { db, keys, jwtConfig } = deps;
  const router = new Hono<{ Variables: { authUser: AuthenticatedUser } }>();
  const requireAuth = createRequireAuthMiddleware(keys, jwtConfig);

  router.post('/upload', requireAuth, zValidator('json', syncUploadBatchSchema), async (c) => {
    const { userId: authUserId } = c.get('authUser');
    const batch = c.req.valid('json');

    let appliedCount = 0;

    await db.transaction(async (tx) => {
      const typedTx = tx as unknown as AppDatabase;

      for (const entry of batch.crud) {
        const binding = SYNC_TABLE_MAP[entry.type];

        if (entry.op === 'PUT') {
          if (entry.type === 'user_preferences' && entry.id !== authUserId) {
            throw new HTTPException(403, {
              message: 'user_preferences id must match authenticated user id',
            });
          }

          const cols = normalizeSyncColumns({
            tableName: entry.type,
            op: 'PUT',
            opData: entry.opData,
            authUserId,
          });

          await assertParentOwnership(typedTx, entry.type, cols, authUserId);

          // Do not overwrite created_at on conflict update
          const { created_at: _omitCreatedAt, ...updateSet } = cols;

          const returned = await typedTx
            .insert(binding.table)
            .values({
              id: entry.id,
              user_id: authUserId,
              ...cols,
            })
            .onConflictDoUpdate({
              target: binding.idCol,
              set: updateSet,
              where: eq(binding.userIdCol, authUserId),
            })
            .returning({ id: binding.idCol });

          if (returned.length === 0) {
            throw new HTTPException(403, {
              message: `Ownership conflict on ${entry.type}:${entry.id}`,
            });
          }
          appliedCount += 1;
        } else if (entry.op === 'PATCH') {
          const cols = normalizeSyncColumns({
            tableName: entry.type,
            op: 'PATCH',
            opData: entry.opData,
            authUserId,
          });

          if (Object.keys(cols).length === 0) {
            continue;
          }

          await assertParentOwnership(typedTx, entry.type, cols, authUserId);

          const updated = await typedTx
            .update(binding.table)
            .set(cols)
            .where(and(eq(binding.idCol, entry.id), eq(binding.userIdCol, authUserId)))
            .returning({ id: binding.idCol });

          if (updated.length === 0) {
            const [existing] = await typedTx
              .select({ ownerId: binding.userIdCol })
              .from(binding.table)
              .where(eq(binding.idCol, entry.id))
              .limit(1);

            if (existing && existing.ownerId !== authUserId) {
              throw new HTTPException(403, {
                message: `Forbidden PATCH on ${entry.type}:${entry.id}`,
              });
            }
          } else {
            appliedCount += 1;
          }
        } else if (entry.op === 'DELETE') {
          const deleted = await typedTx
            .delete(binding.table)
            .where(and(eq(binding.idCol, entry.id), eq(binding.userIdCol, authUserId)))
            .returning({ id: binding.idCol });

          if (deleted.length === 0) {
            const [existing] = await typedTx
              .select({ ownerId: binding.userIdCol })
              .from(binding.table)
              .where(eq(binding.idCol, entry.id))
              .limit(1);

            if (existing && existing.ownerId !== authUserId) {
              throw new HTTPException(403, {
                message: `Forbidden DELETE on ${entry.type}:${entry.id}`,
              });
            }
          } else {
            appliedCount += 1;
          }
        }
      }
    });

    return c.json({
      ok: true,
      transactionId: batch.transactionId ?? null,
      appliedCount,
    });
  });

  return router;
}
