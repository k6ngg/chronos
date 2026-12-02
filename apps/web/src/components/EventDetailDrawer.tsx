import { eq } from 'drizzle-orm';
import { Bell, Calendar, Clock, MapPin, Trash2, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { localDb } from '../db/powersync.js';
import { events } from '../db/schema.js';
import { computeEventRemindAt, type EventRow } from '../notifications/useReminderScheduler.js';

interface EventDetailDrawerProps {
  event: EventRow | null;
  userId: string;
  initialDateKey: string;
  initialHour?: number | null;
  onClose: () => void;
}

const EVENT_PALETTE = ['#e05a2b', '#2563eb', '#5f8575', '#a67c52', '#7c748a', '#64748b'];

const REMINDER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Sem lembrete' },
  { value: '0', label: 'No horário do evento' },
  { value: '5', label: '5 minutos antes' },
  { value: '10', label: '10 minutos antes' },
  { value: '15', label: '15 minutos antes' },
  { value: '30', label: '30 minutos antes' },
  { value: '60', label: '1 hora antes' },
  { value: '1440', label: '1 dia antes' },
];

function extractLocalDate(iso: string | null, fallback: string): string {
  if (!iso) return fallback;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function extractLocalTime(iso: string | null, fallback: string): string {
  if (!iso) return fallback;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function EventDetailDrawer({
  event,
  userId,
  initialDateKey,
  initialHour,
  onClose,
}: EventDetailDrawerProps) {
  const defaultStartHour = initialHour ?? Math.min(22, Math.max(8, new Date().getHours() + 1));
  const defaultStartStr = `${String(defaultStartHour).padStart(2, '0')}:00`;
  const defaultEndStr = `${String(Math.min(23, defaultStartHour + 1)).padStart(2, '0')}:00`;

  const [title, setTitle] = useState(event?.title ?? '');
  const [dateKey, setDateKey] = useState(() =>
    extractLocalDate(event?.start_time ?? null, initialDateKey),
  );
  const [isAllDay, setIsAllDay] = useState(Boolean(event?.is_all_day));
  const [startTime, setStartTime] = useState(() =>
    extractLocalTime(event?.start_time ?? null, defaultStartStr),
  );
  const [endTime, setEndTime] = useState(() =>
    extractLocalTime(event?.end_time ?? null, defaultEndStr),
  );
  const [location, setLocation] = useState(event?.location ?? '');
  const [color, setColor] = useState(event?.color ?? '#e05a2b');
  const [reminderMinutes, setReminderMinutes] = useState<string>(
    event?.reminder_minutes !== null && event?.reminder_minutes !== undefined
      ? String(event.reminder_minutes)
      : '15',
  );
  const [description, setDescription] = useState(event?.description ?? '');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle || !dateKey) return;

    let startIso: string;
    let endIso: string;

    if (isAllDay) {
      startIso = new Date(`${dateKey}T00:00:00`).toISOString();
      endIso = new Date(`${dateKey}T23:59:59`).toISOString();
    } else {
      const s = new Date(`${dateKey}T${startTime || '09:00'}:00`);
      let end = new Date(`${dateKey}T${endTime || '10:00'}:00`);
      if (end.getTime() <= s.getTime()) {
        end = new Date(s.getTime() + 30 * 60_000);
      }
      startIso = s.toISOString();
      endIso = end.toISOString();
    }

    const parsedReminder = reminderMinutes === '' ? null : Number(reminderMinutes);
    const remindAt = computeEventRemindAt(startIso, parsedReminder);
    const nowIso = new Date().toISOString();

    if (event) {
      const shouldResetAck = remindAt !== event.remind_at;
      await localDb
        .update(events)
        .set({
          title: trimmedTitle,
          description: description.trim() || null,
          start_time: startIso,
          end_time: endIso,
          is_all_day: isAllDay ? 1 : 0,
          location: location.trim() || null,
          color,
          reminder_minutes: parsedReminder,
          remind_at: remindAt,
          reminded_at: shouldResetAck ? null : event.reminded_at,
          updated_at: nowIso,
        })
        .where(eq(events.id, event.id));
    } else {
      await localDb.insert(events).values({
        id: crypto.randomUUID(),
        user_id: userId,
        title: trimmedTitle,
        description: description.trim() || null,
        start_time: startIso,
        end_time: endIso,
        is_all_day: isAllDay ? 1 : 0,
        location: location.trim() || null,
        color,
        reminder_minutes: parsedReminder,
        remind_at: remindAt,
        reminded_at: null,
        calendar_source: 'local',
        created_at: nowIso,
        updated_at: nowIso,
      });
    }

    onClose();
  };

  const handleDelete = async () => {
    if (!event) return;
    await localDb.delete(events).where(eq(events.id, event.id));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-label={event ? 'Editar compromisso' : 'Novo compromisso'}
        data-testid="event-detail-drawer"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-[440px] flex-col border-l border-[var(--hairline-strong)] bg-[var(--surface-page)] text-[var(--text-primary)]"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--hairline)] px-5">
          <span className="text-[14px] font-medium text-[var(--text-primary)]">
            {event ? 'Editar compromisso' : 'Novo compromisso'}
          </span>

          <div className="flex items-center gap-1">
            {event && (
              <button
                type="button"
                data-testid="btn-delete-event"
                onClick={() => void handleDelete()}
                aria-label="Excluir compromisso"
                title="Excluir compromisso"
                className="chronos-focus flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--sem-negative)]"
              >
                <Trash2 strokeWidth={1.5} className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar painel"
              className="chronos-focus flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
            >
              <X strokeWidth={1.5} className="h-4 w-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col justify-between overflow-y-auto">
          <div className="space-y-5 px-5 py-5">
            <div>
              <label
                htmlFor="event-title"
                className="mb-1.5 block text-[12px] font-medium text-[var(--text-muted)]"
              >
                Título
              </label>
              <input
                id="event-title"
                data-testid="input-event-title"
                type="text"
                required
                autoFocus={!event}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Reunião de arquitetura, Consulta..."
                className="chronos-input h-10 w-full rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>

            <div className="space-y-3 rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex-1">
                  <label
                    htmlFor="event-date"
                    className="mb-1.5 flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]"
                  >
                    <Calendar strokeWidth={1.5} className="h-3.5 w-3.5" />
                    <span>Data</span>
                  </label>
                  <input
                    id="event-date"
                    data-testid="input-event-date"
                    type="date"
                    required
                    value={dateKey}
                    onChange={(e) => setDateKey(e.target.value)}
                    className="chronos-input h-9 w-full rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2.5 font-mono text-[12px] text-[var(--text-primary)]"
                  />
                </div>

                <label className="mt-5 inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    data-testid="checkbox-event-all-day"
                    checked={isAllDay}
                    onChange={(e) => setIsAllDay(e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <span>Dia inteiro</span>
                </label>
              </div>

              {!isAllDay && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="event-start"
                      className="mb-1.5 flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]"
                    >
                      <Clock strokeWidth={1.5} className="h-3.5 w-3.5" />
                      <span>Início</span>
                    </label>
                    <input
                      id="event-start"
                      data-testid="input-event-start"
                      type="time"
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="chronos-input h-9 w-full rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2.5 font-mono text-[12px] text-[var(--text-primary)]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="event-end"
                      className="mb-1.5 flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]"
                    >
                      <Clock strokeWidth={1.5} className="h-3.5 w-3.5" />
                      <span>Término</span>
                    </label>
                    <input
                      id="event-end"
                      data-testid="input-event-end"
                      type="time"
                      required
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="chronos-input h-9 w-full rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2.5 font-mono text-[12px] text-[var(--text-primary)]"
                    />
                  </div>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="event-location"
                className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)]"
              >
                <MapPin strokeWidth={1.5} className="h-3.5 w-3.5" />
                <span>Local ou link</span>
              </label>
              <input
                id="event-location"
                data-testid="input-event-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Sala, endereço ou link da chamada"
                className="chronos-input h-9 w-full rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="event-reminder"
                  className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)]"
                >
                  <Bell strokeWidth={1.5} className="h-3.5 w-3.5" />
                  <span>Lembrete</span>
                </label>
                <select
                  id="event-reminder"
                  data-testid="select-event-reminder"
                  value={reminderMinutes}
                  onChange={(e) => setReminderMinutes(e.target.value)}
                  className="chronos-input h-9 w-full rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-card)] px-2.5 text-[13px] text-[var(--text-primary)]"
                >
                  {REMINDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="mb-1.5 block text-[12px] font-medium text-[var(--text-muted)]">
                  Cor na agenda
                </span>
                <div className="flex h-9 items-center gap-2 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-card)] px-3">
                  {EVENT_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      aria-label={`Selecionar cor ${c}`}
                      className={`h-4 w-4 rounded-full border transition-transform ${
                        color === c
                          ? 'scale-115 border-[var(--text-primary)]'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="event-description"
                className="mb-1.5 block text-[12px] font-medium text-[var(--text-muted)]"
              >
                Descrição / Pauta
              </label>
              <textarea
                id="event-description"
                data-testid="textarea-event-description"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Pauta, observações ou participantes..."
                className="chronos-input w-full resize-y rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)] p-3 text-[13px] leading-5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--hairline)] px-5 py-4">
            <button
              type="button"
              onClick={onClose}
              className="chronos-focus h-9 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              data-testid="btn-save-event"
              className="chronos-focus h-9 rounded-[8px] bg-[var(--btn-primary-bg)] px-4 text-[13px] font-medium text-[var(--btn-primary-fg)] hover:bg-[var(--btn-primary-bg-hover)]"
            >
              {event ? 'Salvar alterações' : 'Criar compromisso'}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
