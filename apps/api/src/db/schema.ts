import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  password_hash: text('password_hash').notNull(),
  preferences: jsonb('preferences').$type<Record<string, unknown>>().default({}),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const userPreferences = pgTable(
  'user_preferences',
  {
    id: uuid('id').primaryKey(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    theme: text('theme').notNull().default('dark'),
    work_day_start_hour: integer('work_day_start_hour').notNull().default(8),
    work_day_end_hour: integer('work_day_end_hour').notNull().default(19),
    default_task_duration: integer('default_task_duration').notNull().default(30),
    weekly_goals: jsonb('weekly_goals').$type<unknown>().default([]),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_user_preferences_user_id').on(t.user_id)],
);

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color').notNull().default('#2563eb'),
    icon: text('icon'),
    sort_order: integer('sort_order').notNull().default(0),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_projects_user_id').on(t.user_id)],
);

export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    project_id: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    notes: text('notes'),
    status: text('status').notNull().default('todo'),
    priority: text('priority').notNull().default('medium'),
    due_date: date('due_date', { mode: 'string' }),
    scheduled_start: timestamp('scheduled_start', { withTimezone: true }),
    duration_minutes: integer('duration_minutes'),
    recurrence_rule: text('recurrence_rule'),
    is_daily_focus: boolean('is_daily_focus').notNull().default(false),
    remind_at: timestamp('remind_at', { withTimezone: true }),
    reminded_at: timestamp('reminded_at', { withTimezone: true }),
    completed_at: timestamp('completed_at', { withTimezone: true }),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_tasks_user_status').on(t.user_id, t.status),
    index('idx_tasks_user_scheduled').on(t.user_id, t.scheduled_start),
    index('idx_tasks_user_due_date').on(t.user_id, t.due_date),
    index('idx_tasks_user_remind').on(t.user_id, t.remind_at),
  ],
);

export const subtasks = pgTable(
  'subtasks',
  {
    id: uuid('id').primaryKey(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    task_id: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    is_completed: boolean('is_completed').notNull().default(false),
    sort_order: integer('sort_order').notNull().default(0),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_subtasks_user_id').on(t.user_id),
    index('idx_subtasks_task_id').on(t.task_id),
  ],
);

export const events = pgTable(
  'events',
  {
    id: uuid('id').primaryKey(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    start_time: timestamp('start_time', { withTimezone: true }).notNull(),
    end_time: timestamp('end_time', { withTimezone: true }).notNull(),
    is_all_day: boolean('is_all_day').notNull().default(false),
    location: text('location'),
    color: text('color').notNull().default('#e05a2b'),
    reminder_minutes: integer('reminder_minutes'),
    remind_at: timestamp('remind_at', { withTimezone: true }),
    reminded_at: timestamp('reminded_at', { withTimezone: true }),
    external_id: text('external_id'),
    calendar_source: text('calendar_source').notNull().default('local'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_events_user_start').on(t.user_id, t.start_time),
    index('idx_events_user_remind').on(t.user_id, t.remind_at),
  ],
);

export const tags = pgTable(
  'tags',
  {
    id: uuid('id').primaryKey(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color').notNull().default('#64748b'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_tags_user_id').on(t.user_id)],
);

export const taskTags = pgTable(
  'task_tags',
  {
    id: uuid('id').primaryKey(),
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    task_id: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    tag_id: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [
    index('idx_task_tags_user_id').on(t.user_id),
    index('idx_task_tags_task_id').on(t.task_id),
  ],
);

export const pgSchema = {
  users,
  userPreferences,
  projects,
  tasks,
  subtasks,
  events,
  tags,
  taskTags,
};
