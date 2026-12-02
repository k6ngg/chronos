import { DrizzleAppSchema } from '@powersync/drizzle-driver';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const userPreferences = sqliteTable('user_preferences', {
  id: text('id').primaryKey(),
  user_id: text('user_id'),
  theme: text('theme'),
  work_day_start_hour: integer('work_day_start_hour'),
  work_day_end_hour: integer('work_day_end_hour'),
  default_task_duration: integer('default_task_duration'),
  weekly_goals: text('weekly_goals'),
  updated_at: text('updated_at'),
});

export const projects = sqliteTable(
  'projects',
  {
    id: text('id').primaryKey(),
    user_id: text('user_id'),
    name: text('name'),
    color: text('color'),
    icon: text('icon'),
    sort_order: integer('sort_order'),
    created_at: text('created_at'),
    updated_at: text('updated_at'),
  },
  (t) => [index('idx_local_projects_sort').on(t.sort_order)],
);

export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    user_id: text('user_id'),
    project_id: text('project_id'),
    title: text('title'),
    notes: text('notes'),
    status: text('status'),
    priority: text('priority'),
    due_date: text('due_date'),
    scheduled_start: text('scheduled_start'),
    duration_minutes: integer('duration_minutes'),
    recurrence_rule: text('recurrence_rule'),
    is_daily_focus: integer('is_daily_focus'),
    remind_at: text('remind_at'),
    reminded_at: text('reminded_at'),
    completed_at: text('completed_at'),
    created_at: text('created_at'),
    updated_at: text('updated_at'),
  },
  (t) => [
    index('idx_local_tasks_status').on(t.status),
    index('idx_local_tasks_scheduled').on(t.scheduled_start),
    index('idx_local_tasks_due').on(t.due_date),
    index('idx_local_tasks_remind').on(t.remind_at),
  ],
);

export const subtasks = sqliteTable(
  'subtasks',
  {
    id: text('id').primaryKey(),
    user_id: text('user_id'),
    task_id: text('task_id'),
    title: text('title'),
    is_completed: integer('is_completed'),
    sort_order: integer('sort_order'),
    created_at: text('created_at'),
    updated_at: text('updated_at'),
  },
  (t) => [index('idx_local_subtasks_task').on(t.task_id)],
);

export const events = sqliteTable(
  'events',
  {
    id: text('id').primaryKey(),
    user_id: text('user_id'),
    title: text('title'),
    description: text('description'),
    start_time: text('start_time'),
    end_time: text('end_time'),
    is_all_day: integer('is_all_day'),
    location: text('location'),
    color: text('color'),
    reminder_minutes: integer('reminder_minutes'),
    remind_at: text('remind_at'),
    reminded_at: text('reminded_at'),
    external_id: text('external_id'),
    calendar_source: text('calendar_source'),
    created_at: text('created_at'),
    updated_at: text('updated_at'),
  },
  (t) => [
    index('idx_local_events_start').on(t.start_time),
    index('idx_local_events_remind').on(t.remind_at),
  ],
);

export const tags = sqliteTable('tags', {
  id: text('id').primaryKey(),
  user_id: text('user_id'),
  name: text('name'),
  color: text('color'),
  created_at: text('created_at'),
});

export const taskTags = sqliteTable(
  'task_tags',
  {
    id: text('id').primaryKey(),
    user_id: text('user_id'),
    task_id: text('task_id'),
    tag_id: text('tag_id'),
  },
  (t) => [index('idx_local_task_tags_task').on(t.task_id)],
);

export const sqliteSchema = {
  user_preferences: userPreferences,
  projects,
  tasks,
  subtasks,
  events,
  tags,
  task_tags: taskTags,
};

export const AppPowerSyncSchema = new DrizzleAppSchema(sqliteSchema);
