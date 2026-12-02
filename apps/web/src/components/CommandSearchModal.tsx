import { CalendarClock, CheckCircle2, Folder, Search, Tag as TagIcon, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { EventRow } from '../notifications/useReminderScheduler.js';
import type { ProjectRow, TagRow, TaskRow } from './TaskDetailDrawer.js';

interface CommandSearchModalProps {
  tasks: TaskRow[];
  events: EventRow[];
  projects: ProjectRow[];
  tags: TagRow[];
  onSelectTask: (taskId: string) => void;
  onSelectEvent: (eventId: string) => void;
  onSelectProject: (projectId: string) => void;
  onSelectTag: (tagId: string) => void;
  onClose: () => void;
}

export function CommandSearchModal({
  tasks,
  events,
  projects,
  tags,
  onSelectTask,
  onSelectEvent,
  onSelectProject,
  onSelectTag,
  onClose,
}: CommandSearchModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const normalized = query.trim().toLowerCase();

  const matchedTasks = useMemo(() => {
    if (!normalized) return tasks.slice(0, 6);
    return tasks
      .filter(
        (t) =>
          (t.title ?? '').toLowerCase().includes(normalized) ||
          (t.notes ?? '').toLowerCase().includes(normalized),
      )
      .slice(0, 8);
  }, [tasks, normalized]);

  const matchedEvents = useMemo(() => {
    if (!normalized) return events.slice(0, 3);
    return events
      .filter(
        (ev) =>
          (ev.title ?? '').toLowerCase().includes(normalized) ||
          (ev.location ?? '').toLowerCase().includes(normalized) ||
          (ev.description ?? '').toLowerCase().includes(normalized),
      )
      .slice(0, 5);
  }, [events, normalized]);

  const matchedProjects = useMemo(() => {
    if (!normalized) return [];
    return projects.filter((p) => (p.name ?? '').toLowerCase().includes(normalized)).slice(0, 4);
  }, [projects, normalized]);

  const matchedTags = useMemo(() => {
    if (!normalized) return [];
    return tags.filter((t) => (t.name ?? '').toLowerCase().includes(normalized)).slice(0, 4);
  }, [tags, normalized]);

  const hasResults =
    matchedTasks.length > 0 ||
    matchedEvents.length > 0 ||
    matchedProjects.length > 0 ||
    matchedTags.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[12vh] backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Busca rápida"
        data-testid="command-search-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[560px] overflow-hidden rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--surface-page)] text-[var(--text-primary)]"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        <div className="flex h-12 items-center gap-3 border-b border-[var(--hairline)] px-4">
          <Search strokeWidth={1.5} className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          <input
            ref={inputRef}
            type="text"
            data-testid="input-command-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar tarefas, compromissos, projetos ou etiquetas..."
            className="h-full w-full bg-transparent text-[14px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar busca"
            className="chronos-focus flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)]"
          >
            <X strokeWidth={1.5} className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[360px] overflow-y-auto p-2">
          {!hasResults ? (
            <p className="px-3 py-8 text-center text-[13px] text-[var(--text-muted)]">
              Nenhum resultado para "{query}"
            </p>
          ) : (
            <div className="space-y-3">
              {matchedTasks.length > 0 && (
                <div>
                  <div className="px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Tarefas
                  </div>
                  <div className="space-y-0.5">
                    {matchedTasks.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          onSelectTask(t.id);
                          onClose();
                        }}
                        className="chronos-focus flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] hover:bg-[var(--surface-raised)]"
                      >
                        <CheckCircle2
                          strokeWidth={1.5}
                          className="h-4 w-4 shrink-0"
                          style={{
                            color:
                              t.status === 'done'
                                ? 'var(--sem-positive)'
                                : 'var(--text-muted)',
                          }}
                        />
                        <span
                          className={`truncate ${
                            t.status === 'done'
                              ? 'text-[var(--text-muted)] line-through'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {t.title}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchedEvents.length > 0 && (
                <div>
                  <div className="px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Compromissos
                  </div>
                  <div className="space-y-0.5">
                    {matchedEvents.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => {
                          onSelectEvent(ev.id);
                          onClose();
                        }}
                        className="chronos-focus flex w-full items-center justify-between gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] hover:bg-[var(--surface-raised)]"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <CalendarClock
                            strokeWidth={1.5}
                            className="h-4 w-4 shrink-0"
                            style={{ color: ev.color ?? '#e05a2b' }}
                          />
                          <span className="truncate text-[var(--text-primary)]">{ev.title}</span>
                        </span>
                        {ev.start_time && (
                          <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                            {new Date(ev.start_time).toLocaleDateString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                            })}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchedProjects.length > 0 && (
                <div>
                  <div className="px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Projetos
                  </div>
                  <div className="space-y-0.5">
                    {matchedProjects.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onSelectProject(p.id);
                          onClose();
                        }}
                        className="chronos-focus flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] hover:bg-[var(--surface-raised)]"
                      >
                        <Folder
                          strokeWidth={1.5}
                          className="h-4 w-4 shrink-0"
                          style={{ color: p.color ?? '#7a8a99' }}
                        />
                        <span className="truncate">{p.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchedTags.length > 0 && (
                <div>
                  <div className="px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Etiquetas
                  </div>
                  <div className="space-y-0.5">
                    {matchedTags.map((tag) => (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => {
                          onSelectTag(tag.id);
                          onClose();
                        }}
                        className="chronos-focus flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] hover:bg-[var(--surface-raised)]"
                      >
                        <TagIcon
                          strokeWidth={1.5}
                          className="h-4 w-4 shrink-0"
                          style={{ color: tag.color ?? '#64748b' }}
                        />
                        <span className="truncate">{tag.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
