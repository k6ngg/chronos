import { Bell, ChevronLeft, ChevronRight, Clock, MapPin, Plus } from 'lucide-react';
import { useMemo } from 'react';
import { type EventRow, isReminderActive } from '../notifications/useReminderScheduler.js';
import type { TaskRow } from './TaskDetailDrawer.js';

interface AgendaViewProps {
  selectedDateKey: string;
  todayKey: string;
  onSelectDateKey: (dateKey: string) => void;
  events: EventRow[];
  tasks: TaskRow[];
  workStartHour: number;
  workEndHour: number;
  onCreateEvent: (dateKey: string, hour?: number) => void;
  onSelectEvent: (eventId: string) => void;
  onSelectTask: (taskId: string) => void;
  onToggleTask: (taskId: string, status: string | null) => Promise<void>;
}

function toLocalDateKey(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftDateKey(baseKey: string, deltaDays: number): string {
  const d = new Date(`${baseKey}T12:00:00`);
  d.setDate(d.getDate() + deltaDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatTimeRange(startIso: string | null, endIso: string | null): string {
  if (!startIso) return '';
  const s = new Date(startIso);
  if (Number.isNaN(s.getTime())) return '';
  const startLabel = s.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (!endIso) return startLabel;
  const e = new Date(endIso);
  if (Number.isNaN(e.getTime())) return startLabel;
  const endLabel = e.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${startLabel}–${endLabel}`;
}

export function AgendaView({
  selectedDateKey,
  todayKey,
  onSelectDateKey,
  events,
  tasks,
  workStartHour,
  workEndHour,
  onCreateEvent,
  onSelectEvent,
  onSelectTask,
  onToggleTask,
}: AgendaViewProps) {
  const weekDays = useMemo(() => {
    const startOffset = -1;
    return Array.from({ length: 7 }, (_, i) => {
      const key = shiftDateKey(selectedDateKey, startOffset + i);
      const dateObj = new Date(`${key}T12:00:00`);
      const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })
        .format(dateObj)
        .replace('.', '');
      const dayNum = String(dateObj.getDate()).padStart(2, '0');
      const count =
        events.filter((ev) => toLocalDateKey(ev.start_time) === key).length +
        tasks.filter((t) => toLocalDateKey(t.scheduled_start) === key).length;
      return { key, weekday, dayNum, count };
    });
  }, [selectedDateKey, events, tasks]);

  const dayEvents = useMemo(
    () =>
      events
        .filter((ev) => toLocalDateKey(ev.start_time) === selectedDateKey)
        .sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? '')),
    [events, selectedDateKey],
  );

  const allDayEvents = useMemo(
    () => dayEvents.filter((ev) => Boolean(ev.is_all_day)),
    [dayEvents],
  );

  const timedEvents = useMemo(
    () => dayEvents.filter((ev) => !ev.is_all_day),
    [dayEvents],
  );

  const scheduledTasks = useMemo(
    () =>
      tasks
        .filter((t) => toLocalDateKey(t.scheduled_start) === selectedDateKey)
        .sort((a, b) => (a.scheduled_start ?? '').localeCompare(b.scheduled_start ?? '')),
    [tasks, selectedDateKey],
  );

  const hours = useMemo(() => {
    let minH = Math.max(0, Math.min(22, workStartHour));
    let maxH = Math.max(minH + 1, Math.min(23, workEndHour));

    for (const ev of timedEvents) {
      if (ev.start_time) {
        const h = new Date(ev.start_time).getHours();
        if (!Number.isNaN(h)) {
          minH = Math.min(minH, h);
          maxH = Math.max(maxH, h);
        }
      }
    }
    for (const t of scheduledTasks) {
      if (t.scheduled_start) {
        const h = new Date(t.scheduled_start).getHours();
        if (!Number.isNaN(h)) {
          minH = Math.min(minH, h);
          maxH = Math.max(maxH, h);
        }
      }
    }

    const list: number[] = [];
    for (let h = minH; h <= maxH; h += 1) {
      list.push(h);
    }
    return list;
  }, [workStartHour, workEndHour, timedEvents, scheduledTasks]);

  const currentHour = new Date().getHours();
  const isTodaySelected = selectedDateKey === todayKey;

  const selectedLabel = useMemo(() => {
    const d = new Date(`${selectedDateKey}T12:00:00`);
    const text = new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(d);
    return text.charAt(0).toUpperCase() + text.slice(1);
  }, [selectedDateKey]);

  return (
    <div className="space-y-6" data-testid="agenda-view">
      {/* Top date controls & new appointment button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-card)] p-0.5">
            <button
              type="button"
              onClick={() => onSelectDateKey(shiftDateKey(selectedDateKey, -1))}
              aria-label="Dia anterior"
              className="chronos-focus flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft strokeWidth={1.5} className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onSelectDateKey(todayKey)}
              className="chronos-focus h-8 rounded-[6px] px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-raised)]"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => onSelectDateKey(shiftDateKey(selectedDateKey, 1))}
              aria-label="Próximo dia"
              className="chronos-focus flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
            >
              <ChevronRight strokeWidth={1.5} className="h-4 w-4" />
            </button>
          </div>
          <span className="text-[14px] font-medium text-[var(--text-secondary)]">
            {selectedLabel}
          </span>
        </div>

        <button
          type="button"
          data-testid="btn-new-event"
          onClick={() => onCreateEvent(selectedDateKey)}
          className="chronos-focus inline-flex h-9 items-center gap-2 rounded-[8px] bg-[var(--btn-primary-bg)] px-3.5 text-[13px] font-medium text-[var(--btn-primary-fg)] transition-[background-color,transform] duration-150 hover:bg-[var(--btn-primary-bg-hover)] active:scale-[0.98]"
        >
          <Plus strokeWidth={1.5} className="h-4 w-4" />
          <span>Novo compromisso</span>
        </button>
      </div>

      {/* 7-day strip */}
      <div className="grid grid-cols-7 gap-2">
        {weekDays.map((d) => {
          const active = d.key === selectedDateKey;
          const isToday = d.key === todayKey;
          return (
            <button
              key={d.key}
              type="button"
              onClick={() => onSelectDateKey(d.key)}
              style={{ boxShadow: active ? 'var(--bevel-top)' : undefined }}
              className={`chronos-focus flex flex-col items-center justify-center rounded-[10px] border py-2.5 transition-colors duration-150 ${
                active
                  ? 'border-[var(--hairline-strong)] bg-[var(--surface-raised)] text-[var(--text-primary)]'
                  : 'border-[var(--hairline)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[var(--hairline-strong)]'
              }`}
            >
              <span className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                {d.weekday}
              </span>
              <span
                className="mt-0.5 font-mono text-[16px] font-medium tabular-nums"
                style={{ color: isToday && !active ? 'var(--accent)' : undefined }}
              >
                {d.dayNum}
              </span>
              <span className="mt-1 h-1.5">
                {d.count > 0 && (
                  <span
                    className="block h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: active ? 'var(--accent)' : 'var(--text-muted)' }}
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* All-day events banner */}
      {allDayEvents.length > 0 && (
        <div className="rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)] p-3">
          <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Dia inteiro
          </div>
          <div className="flex flex-wrap gap-2">
            {allDayEvents.map((ev) => (
              <button
                key={ev.id}
                type="button"
                data-testid="agenda-event-item"
                onClick={() => onSelectEvent(ev.id)}
                className="chronos-focus inline-flex items-center gap-2 rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-raised)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-primary)]"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: ev.color ?? '#e05a2b' }}
                />
                <span>{ev.title}</span>
                {ev.location && (
                  <span className="text-[12px] font-normal text-[var(--text-muted)]">
                    · {ev.location}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Calibrated hourly timeline */}
      <section
        aria-label="Linha do tempo do dia"
        className="overflow-hidden rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)]"
        style={{ boxShadow: 'var(--shadow-card)' }}
      >
        <div className="divide-y divide-[var(--hairline)]">
          {hours.map((hour) => {
            const hourLabel = `${String(hour).padStart(2, '0')}:00`;
            const isNowHour = isTodaySelected && currentHour === hour;
            const slotEvents = timedEvents.filter((ev) => {
              if (!ev.start_time) return false;
              return new Date(ev.start_time).getHours() === hour;
            });
            const slotTasks = scheduledTasks.filter((t) => {
              if (!t.scheduled_start) return false;
              return new Date(t.scheduled_start).getHours() === hour;
            });

            return (
              <div
                key={hour}
                className="group relative flex min-h-14 items-stretch"
                style={{
                  backgroundColor: isNowHour ? 'rgba(224, 90, 43, 0.03)' : undefined,
                }}
              >
                {isNowHour && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 top-0 w-[2px]"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                )}

                <button
                  type="button"
                  onClick={() => onCreateEvent(selectedDateKey, hour)}
                  title={`Criar compromisso às ${hourLabel}`}
                  className="chronos-focus flex w-20 shrink-0 items-start justify-between border-r border-[var(--hairline)] px-3 py-3 text-left font-mono text-[12px] tabular-nums text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <span>{hourLabel}</span>
                  <Plus
                    strokeWidth={1.5}
                    className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100"
                  />
                </button>

                <div className="flex flex-1 flex-col gap-2 p-2.5">
                  {slotEvents.map((ev) => {
                    const hasReminder = isReminderActive(ev.remind_at, ev.reminded_at);
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        data-testid="agenda-event-item"
                        onClick={() => onSelectEvent(ev.id)}
                        className="chronos-focus relative flex w-full items-center justify-between gap-3 overflow-hidden rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-raised)] px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
                      >
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0 left-0 top-0 w-[3px]"
                          style={{ backgroundColor: ev.color ?? '#e05a2b' }}
                        />
                        <div className="min-w-0 pl-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)]">
                              {formatTimeRange(ev.start_time, ev.end_time)}
                            </span>
                            <span className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                              {ev.title}
                            </span>
                          </div>
                          {ev.location && (
                            <div className="mt-0.5 flex items-center gap-1 text-[12px] text-[var(--text-muted)]">
                              <MapPin strokeWidth={1.5} className="h-3 w-3 shrink-0" />
                              <span className="truncate">{ev.location}</span>
                            </div>
                          )}
                        </div>

                        {hasReminder && (
                          <Bell
                            strokeWidth={1.5}
                            className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                          />
                        )}
                      </button>
                    );
                  })}

                  {slotTasks.map((t) => {
                    const isDone = t.status === 'done';
                    const timeStr = t.scheduled_start
                      ? new Date(t.scheduled_start).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '';

                    return (
                      <div
                        key={t.id}
                        className="flex items-center justify-between gap-3 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-3 py-2"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => void onToggleTask(t.id, t.status)}
                            aria-label={isDone ? 'Reabrir tarefa' : 'Concluir tarefa'}
                            className={`chronos-focus flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border ${
                              isDone
                                ? 'border-transparent bg-[var(--sem-positive)] text-[#0f0f10]'
                                : 'border-[var(--hairline-strong)] bg-transparent'
                            }`}
                          >
                            {isDone && (
                              <svg viewBox="0 0 12 12" fill="none" className="h-3 w-3">
                                <path
                                  d="M2.5 6.25L5 8.75L9.5 3.5"
                                  stroke="currentColor"
                                  strokeWidth="1.75"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onSelectTask(t.id)}
                            className="chronos-focus flex min-w-0 flex-1 items-center gap-2 text-left"
                          >
                            <span className="font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                              {timeStr}
                            </span>
                            <span
                              className={`truncate text-[13px] ${
                                isDone
                                  ? 'text-[var(--text-muted)] line-through'
                                  : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {t.title}
                            </span>
                          </button>
                        </div>

                        {t.duration_minutes && (
                          <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                            <Clock strokeWidth={1.5} className="h-3 w-3" />
                            {t.duration_minutes}m
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
