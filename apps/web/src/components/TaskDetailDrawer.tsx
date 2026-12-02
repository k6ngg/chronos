import type { TaskPriority } from '@chronos/shared';
import { toCompilableQuery } from '@powersync/drizzle-driver';
import { useQuery } from '@powersync/react';
import { and, asc, eq } from 'drizzle-orm';
import {
  Bell,
  Calendar,
  Clock,
  Folder,
  Plus,
  Star,
  Tag as TagIcon,
  Trash2,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { localDb } from '../db/powersync.js';
import { subtasks, taskTags, tasks } from '../db/schema.js';

export interface TaskRow {
  id: string;
  user_id: string | null;
  project_id: string | null;
  title: string | null;
  notes: string | null;
  status: string | null;
  priority: string | null;
  due_date: string | null;
  scheduled_start: string | null;
  duration_minutes: number | null;
  recurrence_rule: string | null;
  is_daily_focus: number | null;
  remind_at: string | null;
  reminded_at: string | null;
  completed_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ProjectRow {
  id: string;
  name: string | null;
  color: string | null;
  sort_order: number | null;
}

export interface TagRow {
  id: string;
  name: string | null;
  color: string | null;
}

interface TaskDetailDrawerProps {
  task: TaskRow;
  userId: string;
  projects: ProjectRow[];
  allTags: TagRow[];
  onClose: () => void;
  onDeleteTask: (taskId: string) => Promise<void>;
}

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];

function toLocalTimeInput(isoString: string | null): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function toLocalDateTimeInput(isoString: string | null): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${hh}:${mm}`;
}

function combineDateAndTime(dateStr: string | null, timeStr: string): string | null {
  if (!timeStr) return null;
  const baseDate = dateStr || new Date().toISOString().slice(0, 10);
  const candidate = new Date(`${baseDate}T${timeStr}:00`);
  if (Number.isNaN(candidate.getTime())) return null;
  return candidate.toISOString();
}

export function TaskDetailDrawer({
  task,
  userId,
  projects,
  allTags,
  onClose,
  onDeleteTask,
}: TaskDetailDrawerProps) {
  const [title, setTitle] = useState(task.title ?? '');
  const [notes, setNotes] = useState(task.notes ?? '');
  const [priority, setPriority] = useState<TaskPriority>(
    (task.priority as TaskPriority | null) ?? 'medium',
  );
  const [projectId, setProjectId] = useState<string>(task.project_id ?? '');
  const [dueDate, setDueDate] = useState<string>(task.due_date ?? '');
  const [scheduledTime, setScheduledTime] = useState<string>(() =>
    toLocalTimeInput(task.scheduled_start),
  );
  const [durationMinutes, setDurationMinutes] = useState<string>(
    task.duration_minutes ? String(task.duration_minutes) : '',
  );
  const [remindAtInput, setRemindAtInput] = useState<string>(() =>
    toLocalDateTimeInput(task.remind_at),
  );
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');

  useEffect(() => {
    setTitle(task.title ?? '');
    setNotes(task.notes ?? '');
    setPriority((task.priority as TaskPriority | null) ?? 'medium');
    setProjectId(task.project_id ?? '');
    setDueDate(task.due_date ?? '');
    setScheduledTime(toLocalTimeInput(task.scheduled_start));
    setDurationMinutes(task.duration_minutes ? String(task.duration_minutes) : '');
    setRemindAtInput(toLocalDateTimeInput(task.remind_at));
  }, [
    task.id,
    task.title,
    task.notes,
    task.priority,
    task.project_id,
    task.due_date,
    task.scheduled_start,
    task.duration_minutes,
    task.remind_at,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const subtasksQuery = useMemo(
    () =>
      toCompilableQuery(
        localDb
          .select()
          .from(subtasks)
          .where(eq(subtasks.task_id, task.id))
          .orderBy(asc(subtasks.sort_order), asc(subtasks.created_at)),
      ),
    [task.id],
  );

  const taskTagsQuery = useMemo(
    () =>
      toCompilableQuery(
        localDb.select().from(taskTags).where(eq(taskTags.task_id, task.id)),
      ),
    [task.id],
  );

  const { data: subtaskList } = useQuery(subtasksQuery);
  const { data: taskTagLinks } = useQuery(taskTagsQuery);

  const assignedTagIds = useMemo(
    () => new Set(taskTagLinks.map((link) => link.tag_id).filter(Boolean) as string[]),
    [taskTagLinks],
  );

  const patchTask = async (patch: Record<string, unknown>) => {
    await localDb
      .update(tasks)
      .set({
        ...patch,
        updated_at: new Date().toISOString(),
      })
      .where(eq(tasks.id, task.id));
  };

  const handleTitleBlur = () => {
    const trimmed = title.trim();
    if (trimmed && trimmed !== task.title) {
      void patchTask({ title: trimmed });
    } else if (!trimmed) {
      setTitle(task.title ?? '');
    }
  };

  const handleNotesBlur = () => {
    const normalized = notes.trim() ? notes : null;
    if (normalized !== (task.notes ?? null)) {
      void patchTask({ notes: normalized });
    }
  };

  const handleAddSubtask = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed) return;
    const nowIso = new Date().toISOString();
    await localDb.insert(subtasks).values({
      id: crypto.randomUUID(),
      user_id: userId,
      task_id: task.id,
      title: trimmed,
      is_completed: 0,
      sort_order: subtaskList.length,
      created_at: nowIso,
      updated_at: nowIso,
    });
    setNewSubtaskTitle('');
  };

  const handleToggleSubtask = async (subtaskId: string, current: number | null) => {
    await localDb
      .update(subtasks)
      .set({
        is_completed: current ? 0 : 1,
        updated_at: new Date().toISOString(),
      })
      .where(eq(subtasks.id, subtaskId));
  };

  const handleDeleteSubtask = async (subtaskId: string) => {
    await localDb.delete(subtasks).where(eq(subtasks.id, subtaskId));
  };

  const handleToggleTag = async (tagId: string) => {
    if (assignedTagIds.has(tagId)) {
      await localDb
        .delete(taskTags)
        .where(and(eq(taskTags.task_id, task.id), eq(taskTags.tag_id, tagId)));
    } else {
      await localDb.insert(taskTags).values({
        id: crypto.randomUUID(),
        user_id: userId,
        task_id: task.id,
        tag_id: tagId,
      });
    }
  };

  const completedSubtasks = subtaskList.filter((s) => Boolean(s.is_completed)).length;
  const isFocus = Boolean(task.is_daily_focus);

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/40 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-label="Detalhes da tarefa"
        data-testid="task-detail-drawer"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-[440px] flex-col border-l border-[var(--hairline-strong)] bg-[var(--surface-page)] text-[var(--text-primary)]"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        {/* Header */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--hairline)] px-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void patchTask({ is_daily_focus: isFocus ? 0 : 1 })}
              style={{ color: isFocus ? 'var(--accent)' : undefined }}
              className="chronos-focus inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-card)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--hairline-strong)] hover:text-[var(--text-primary)]"
            >
              <Star
                strokeWidth={1.5}
                className="h-3.5 w-3.5"
                fill={isFocus ? 'currentColor' : 'none'}
              />
              <span>{isFocus ? 'Em foco' : 'Foco do dia'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="drawer-delete-task"
              onClick={async () => {
                await onDeleteTask(task.id);
                onClose();
              }}
              aria-label="Excluir tarefa"
              title="Excluir tarefa"
              className="chronos-focus flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-raised)] hover:text-[var(--sem-negative)]"
            >
              <Trash2 strokeWidth={1.5} className="h-4 w-4" />
            </button>
            <button
              type="button"
              data-testid="drawer-close"
              onClick={onClose}
              aria-label="Fechar detalhes"
              className="chronos-focus flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
            >
              <X strokeWidth={1.5} className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {/* Title */}
          <div>
            <input
              type="text"
              data-testid="drawer-task-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={handleTitleBlur}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              className="chronos-input w-full rounded-[8px] border border-transparent bg-transparent px-2 py-1.5 text-[18px] font-medium leading-6 text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--hairline)] focus:border-[var(--accent)] focus:bg-[var(--surface-card)]"
            />
          </div>

          {/* Metadata grid */}
          <div className="grid grid-cols-2 gap-3 rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                <Folder strokeWidth={1.5} className="h-3.5 w-3.5" />
                <span>Projeto</span>
              </label>
              <select
                data-testid="drawer-select-project"
                value={projectId}
                onChange={(e) => {
                  const val = e.target.value;
                  setProjectId(val);
                  void patchTask({ project_id: val || null });
                }}
                className="chronos-input h-9 w-full rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2.5 text-[13px] text-[var(--text-primary)]"
              >
                <option value="">Caixa de entrada</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-[12px] text-[var(--text-muted)]">
                Prioridade
              </label>
              <select
                data-testid="drawer-select-priority"
                value={priority}
                onChange={(e) => {
                  const val = e.target.value as TaskPriority;
                  setPriority(val);
                  void patchTask({ priority: val });
                }}
                className="chronos-input h-9 w-full rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2.5 text-[13px] text-[var(--text-primary)]"
              >
                <option value="low">Baixa</option>
                <option value="medium">Média</option>
                <option value="high">Alta</option>
                <option value="urgent">Urgente</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                <Calendar strokeWidth={1.5} className="h-3.5 w-3.5" />
                <span>Data de entrega</span>
              </label>
              <input
                type="date"
                data-testid="drawer-input-due-date"
                value={dueDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setDueDate(val);
                  void patchTask({ due_date: val || null });
                }}
                className="chronos-input h-9 w-full rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2.5 font-mono text-[12px] text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                <Clock strokeWidth={1.5} className="h-3.5 w-3.5" />
                <span>Horário & Duração</span>
              </label>
              <div className="flex gap-1.5">
                <input
                  type="time"
                  data-testid="drawer-input-scheduled-time"
                  value={scheduledTime}
                  onChange={(e) => {
                    const val = e.target.value;
                    setScheduledTime(val);
                    void patchTask({
                      scheduled_start: combineDateAndTime(dueDate || null, val),
                    });
                  }}
                  className="chronos-input h-9 w-full rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2 font-mono text-[12px] text-[var(--text-primary)]"
                />
                <select
                  aria-label="Duração em minutos"
                  data-testid="drawer-select-duration"
                  value={durationMinutes}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDurationMinutes(val);
                    void patchTask({
                      duration_minutes: val ? Number(val) : null,
                    });
                  }}
                  className="chronos-input h-9 w-20 shrink-0 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-1.5 font-mono text-[12px] text-[var(--text-primary)]"
                >
                  <option value="">—</option>
                  {DURATION_PRESETS.map((m) => (
                    <option key={m} value={m}>
                      {m}m
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="col-span-2 border-t border-[var(--hairline)] pt-3">
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="drawer-input-remind-at"
                  className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]"
                >
                  <Bell strokeWidth={1.5} className="h-3.5 w-3.5" />
                  <span>Lembrete</span>
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date(Date.now() + 60 * 60_000);
                      const localVal = toLocalDateTimeInput(d.toISOString());
                      setRemindAtInput(localVal);
                      void patchTask({ remind_at: d.toISOString(), reminded_at: null });
                    }}
                    className="chronos-focus rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    +1h
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      d.setDate(d.getDate() + 1);
                      d.setHours(9, 0, 0, 0);
                      const localVal = toLocalDateTimeInput(d.toISOString());
                      setRemindAtInput(localVal);
                      void patchTask({ remind_at: d.toISOString(), reminded_at: null });
                    }}
                    className="chronos-focus rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Amanhã 09h
                  </button>
                  {remindAtInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setRemindAtInput('');
                        void patchTask({ remind_at: null, reminded_at: null });
                      }}
                      className="chronos-focus rounded-[4px] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--sem-negative)]"
                    >
                      Limpar
                    </button>
                  )}
                </div>
              </div>
              <input
                id="drawer-input-remind-at"
                type="datetime-local"
                data-testid="drawer-input-remind-at"
                value={remindAtInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setRemindAtInput(val);
                  if (!val) {
                    void patchTask({ remind_at: null, reminded_at: null });
                  } else {
                    const parsed = new Date(val);
                    if (!Number.isNaN(parsed.getTime())) {
                      void patchTask({
                        remind_at: parsed.toISOString(),
                        reminded_at: null,
                      });
                    }
                  }
                }}
                className="chronos-input h-9 w-full rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2.5 font-mono text-[12px] text-[var(--text-primary)]"
              />
            </div>
          </div>

          {/* Tags */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)]">
              <TagIcon strokeWidth={1.5} className="h-3.5 w-3.5" />
              <span>Etiquetas</span>
            </div>
            {allTags.length === 0 ? (
              <p className="text-[12px] text-[var(--text-muted)]">
                Crie etiquetas na barra lateral para organizar suas tarefas.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {allTags.map((tag) => {
                  const selected = assignedTagIds.has(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => void handleToggleTag(tag.id)}
                      className={`chronos-focus inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1 text-[12px] transition-colors duration-150 ${
                        selected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'border-[var(--hairline)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[var(--hairline-strong)]'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: tag.color ?? '#64748b' }}
                      />
                      <span>{tag.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Subtasks */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-[var(--text-muted)]">
                Subtarefas
              </span>
              {subtaskList.length > 0 && (
                <span className="font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                  {completedSubtasks}/{subtaskList.length}
                </span>
              )}
            </div>

            <div className="overflow-hidden rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)]">
              {subtaskList.length > 0 && (
                <ul className="divide-y divide-[var(--hairline)]">
                  {subtaskList.map((sub) => {
                    const done = Boolean(sub.is_completed);
                    return (
                      <li
                        key={sub.id}
                        data-testid="subtask-item"
                        className="group flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-[var(--surface-hover)]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => void handleToggleSubtask(sub.id, sub.is_completed)}
                            aria-label={done ? 'Reabrir subtarefa' : 'Concluir subtarefa'}
                            className={`chronos-focus flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                              done
                                ? 'border-transparent bg-[var(--sem-positive)] text-[#0f0f10]'
                                : 'border-[var(--hairline-strong)] bg-transparent'
                            }`}
                          >
                            {done && (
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
                          <span
                            className={`truncate text-[13px] ${
                              done
                                ? 'text-[var(--text-muted)] line-through'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {sub.title}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleDeleteSubtask(sub.id)}
                          aria-label="Remover subtarefa"
                          className="chronos-focus flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100 hover:text-[var(--sem-negative)]"
                        >
                          <Trash2 strokeWidth={1.5} className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <form
                onSubmit={handleAddSubtask}
                className="flex items-center gap-2 border-t border-[var(--hairline)] px-3 py-2 first:border-t-0"
              >
                <Plus strokeWidth={1.5} className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                <input
                  type="text"
                  data-testid="input-new-subtask"
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  placeholder="Adicionar subtarefa"
                  className="h-7 w-full bg-transparent text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
                />
              </form>
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <label
              htmlFor="drawer-notes"
              className="block text-[12px] font-medium text-[var(--text-muted)]"
            >
              Notas
            </label>
            <textarea
              id="drawer-notes"
              data-testid="drawer-textarea-notes"
              rows={5}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={handleNotesBlur}
              placeholder="Anotações, links ou contexto..."
              className="chronos-input w-full resize-y rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)] p-3 text-[13px] leading-5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>
        </div>
      </aside>
    </div>
  );
}
