import { z } from 'zod';

export const TASK_STATUSES = ['todo', 'done'] as const;
export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export const THEME_MODES = ['light', 'dark', 'system'] as const;
export const REMINDER_MINUTES_OPTIONS = [0, 5, 10, 15, 30, 60, 1440] as const;

export const taskStatusSchema = z.enum(TASK_STATUSES);
export const taskPrioritySchema = z.enum(TASK_PRIORITIES);
export const themeModeSchema = z.enum(THEME_MODES);

export type TaskStatus = z.infer<typeof taskStatusSchema>;
export type TaskPriority = z.infer<typeof taskPrioritySchema>;
export type ThemeMode = z.infer<typeof themeModeSchema>;

const isoDateTimeNullable = z.string().nullable().optional();
const boolCoerced = z.union([z.boolean(), z.number().int().min(0).max(1)]).transform((v) =>
  typeof v === 'number' ? v === 1 : v,
);

export const userPreferencesRecordSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().optional(),
  theme: themeModeSchema.default('dark'),
  work_day_start_hour: z.coerce.number().int().min(0).max(23).default(8),
  work_day_end_hour: z.coerce.number().int().min(1).max(24).default(19),
  default_task_duration: z.coerce.number().int().min(5).max(480).default(30),
  weekly_goals: z.union([z.string(), z.array(z.string()), z.record(z.unknown())]).nullable().optional(),
  updated_at: isoDateTimeNullable,
});

export const projectRecordSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(120),
  color: z.string().trim().max(32).default('#2563eb'),
  icon: z.string().trim().max(64).nullable().optional(),
  sort_order: z.coerce.number().int().default(0),
  created_at: isoDateTimeNullable,
  updated_at: isoDateTimeNullable,
});

export const taskRecordSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().optional(),
  project_id: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(1).max(500),
  notes: z.string().max(20000).nullable().optional(),
  status: taskStatusSchema.default('todo'),
  priority: taskPrioritySchema.default('medium'),
  due_date: z.string().nullable().optional(),
  scheduled_start: isoDateTimeNullable,
  duration_minutes: z.coerce.number().int().min(5).max(1440).nullable().optional(),
  recurrence_rule: z.string().max(500).nullable().optional(),
  is_daily_focus: boolCoerced.default(false),
  remind_at: isoDateTimeNullable,
  reminded_at: isoDateTimeNullable,
  completed_at: isoDateTimeNullable,
  created_at: isoDateTimeNullable,
  updated_at: isoDateTimeNullable,
});

export const subtaskRecordSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().optional(),
  task_id: z.string().uuid(),
  title: z.string().trim().min(1).max(300),
  is_completed: boolCoerced.default(false),
  sort_order: z.coerce.number().int().default(0),
  created_at: isoDateTimeNullable,
  updated_at: isoDateTimeNullable,
});

export const eventRecordSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(300),
  description: z.string().max(10000).nullable().optional(),
  start_time: z.string(),
  end_time: z.string(),
  is_all_day: boolCoerced.default(false),
  location: z.string().max(300).nullable().optional(),
  color: z.string().trim().max(32).default('#e05a2b'),
  reminder_minutes: z.coerce.number().int().min(0).max(10080).nullable().optional(),
  remind_at: isoDateTimeNullable,
  reminded_at: isoDateTimeNullable,
  external_id: z.string().max(255).nullable().optional(),
  calendar_source: z.string().max(64).default('local'),
  created_at: isoDateTimeNullable,
  updated_at: isoDateTimeNullable,
});

export const tagRecordSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(64),
  color: z.string().trim().max(32).default('#64748b'),
  created_at: isoDateTimeNullable,
});

export const taskTagRecordSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid().optional(),
  task_id: z.string().uuid(),
  tag_id: z.string().uuid(),
});

export type UserPreferencesRecord = z.infer<typeof userPreferencesRecordSchema>;
export type ProjectRecord = z.infer<typeof projectRecordSchema>;
export type TaskRecord = z.infer<typeof taskRecordSchema>;
export type SubtaskRecord = z.infer<typeof subtaskRecordSchema>;
export type EventRecord = z.infer<typeof eventRecordSchema>;
export type TagRecord = z.infer<typeof tagRecordSchema>;
export type TaskTagRecord = z.infer<typeof taskTagRecordSchema>;
