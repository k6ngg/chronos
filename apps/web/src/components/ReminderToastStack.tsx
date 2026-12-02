import { Bell, Check, Clock, X } from 'lucide-react';
import type { ReminderItem } from '../notifications/useReminderScheduler.js';

interface ReminderToastStackProps {
  dueReminders: ReminderItem[];
  onSnooze: (item: ReminderItem, minutes: number) => Promise<void>;
  onDismiss: (item: ReminderItem) => Promise<void>;
  onCompleteTask: (taskId: string) => Promise<void>;
  onOpenItem: (item: ReminderItem) => void;
}

export function ReminderToastStack({
  dueReminders,
  onSnooze,
  onDismiss,
  onCompleteTask,
  onOpenItem,
}: ReminderToastStackProps) {
  if (dueReminders.length === 0) return null;

  const visible = dueReminders.slice(0, 3);

  return (
    <div
      aria-live="polite"
      data-testid="reminder-toast-stack"
      className="fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-[360px] flex-col gap-2.5"
    >
      {visible.map((item) => {
        const timeStr = new Date(item.remindAt).toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
        });

        return (
          <div
            key={`${item.kind}-${item.id}`}
            data-testid="reminder-toast-card"
            className="chronos-enter relative overflow-hidden rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] p-3.5 text-[var(--text-primary)]"
            style={{ boxShadow: 'var(--shadow-float)' }}
          >
            <span
              aria-hidden="true"
              className="absolute bottom-0 left-0 top-0 w-[3px]"
              style={{ backgroundColor: item.color ?? 'var(--accent)' }}
            />

            <div className="flex items-start justify-between gap-2 pl-1.5">
              <button
                type="button"
                onClick={() => onOpenItem(item)}
                className="chronos-focus min-w-0 flex-1 text-left"
              >
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  <Bell
                    strokeWidth={1.5}
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: 'var(--accent)' }}
                  />
                  <span>{item.kind === 'event' ? 'Compromisso' : 'Lembrete'}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">{timeStr}</span>
                </div>
                <p className="mt-1 truncate text-[14px] font-medium leading-5 text-[var(--text-primary)]">
                  {item.title}
                </p>
                {item.subtitle && (
                  <p className="mt-0.5 truncate text-[12px] text-[var(--text-secondary)]">
                    {item.subtitle}
                  </p>
                )}
              </button>

              <button
                type="button"
                data-testid="btn-dismiss-reminder-toast"
                onClick={() => void onDismiss(item)}
                aria-label="Dispensar lembrete"
                title="Dispensar"
                className="chronos-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
              >
                <X strokeWidth={1.5} className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-3 flex items-center justify-between gap-1.5 border-t border-[var(--hairline)] pl-1.5 pt-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="btn-snooze-10m"
                  onClick={() => void onSnooze(item, 10)}
                  className="chronos-focus inline-flex h-7 items-center gap-1 rounded-[6px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2 font-mono text-[11px] tabular-nums text-[var(--text-secondary)] hover:border-[var(--hairline-strong)] hover:text-[var(--text-primary)]"
                >
                  <Clock strokeWidth={1.5} className="h-3 w-3" />
                  <span>+10m</span>
                </button>
                <button
                  type="button"
                  data-testid="btn-snooze-1h"
                  onClick={() => void onSnooze(item, 60)}
                  className="chronos-focus inline-flex h-7 items-center gap-1 rounded-[6px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2 font-mono text-[11px] tabular-nums text-[var(--text-secondary)] hover:border-[var(--hairline-strong)] hover:text-[var(--text-primary)]"
                >
                  <Clock strokeWidth={1.5} className="h-3 w-3" />
                  <span>+1h</span>
                </button>
              </div>

              {item.kind === 'task' ? (
                <button
                  type="button"
                  data-testid="btn-complete-reminder-task"
                  onClick={() => void onCompleteTask(item.id)}
                  className="chronos-focus inline-flex h-7 items-center gap-1 rounded-[6px] bg-[var(--btn-primary-bg)] px-2.5 text-[12px] font-medium text-[var(--btn-primary-fg)] hover:bg-[var(--btn-primary-bg-hover)]"
                >
                  <Check strokeWidth={1.5} className="h-3.5 w-3.5" />
                  <span>Concluir</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void onDismiss(item)}
                  className="chronos-focus inline-flex h-7 items-center rounded-[6px] bg-[var(--surface-raised)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  Ciente
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
