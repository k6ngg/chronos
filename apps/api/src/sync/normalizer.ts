import type { SyncTableName } from '@chronos/shared';
import { HTTPException } from 'hono/http-exception';

type ColumnKind =
  | 'string'
  | 'nullableString'
  | 'int'
  | 'nullableInt'
  | 'bool'
  | 'timestamp'
  | 'nullableTimestamp'
  | 'date'
  | 'nullableUuid'
  | 'uuid'
  | 'json';

interface ColumnSpec {
  kind: ColumnKind;
  defaultOnPut?: () => unknown;
}

const TABLE_SPECS: Record<SyncTableName, Record<string, ColumnSpec>> = {
  user_preferences: {
    theme: { kind: 'string', defaultOnPut: () => 'dark' },
    work_day_start_hour: { kind: 'int', defaultOnPut: () => 8 },
    work_day_end_hour: { kind: 'int', defaultOnPut: () => 19 },
    default_task_duration: { kind: 'int', defaultOnPut: () => 30 },
    weekly_goals: { kind: 'json', defaultOnPut: () => [] },
    updated_at: { kind: 'timestamp', defaultOnPut: () => new Date() },
  },
  projects: {
    name: { kind: 'string' },
    color: { kind: 'string', defaultOnPut: () => '#2563eb' },
    icon: { kind: 'nullableString', defaultOnPut: () => null },
    sort_order: { kind: 'int', defaultOnPut: () => 0 },
    created_at: { kind: 'timestamp', defaultOnPut: () => new Date() },
    updated_at: { kind: 'timestamp', defaultOnPut: () => new Date() },
  },
  tasks: {
    project_id: { kind: 'nullableUuid', defaultOnPut: () => null },
    title: { kind: 'string' },
    notes: { kind: 'nullableString', defaultOnPut: () => null },
    status: { kind: 'string', defaultOnPut: () => 'todo' },
    priority: { kind: 'string', defaultOnPut: () => 'medium' },
    due_date: { kind: 'date', defaultOnPut: () => null },
    scheduled_start: { kind: 'nullableTimestamp', defaultOnPut: () => null },
    duration_minutes: { kind: 'nullableInt', defaultOnPut: () => null },
    recurrence_rule: { kind: 'nullableString', defaultOnPut: () => null },
    is_daily_focus: { kind: 'bool', defaultOnPut: () => false },
    remind_at: { kind: 'nullableTimestamp', defaultOnPut: () => null },
    reminded_at: { kind: 'nullableTimestamp', defaultOnPut: () => null },
    completed_at: { kind: 'nullableTimestamp', defaultOnPut: () => null },
    created_at: { kind: 'timestamp', defaultOnPut: () => new Date() },
    updated_at: { kind: 'timestamp', defaultOnPut: () => new Date() },
  },
  subtasks: {
    task_id: { kind: 'uuid' },
    title: { kind: 'string' },
    is_completed: { kind: 'bool', defaultOnPut: () => false },
    sort_order: { kind: 'int', defaultOnPut: () => 0 },
    created_at: { kind: 'timestamp', defaultOnPut: () => new Date() },
    updated_at: { kind: 'timestamp', defaultOnPut: () => new Date() },
  },
  events: {
    title: { kind: 'string' },
    description: { kind: 'nullableString', defaultOnPut: () => null },
    start_time: { kind: 'timestamp' },
    end_time: { kind: 'timestamp' },
    is_all_day: { kind: 'bool', defaultOnPut: () => false },
    location: { kind: 'nullableString', defaultOnPut: () => null },
    color: { kind: 'string', defaultOnPut: () => '#e05a2b' },
    reminder_minutes: { kind: 'nullableInt', defaultOnPut: () => null },
    remind_at: { kind: 'nullableTimestamp', defaultOnPut: () => null },
    reminded_at: { kind: 'nullableTimestamp', defaultOnPut: () => null },
    external_id: { kind: 'nullableString', defaultOnPut: () => null },
    calendar_source: { kind: 'string', defaultOnPut: () => 'local' },
    created_at: { kind: 'timestamp', defaultOnPut: () => new Date() },
    updated_at: { kind: 'timestamp', defaultOnPut: () => new Date() },
  },
  tags: {
    name: { kind: 'string' },
    color: { kind: 'string', defaultOnPut: () => '#64748b' },
    created_at: { kind: 'timestamp', defaultOnPut: () => new Date() },
  },
  task_tags: {
    task_id: { kind: 'uuid' },
    tag_id: { kind: 'uuid' },
  },
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function coerceColumnValue(colName: string, raw: unknown, kind: ColumnKind): unknown {
  switch (kind) {
    case 'string': {
      if (typeof raw !== 'string' || raw.trim().length === 0) {
        throw new HTTPException(400, { message: `Invalid required string column: ${colName}` });
      }
      return raw;
    }
    case 'nullableString': {
      if (raw === null || raw === undefined || raw === '') return null;
      return String(raw);
    }
    case 'int': {
      const n = Number(raw);
      if (!Number.isInteger(n)) {
        throw new HTTPException(400, { message: `Invalid integer column: ${colName}` });
      }
      return n;
    }
    case 'nullableInt': {
      if (raw === null || raw === undefined || raw === '') return null;
      const n = Number(raw);
      if (!Number.isInteger(n)) {
        throw new HTTPException(400, { message: `Invalid nullable integer column: ${colName}` });
      }
      return n;
    }
    case 'bool': {
      if (typeof raw === 'boolean') return raw;
      if (raw === 1 || raw === '1' || raw === 'true') return true;
      if (raw === 0 || raw === '0' || raw === 'false' || raw === null || raw === undefined) {
        return false;
      }
      throw new HTTPException(400, { message: `Invalid boolean column: ${colName}` });
    }
    case 'timestamp': {
      if (raw instanceof Date) return raw;
      if (typeof raw === 'string' && raw.trim().length > 0) {
        const d = new Date(raw);
        if (!Number.isNaN(d.getTime())) return d;
      }
      throw new HTTPException(400, { message: `Invalid timestamp column: ${colName}` });
    }
    case 'nullableTimestamp': {
      if (raw === null || raw === undefined || raw === '') return null;
      if (raw instanceof Date) return raw;
      if (typeof raw === 'string') {
        const d = new Date(raw);
        if (!Number.isNaN(d.getTime())) return d;
      }
      throw new HTTPException(400, { message: `Invalid nullable timestamp column: ${colName}` });
    }
    case 'date': {
      if (raw === null || raw === undefined || raw === '') return null;
      if (typeof raw === 'string') {
        // Normalize ISO datetime or YYYY-MM-DD into YYYY-MM-DD
        const datePart = raw.slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return datePart;
      }
      throw new HTTPException(400, { message: `Invalid date column: ${colName}` });
    }
    case 'uuid': {
      if (typeof raw !== 'string' || !UUID_REGEX.test(raw)) {
        throw new HTTPException(400, { message: `Invalid UUID column: ${colName}` });
      }
      return raw;
    }
    case 'nullableUuid': {
      if (raw === null || raw === undefined || raw === '') return null;
      if (typeof raw === 'string' && UUID_REGEX.test(raw)) return raw;
      throw new HTTPException(400, { message: `Invalid nullable UUID column: ${colName}` });
    }
    case 'json': {
      if (raw === null || raw === undefined || raw === '') return [];
      if (typeof raw === 'string') {
        try {
          return JSON.parse(raw);
        } catch {
          return [raw];
        }
      }
      return raw;
    }
  }
}

export function normalizeSyncColumns(params: {
  tableName: SyncTableName;
  op: 'PUT' | 'PATCH';
  opData: Record<string, unknown> | undefined;
  authUserId: string;
}): Record<string, unknown> {
  const { tableName, op, opData = {}, authUserId } = params;

  // Strict user_id check: reject explicit attempts to write under another user's user_id
  if (
    opData.user_id !== undefined &&
    opData.user_id !== null &&
    opData.user_id !== '' &&
    opData.user_id !== authUserId
  ) {
    throw new HTTPException(403, {
      message: `Cross-tenant user_id mismatch in ${tableName}`,
    });
  }

  const specs = TABLE_SPECS[tableName];
  const result: Record<string, unknown> = {};

  for (const [colName, spec] of Object.entries(specs)) {
    if (Object.prototype.hasOwnProperty.call(opData, colName)) {
      const val = opData[colName];
      if ((val === undefined || val === null) && op === 'PUT' && spec.defaultOnPut) {
        result[colName] = spec.defaultOnPut();
      } else {
        result[colName] = coerceColumnValue(colName, val, spec.kind);
      }
    } else if (op === 'PUT') {
      if (spec.defaultOnPut) {
        result[colName] = spec.defaultOnPut();
      } else {
        throw new HTTPException(400, {
          message: `Missing required column "${colName}" on PUT ${tableName}`,
        });
      }
    }
  }

  if ('updated_at' in specs) {
    result.updated_at = new Date();
  }

  return result;
}
