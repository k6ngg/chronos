import { describe, expect, it } from 'vitest';
import {
  registerInputSchema,
  syncUploadBatchSchema,
  taskRecordSchema,
} from '../index.js';

describe('@chronos/shared schemas', () => {
  it('normalizes email and validates registerInputSchema', () => {
    const parsed = registerInputSchema.parse({
      name: '  Ada Lovelace ',
      email: '  ADA@Chronos.dev ',
      password: 'strong-password-123',
    });
    expect(parsed.name).toBe('Ada Lovelace');
    expect(parsed.email).toBe('ada@chronos.dev');
  });

  it('coerces SQLite integer booleans in taskRecordSchema', () => {
    const task = taskRecordSchema.parse({
      id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
      title: 'Implementar PowerSync',
      is_daily_focus: 1,
      duration_minutes: '45',
    });
    expect(task.is_daily_focus).toBe(true);
    expect(task.duration_minutes).toBe(45);
    expect(task.status).toBe('todo');
    expect(task.priority).toBe('medium');
  });

  it('rejects disallowed table names in syncUploadBatchSchema', () => {
    const invalid = syncUploadBatchSchema.safeParse({
      crud: [
        {
          op: 'PUT',
          type: 'users', // users must NEVER be synced or mutated via sync/upload!
          id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
          opData: { email: 'attacker@evil.com' },
        },
      ],
    });
    expect(invalid.success).toBe(false);
  });
});
