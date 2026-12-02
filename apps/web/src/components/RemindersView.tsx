import { Bell, BellRing, Check, Clock, Plus, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { localDb } from '../db/powersync.js';
import { tasks } from '../db/schema.js';
import type {
  NotificationPermissionState,
  ReminderItem,
} from '../notifications/useReminderScheduler.js';

interface RemindersViewProps {
  userId: string;
  dueReminders: ReminderItem[];
  upcomingReminders: ReminderItem[];
  permission: NotificationPermissionState;
  onRequestPermission: () => Promise<NotificationPermissionState>;
  onSnooze: (item: ReminderItem, minutes: number) => Promise<void>;
  onDismiss: (item: ReminderItem) => Promise<void>;
  onCompleteTask: (taskId: string) => Promise<void>;
  onOpenItem: (item: ReminderItem) => void;
}

type PresetMode = '30m' | '1h' | 'tonight' | 'tomorrow9' | 'custom';

function computePresetDate(mode: PresetMode, customValue: string): Date | null {
  const now = new Date();
  switch (mode) {
    case '30m':
      return new Date(now.getTime() + 30 * 60_000);
    case '1h':
      return new Date(now.getTime() + 60 * 60_000);
    case 'tonight': {
      const d = new Date(now);
      d.setHours(18, 0, 0, 0);
      if (d.getTime() <= now.getTime()) {
        d.setDate(d.getDate() + 1);
      }
      return d;
    }
    case 'tomorrow9': {
      const d = new Date(now);
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return d;
    }
    case 'custom': {
      if (!customValue) return null;
      const d = new Date(customValue);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
}

function formatReminderTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function RemindersView({
  userId,
  dueReminders,
  upcomingReminders,
  permission,
  onRequestPermission,
  onSnooze,
  onDismiss,
  onCompleteTask,
  onOpenItem,
}: RemindersViewProps) {
  const [title, setTitle] = useState('');
  const [preset, setPreset] = useState<PresetMode>('1h');
  const [customDateTime, setCustomDateTime] = useState('');

  const handleCreateQuickReminder = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    const targetDate = computePresetDate(preset, customDateTime);
    if (!targetDate) return;

    const nowIso = new Date().toISOString();
    const y = targetDate.getFullYear();
    const m = String(targetDate.getMonth() + 1).padStart(2, '0');
    const day = String(targetDate.getDate()).padStart(2, '0');

    await localDb.insert(tasks).values({
      id: crypto.randomUUID(),
      user_id: userId,
      title: trimmed,
      status: 'todo',
      priority: 'medium',
      due_date: `${y}-${m}-${day}`,
      remind_at: targetDate.toISOString(),
      reminded_at: null,
      is_daily_focus: 0,
      created_at: nowIso,
      updated_at: nowIso,
    });

    setTitle('');
    if (permission === 'default') {
      void onRequestPermission();
    }
  };

  return (
    <div className="space-y-6" data-testid="reminders-view">
      {/* Notification permission bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3">
        <div className="flex items-center gap-2.5 text-[13px]">
          <BellRing
            strokeWidth={1.5}
            className="h-4 w-4 shrink-0"
            style={{
              color:
                permission === 'granted' ? 'var(--sem-positive)' : 'var(--text-muted)',
            }}
          />
          <span className="text-[var(--text-secondary)]">
            {permission === 'granted' && 'Notificações nativas do sistema ativas neste dispositivo'}
            {permission === 'default' &&
              'Ative as notificações do navegador para receber alertas mesmo em outra aba'}
            {permission === 'denied' &&
              'Notificações nativas bloqueadas no navegador — os alertas continuarão aparecendo dentro do Chronos'}
            {permission === 'unsupported' &&
              'Alertas ativos dentro do Chronos (navegador sem API de notificação)'}
          </span>
        </div>

        {permission === 'default' && (
          <button
            type="button"
            data-testid="btn-enable-notifications"
            onClick={() => void onRequestPermission()}
            className="chronos-focus h-8 rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-raised)] px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            Ativar notificações
          </button>
        )}
      </div>

      {/* Quick Reminder Capture */}
      <form
        onSubmit={handleCreateQuickReminder}
        data-testid="form-quick-reminder"
        className="space-y-2 rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] p-3"
        style={{ boxShadow: 'var(--shadow-card)' }}
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 px-1">
            <Plus strokeWidth={1.5} className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
            <input
              type="text"
              data-testid="input-quick-reminder"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Novo lembrete rápido (ex: Ligar para o cliente)"
              className="h-9 w-full bg-transparent text-[14px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Quando lembrar"
              data-testid="select-quick-reminder-preset"
              value={preset}
              onChange={(e) => setPreset(e.target.value as PresetMode)}
              className="chronos-input h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2.5 text-[13px] text-[var(--text-secondary)]"
            >
              <option value="30m">Daqui a 30 min</option>
              <option value="1h">Daqui a 1 hora</option>
              <option value="tonight">Hoje às 18:00</option>
              <option value="tomorrow9">Amanhã às 09:00</option>
              <option value="custom">Escolher data e hora...</option>
            </select>

            {preset === 'custom' && (
              <input
                type="datetime-local"
                required
                data-testid="input-quick-reminder-custom"
                value={customDateTime}
                onChange={(e) => setCustomDateTime(e.target.value)}
                className="chronos-input h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2.5 font-mono text-[12px] text-[var(--text-primary)]"
              />
            )}

            <button
              type="submit"
              data-testid="btn-add-quick-reminder"
              className="chronos-focus h-9 rounded-[8px] bg-[var(--btn-primary-bg)] px-4 text-[13px] font-medium text-[var(--btn-primary-fg)] hover:bg-[var(--btn-primary-bg-hover)]"
            >
              Programar
            </button>
          </div>
        </div>
      </form>

      {/* Due / Awaiting action */}
      {dueReminders.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center gap-2 px-1">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: 'var(--accent)' }}
            />
            <h2 className="text-[13px] font-medium text-[var(--text-primary)]">
              Aguardando ação ({dueReminders.length})
            </h2>
          </div>

          <div className="divide-y divide-[var(--hairline)] overflow-hidden rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--surface-card)]">
            {dueReminders.map((item) => (
              <div
                key={`${item.kind}-${item.id}`}
                data-testid="due-reminder-row"
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => onOpenItem(item)}
                  className="chronos-focus min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[12px] tabular-nums text-[var(--accent)]">
                      {formatReminderTimestamp(item.remindAt)}
                    </span>
                    <span className="rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                      {item.kind === 'event' ? 'Compromisso' : 'Tarefa'}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-[14px] font-medium text-[var(--text-primary)]">
                    {item.title}
                  </p>
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void onSnooze(item, 10)}
                    className="chronos-focus h-8 rounded-[6px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2.5 font-mono text-[11px] tabular-nums text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    +10m
                  </button>
                  <button
                    type="button"
                    onClick={() => void onSnooze(item, 60)}
                    className="chronos-focus h-8 rounded-[6px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2.5 font-mono text-[11px] tabular-nums text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    +1h
                  </button>
                  {item.kind === 'task' && (
                    <button
                      type="button"
                      onClick={() => void onCompleteTask(item.id)}
                      aria-label="Concluir tarefa"
                      className="chronos-focus inline-flex h-8 items-center gap-1 rounded-[6px] bg-[var(--btn-primary-bg)] px-2.5 text-[12px] font-medium text-[var(--btn-primary-fg)]"
                    >
                      <Check strokeWidth={1.5} className="h-3.5 w-3.5" />
                      <span>Concluir</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void onDismiss(item)}
                    aria-label="Dispensar"
                    title="Dispensar"
                    className="chronos-focus flex h-8 w-8 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
                  >
                    <X strokeWidth={1.5} className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Upcoming scheduled reminders */}
      <section className="space-y-2.5">
        <h2 className="px-1 text-[13px] font-medium text-[var(--text-secondary)]">
          Programados ({upcomingReminders.length})
        </h2>

        <div className="overflow-hidden rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)]">
          {upcomingReminders.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1.5 px-6 py-12 text-center">
              <Bell strokeWidth={1.5} className="h-5 w-5 text-[var(--text-muted)]" />
              <p className="text-[14px] font-medium text-[var(--text-secondary)]">
                Nenhum lembrete futuro programado
              </p>
              <p className="text-[12px] text-[var(--text-muted)]">
                Use a barra acima ou defina lembretes dentro de suas tarefas e compromissos.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--hairline)]">
              {upcomingReminders.map((item) => (
                <li
                  key={`${item.kind}-${item.id}`}
                  data-testid="upcoming-reminder-row"
                  className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--surface-hover)]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenItem(item)}
                    className="chronos-focus flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[12px] tabular-nums text-[var(--text-secondary)]">
                      <Clock strokeWidth={1.5} className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      {formatReminderTimestamp(item.remindAt)}
                    </span>
                    <span className="truncate text-[14px] text-[var(--text-primary)]">
                      {item.title}
                    </span>
                    <span className="hidden shrink-0 rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] sm:inline-block">
                      {item.kind === 'event' ? 'Compromisso' : 'Tarefa'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void onDismiss(item)}
                    aria-label="Cancelar aviso"
                    title="Dispensar lembrete"
                    className="chronos-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--sem-negative)]"
                  >
                    <X strokeWidth={1.5} className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
