import { z } from 'zod';

export const SYNC_TABLE_NAMES = [
  'user_preferences',
  'projects',
  'tasks',
  'subtasks',
  'events',
  'tags',
  'task_tags',
] as const;

export const syncTableNameSchema = z.enum(SYNC_TABLE_NAMES);
export type SyncTableName = z.infer<typeof syncTableNameSchema>;

export const CRUD_OPS = ['PUT', 'PATCH', 'DELETE'] as const;
export const crudOpSchema = z.enum(CRUD_OPS);
export type CrudOp = z.infer<typeof crudOpSchema>;

export const syncCrudEntrySchema = z.object({
  op: crudOpSchema,
  type: syncTableNameSchema,
  id: z.string().uuid(),
  opData: z.record(z.string(), z.unknown()).optional(),
});

export const syncUploadBatchSchema = z.object({
  transactionId: z.number().int().nullable().optional(),
  crud: z.array(syncCrudEntrySchema).min(1).max(1000),
});

export type SyncCrudEntry = z.infer<typeof syncCrudEntrySchema>;
export type SyncUploadBatch = z.infer<typeof syncUploadBatchSchema>;
