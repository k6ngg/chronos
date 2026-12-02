export const INIT_SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS "users" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "name" text NOT NULL,
    "email" text NOT NULL UNIQUE,
    "password_hash" text NOT NULL,
    "preferences" jsonb DEFAULT '{}'::jsonb,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS "user_preferences" (
    "id" uuid PRIMARY KEY,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "theme" text NOT NULL DEFAULT 'dark',
    "work_day_start_hour" integer NOT NULL DEFAULT 8,
    "work_day_end_hour" integer NOT NULL DEFAULT 19,
    "default_task_duration" integer NOT NULL DEFAULT 30,
    "weekly_goals" jsonb DEFAULT '[]'::jsonb,
    "updated_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_user_preferences_user_id" ON "user_preferences" ("user_id")`,
  `CREATE TABLE IF NOT EXISTS "projects" (
    "id" uuid PRIMARY KEY,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "name" text NOT NULL,
    "color" text NOT NULL DEFAULT '#2563eb',
    "icon" text,
    "sort_order" integer NOT NULL DEFAULT 0,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_projects_user_id" ON "projects" ("user_id")`,
  `CREATE TABLE IF NOT EXISTS "tasks" (
    "id" uuid PRIMARY KEY,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "project_id" uuid REFERENCES "projects"("id") ON DELETE SET NULL,
    "title" text NOT NULL,
    "notes" text,
    "status" text NOT NULL DEFAULT 'todo',
    "priority" text NOT NULL DEFAULT 'medium',
    "due_date" date,
    "scheduled_start" timestamptz,
    "duration_minutes" integer,
    "recurrence_rule" text,
    "is_daily_focus" boolean NOT NULL DEFAULT false,
    "remind_at" timestamptz,
    "reminded_at" timestamptz,
    "completed_at" timestamptz,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "remind_at" timestamptz`,
  `ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "reminded_at" timestamptz`,
  `CREATE INDEX IF NOT EXISTS "idx_tasks_user_status" ON "tasks" ("user_id", "status")`,
  `CREATE INDEX IF NOT EXISTS "idx_tasks_user_scheduled" ON "tasks" ("user_id", "scheduled_start")`,
  `CREATE INDEX IF NOT EXISTS "idx_tasks_user_due_date" ON "tasks" ("user_id", "due_date")`,
  `CREATE INDEX IF NOT EXISTS "idx_tasks_user_remind" ON "tasks" ("user_id", "remind_at")`,
  `CREATE TABLE IF NOT EXISTS "subtasks" (
    "id" uuid PRIMARY KEY,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "task_id" uuid NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
    "title" text NOT NULL,
    "is_completed" boolean NOT NULL DEFAULT false,
    "sort_order" integer NOT NULL DEFAULT 0,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_subtasks_user_id" ON "subtasks" ("user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_subtasks_task_id" ON "subtasks" ("task_id")`,
  `CREATE TABLE IF NOT EXISTS "events" (
    "id" uuid PRIMARY KEY,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "title" text NOT NULL,
    "description" text,
    "start_time" timestamptz NOT NULL,
    "end_time" timestamptz NOT NULL,
    "is_all_day" boolean NOT NULL DEFAULT false,
    "location" text,
    "color" text NOT NULL DEFAULT '#e05a2b',
    "reminder_minutes" integer,
    "remind_at" timestamptz,
    "reminded_at" timestamptz,
    "external_id" text,
    "calendar_source" text NOT NULL DEFAULT 'local',
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "color" text NOT NULL DEFAULT '#e05a2b'`,
  `ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "reminder_minutes" integer`,
  `ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "remind_at" timestamptz`,
  `ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "reminded_at" timestamptz`,
  `CREATE INDEX IF NOT EXISTS "idx_events_user_start" ON "events" ("user_id", "start_time")`,
  `CREATE INDEX IF NOT EXISTS "idx_events_user_remind" ON "events" ("user_id", "remind_at")`,
  `CREATE TABLE IF NOT EXISTS "tags" (
    "id" uuid PRIMARY KEY,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "name" text NOT NULL,
    "color" text NOT NULL DEFAULT '#64748b',
    "created_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_tags_user_id" ON "tags" ("user_id")`,
  `CREATE TABLE IF NOT EXISTS "task_tags" (
    "id" uuid PRIMARY KEY,
    "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "task_id" uuid NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
    "tag_id" uuid NOT NULL REFERENCES "tags"("id") ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_task_tags_user_id" ON "task_tags" ("user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_task_tags_task_id" ON "task_tags" ("task_id")`,
  `DO $$
  BEGIN
    IF current_setting('wal_level') = 'logical' THEN
      IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'powersync') THEN
        CREATE PUBLICATION powersync FOR TABLE
          user_preferences, projects, tasks, subtasks, events, tags, task_tags;
      END IF;
    END IF;
  END $$`,
];
