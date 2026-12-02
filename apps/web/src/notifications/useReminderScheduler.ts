import { eq } from 'drizzle-orm';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { localDb } from '../db/powersync.js';
import { events, tasks } from '../db/schema.js';

export interface ReminderSourceTask {
  id: string;
  title: string | null;
  status: string | null;
  remind_at: string | null;
  reminded_at: string | null;
  scheduled_start: string | null;
  due_date: string | null;
}

export interface EventRow {
  id: string;
  user_id: string | null;
  title: string | null;
  description: string | null;
  start_time: string | null;
  end_time: string | null;
  is_all_day: number | null;
  location: string | null;
  color: string | null;
  reminder_minutes: number | null;
  remind_at: string | null;
  reminded_at: string | null;
  external_id: string | null;
  calendar_source: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ReminderItem {
  kind: 'task' | 'event';
  id: string;
  title: string;
  remindAt: string;
  remindMs: number;
  subtitle: string | null;
  color: string | null;
}

export type NotificationPermissionState = 'default' | 'granted' | 'denied' | 'unsupported';

const NOTIFIED_STORAGE_KEY = 'chronos.reminders.notified.v1';
const MAX_STORED_KEYS = 200;

function loadNotifiedKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(NOTIFIED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((x): x is string => typeof x === 'string'));
    }
    return new Set();
  } catch {
    return new Set();
  }
}

function saveNotifiedKeys(keys: Set<string>): void {
  try {
    const arr = Array.from(keys).slice(-MAX_STORED_KEYS);
    localStorage.setItem(NOTIFIED_STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // Ignore storage quota issues
  }
}

export function isReminderActive(
  remindAt: string | null | undefined,
  remindedAt: string | null | undefined,
): boolean {
  if (!remindAt) return false;
  const remindMs = new Date(remindAt).getTime();
  if (Number.isNaN(remindMs)) return false;
  if (remindedAt) {
    const remindedMs = new Date(remindedAt).getTime();
    if (!Number.isNaN(remindedMs) && remindedMs >= remindMs) {
      return false;
    }
  }
  return true;
}

export function computeEventRemindAt(
  startTimeIso: string | null,
  reminderMinutes: number | null,
): string | null {
  if (!startTimeIso || reminderMinutes === null || reminderMinutes === undefined) {
    return null;
  }
  const startMs = new Date(startTimeIso).getTime();
  if (Number.isNaN(startMs)) return null;
  return new Date(startMs - reminderMinutes * 60_000).toISOString();
}

async function triggerBrowserNotification(item: ReminderItem): Promise<void> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;

  const prefix = item.kind === 'event' ? 'Compromisso' : 'Lembrete';
  const title = `${prefix} — ${item.title}`;
  const body = item.subtitle ?? 'Horário programado no Chronos';

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: '/icon.svg',
          tag: `chronos-${item.kind}-${item.id}`,
        });
        return;
      }
    }
    new Notification(title, {
      body,
      icon: '/icon.svg',
      tag: `chronos-${item.kind}-${item.id}`,
    });
  } catch {
    // Ignore browser notification errors in restricted contexts
  }
}

function readPermissionState(): NotificationPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export function useReminderScheduler(
  taskList: ReminderSourceTask[],
  eventList: EventRow[],
) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [permission, setPermission] = useState<NotificationPermissionState>(() =>
    readPermissionState(),
  );

  useEffect(() => {
    const tick = () => {
      setNowMs(Date.now());
      setPermission(readPermissionState());
    };
    const intervalId = window.setInterval(tick, 15_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const activeReminders = useMemo(() => {
    const items: ReminderItem[] = [];

    for (const t of taskList) {
      if (t.status === 'done') continue;
      if (!isReminderActive(t.remind_at, t.reminded_at) || !t.remind_at) continue;
      const remindMs = new Date(t.remind_at).getTime();
      items.push({
        kind: 'task',
        id: t.id,
        title: t.title ?? 'Tarefa sem título',
        remindAt: t.remind_at,
        remindMs,
        subtitle: 'Tarefa',
        color: null,
      });
    }

    for (const ev of eventList) {
      if (!isReminderActive(ev.remind_at, ev.reminded_at) || !ev.remind_at) continue;
      const remindMs = new Date(ev.remind_at).getTime();
      let subtitle = 'Compromisso';
      if (ev.start_time) {
        const start = new Date(ev.start_time);
        if (!Number.isNaN(start.getTime())) {
          const hhmm = start.toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          });
          subtitle = ev.location ? `Início às ${hhmm} · ${ev.location}` : `Início às ${hhmm}`;
        }
      }
      items.push({
        kind: 'event',
        id: ev.id,
        title: ev.title ?? 'Compromisso',
        remindAt: ev.remind_at,
        remindMs,
        subtitle,
        color: ev.color ?? '#e05a2b',
      });
    }

    items.sort((a, b) => a.remindMs - b.remindMs);
    return items;
  }, [taskList, eventList]);

  const dueReminders = useMemo(
    () => activeReminders.filter((item) => item.remindMs <= nowMs),
    [activeReminders, nowMs],
  );

  const upcomingReminders = useMemo(
    () => activeReminders.filter((item) => item.remindMs > nowMs),
    [activeReminders, nowMs],
  );

  useEffect(() => {
    if (dueReminders.length === 0) return;
    const notified = loadNotifiedKeys();
    let mutated = false;

    for (const item of dueReminders) {
      const key = `${item.kind}:${item.id}:${item.remindAt}`;
      if (!notified.has(key)) {
        notified.add(key);
        mutated = true;
        void triggerBrowserNotification(item);
      }
    }

    if (mutated) {
      saveNotifiedKeys(notified);
    }
  }, [dueReminders]);

  const requestPermission = useCallback(async () => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setPermission('unsupported');
      return 'unsupported' as const;
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    return result;
  }, []);

  const snoozeReminder = useCallback(async (item: ReminderItem, minutes: number) => {
    const nowIso = new Date().toISOString();
    const nextIso = new Date(Date.now() + minutes * 60_000).toISOString();
    if (item.kind === 'task') {
      await localDb
        .update(tasks)
        .set({
          remind_at: nextIso,
          reminded_at: null,
          updated_at: nowIso,
        })
        .where(eq(tasks.id, item.id));
    } else {
      await localDb
        .update(events)
        .set({
          remind_at: nextIso,
          reminded_at: null,
          updated_at: nowIso,
        })
        .where(eq(events.id, item.id));
    }
    setNowMs(Date.now());
  }, []);

  const dismissReminder = useCallback(async (item: ReminderItem) => {
    const nowIso = new Date().toISOString();
    if (item.kind === 'task') {
      await localDb
        .update(tasks)
        .set({
          reminded_at: nowIso,
          updated_at: nowIso,
        })
        .where(eq(tasks.id, item.id));
    } else {
      await localDb
        .update(events)
        .set({
          reminded_at: nowIso,
          updated_at: nowIso,
        })
        .where(eq(events.id, item.id));
    }
    setNowMs(Date.now());
  }, []);

  const completeTaskFromReminder = useCallback(async (taskId: string) => {
    const nowIso = new Date().toISOString();
    await localDb
      .update(tasks)
      .set({
        status: 'done',
        completed_at: nowIso,
        reminded_at: nowIso,
        updated_at: nowIso,
      })
      .where(eq(tasks.id, taskId));
    setNowMs(Date.now());
  }, []);

  return {
    activeReminders,
    dueReminders,
    upcomingReminders,
    permission,
    requestPermission,
    snoozeReminder,
    dismissReminder,
    completeTaskFromReminder,
  };
}
