import { describe, expect, it } from 'vitest';
import {
  eventRecordSchema,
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

  it('validates event appointments and reminder timestamps on tasks and events', () => {
    const event = eventRecordSchema.parse({
      id: '55555555-5555-4555-8555-555555555555',
      title: 'Revisão de Arquitetura',
      start_time: '2026-12-02T14:00:00.000Z',
      end_time: '2026-12-02T15:00:00.000Z',
      is_all_day: 0,
      reminder_minutes: '15',
      remind_at: '2026-12-02T13:45:00.000Z',
    });
    expect(event.is_all_day).toBe(false);
    expect(event.color).toBe('#e05a2b');
    expect(event.reminder_minutes).toBe(15);
    expect(event.remind_at).toBe('2026-12-02T13:45:00.000Z');

    const taskWithReminder = taskRecordSchema.parse({
      id: '66666666-6666-4666-8666-666666666666',
      title: 'Ligar para o contador',
      remind_at: '2026-12-02T17:00:00.000Z',
      reminded_at: null,
    });
    expect(taskWithReminder.remind_at).toBe('2026-12-02T17:00:00.000Z');
    expect(taskWithReminder.reminded_at).toBeNull();
  });
});
