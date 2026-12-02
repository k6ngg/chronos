import type { AuthUser, TaskPriority } from '@chronos/shared';
import { toCompilableQuery } from '@powersync/drizzle-driver';
import { useQuery, useStatus } from '@powersync/react';
import { desc, eq } from 'drizzle-orm';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  FolderPlus,
  Inbox,
  Layers,
  ListChecks,
  LogOut,
  MapPin,
  Moon,
  Pencil,
  Plus,
  Search,
  Star,
  Sun,
  Tag as TagIcon,
  Trash2,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { localDb } from '../db/powersync.js';
import { events, projects, subtasks, tags, taskTags, tasks, userPreferences } from '../db/schema.js';
import {
  isReminderActive,
  type ReminderItem,
  useReminderScheduler,
} from '../notifications/useReminderScheduler.js';
import { AgendaView } from './AgendaView.js';
import { ChronosMark } from './ChronosMark.js';
import { CommandSearchModal } from './CommandSearchModal.js';
import { DayChronographBar } from './DayChronographBar.js';
import { EventDetailDrawer } from './EventDetailDrawer.js';
import { RemindersView } from './RemindersView.js';
import { ReminderToastStack } from './ReminderToastStack.js';
import { SyncStatusBadge } from './SyncStatusBadge.js';
import { TaskDetailDrawer } from './TaskDetailDrawer.js';

interface FoundationWorkspaceProps {
  user: AuthUser;
  onLogout: () => Promise<void>;
}

type SmartView = 'all' | 'inbox' | 'today' | 'upcoming' | 'agenda' | 'reminders' | 'focus' | 'done';

const PRIORITY_META: Record<TaskPriority, { label: string; dotColor: string }> = {
  low: { label: 'Baixa', dotColor: 'var(--text-muted)' },
  medium: { label: 'Média', dotColor: 'var(--text-secondary)' },
  high: { label: 'Alta', dotColor: 'var(--sem-warning)' },
  urgent: { label: 'Urgente', dotColor: 'var(--accent)' },
};

const PROJECT_PALETTE = ['#64748b', '#7a8a99', '#8c7a6b', '#5f8575', '#a67c52', '#7c748a'];
const TAG_PALETTE = ['#64748b', '#5f8575', '#a67c52', '#7c748a', '#c84419', '#2563eb'];

function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysKey(baseKey: string, days: number): string {
  const d = new Date(`${baseKey}T12:00:00`);
  d.setDate(d.getDate() + days);
  return getLocalDateKey(d);
}

function getTaskDateKey(task: { due_date: string | null; scheduled_start: string | null }): string | null {
  if (task.due_date) return task.due_date.slice(0, 10);
  if (task.scheduled_start) {
    const d = new Date(task.scheduled_start);
    if (!Number.isNaN(d.getTime())) return getLocalDateKey(d);
  }
  return null;
}

function formatDateHeading(date: Date): { dayAndMonth: string; year: string } {
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
  const capitalized = formatted.charAt(0).toUpperCase() + formatted.slice(1);
  return {
    dayAndMonth: capitalized,
    year: String(date.getFullYear()),
  };
}

export function FoundationWorkspace({ user, onLogout }: FoundationWorkspaceProps) {
  const status = useStatus();
  const captureInputRef = useRef<HTMLInputElement>(null);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>('medium');
  const [activeView, setActiveView] = useState<SmartView>('all');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [agendaDateKey, setAgendaDateKey] = useState<string>(() => getLocalDateKey());
  const [eventDrawerState, setEventDrawerState] = useState<{
    open: boolean;
    eventId: string | null;
    dateKey: string;
    hour: number | null;
  }>({
    open: false,
    eventId: null,
    dateKey: getLocalDateKey(),
    hour: null,
  });

  const [newProjectName, setNewProjectName] = useState('');
  const [showNewProject, setShowNewProject] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingProjectName, setEditingProjectName] = useState('');
  const [editingProjectColor, setEditingProjectColor] = useState('#7a8a99');

  const [newTagName, setNewTagName] = useState('');
  const [showNewTag, setShowNewTag] = useState(false);
  const [lastWriteMs, setLastWriteMs] = useState<number | null>(null);

  const tasksQuery = useMemo(
    () => toCompilableQuery(localDb.select().from(tasks).orderBy(desc(tasks.created_at))),
    [],
  );
  const projectsQuery = useMemo(
    () => toCompilableQuery(localDb.select().from(projects).orderBy(projects.sort_order)),
    [],
  );
  const tagsQuery = useMemo(
    () => toCompilableQuery(localDb.select().from(tags).orderBy(tags.name)),
    [],
  );
  const subtasksQuery = useMemo(
    () => toCompilableQuery(localDb.select().from(subtasks)),
    [],
  );
  const taskTagsQuery = useMemo(
    () => toCompilableQuery(localDb.select().from(taskTags)),
    [],
  );
  const eventsQuery = useMemo(
    () => toCompilableQuery(localDb.select().from(events).orderBy(events.start_time)),
    [],
  );
  const prefsQuery = useMemo(
    () =>
      toCompilableQuery(
        localDb.select().from(userPreferences).where(eq(userPreferences.id, user.id)),
      ),
    [user.id],
  );

  const { data: taskList } = useQuery(tasksQuery);
  const { data: projectList } = useQuery(projectsQuery);
  const { data: tagList } = useQuery(tagsQuery);
  const { data: subtaskList } = useQuery(subtasksQuery);
  const { data: taskTagList } = useQuery(taskTagsQuery);
  const { data: eventList } = useQuery(eventsQuery);
  const { data: prefRows } = useQuery(prefsQuery);
  const { data: crudQueueRows } = useQuery<{ count: number }>(
    'SELECT COUNT(*) as count FROM ps_crud',
  );

  const reminderEngine = useReminderScheduler(taskList, eventList);

  const currentTheme = (prefRows[0]?.theme as 'light' | 'dark' | undefined) ?? 'dark';
  const workStartHour = prefRows[0]?.work_day_start_hour ?? 8;
  const workEndHour = prefRows[0]?.work_day_end_hour ?? 19;
  const pendingMutations = Number(crudQueueRows[0]?.count ?? 0);

  useEffect(() => {
    const root = document.documentElement;
    if (currentTheme === 'light') {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
  }, [currentTheme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearchModal((v) => !v);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isEditing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (!isEditing && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        captureInputRef.current?.focus();
      } else if (!isEditing && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        setEventDrawerState({
          open: true,
          eventId: null,
          dateKey: getLocalDateKey(),
          hour: null,
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const todayKey = useMemo(() => getLocalDateKey(), []);
  const nextWeekKey = useMemo(() => addDaysKey(todayKey, 7), [todayKey]);

  const todayEvents = useMemo(
    () =>
      eventList
        .filter((ev) => {
          if (!ev.start_time) return false;
          const d = new Date(ev.start_time);
          return !Number.isNaN(d.getTime()) && getLocalDateKey(d) === todayKey;
        })
        .sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? '')),
    [eventList, todayKey],
  );

  const upcomingEventsCount = useMemo(
    () =>
      eventList.filter((ev) => {
        if (!ev.start_time) return false;
        const d = new Date(ev.start_time);
        return !Number.isNaN(d.getTime()) && getLocalDateKey(d) >= todayKey;
      }).length,
    [eventList, todayKey],
  );

  const tagMap = useMemo(() => {
    const map = new Map<string, { id: string; name: string; color: string }>();
    for (const t of tagList) {
      if (t.name) {
        map.set(t.id, { id: t.id, name: t.name, color: t.color ?? '#64748b' });
      }
    }
    return map;
  }, [tagList]);

  const tagsByTask = useMemo(() => {
    const map = new Map<string, Array<{ id: string; name: string; color: string }>>();
    for (const link of taskTagList) {
      if (!link.task_id || !link.tag_id) continue;
      const tag = tagMap.get(link.tag_id);
      if (!tag) continue;
      const arr = map.get(link.task_id) ?? [];
      arr.push(tag);
      map.set(link.task_id, arr);
    }
    return map;
  }, [taskTagList, tagMap]);

  const subtaskCounts = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const s of subtaskList) {
      if (!s.task_id) continue;
      const entry = map.get(s.task_id) ?? { total: 0, done: 0 };
      entry.total += 1;
      if (s.is_completed) entry.done += 1;
      map.set(s.task_id, entry);
    }
    return map;
  }, [subtaskList]);

  const counts = useMemo(() => {
    let open = 0;
    let done = 0;
    let focus = 0;
    let inbox = 0;
    let today = 0;
    let upcoming = 0;
    const byProject = new Map<string, number>();
    const byTag = new Map<string, number>();

    for (const t of taskList) {
      const isDone = t.status === 'done';
      if (isDone) {
        done += 1;
      } else {
        open += 1;
      }
      if (t.is_daily_focus) {
        focus += 1;
      }
      if (!t.project_id && !isDone) {
        inbox += 1;
      }
      const dateKey = getTaskDateKey(t);
      if (!isDone && dateKey) {
        if (dateKey <= todayKey) {
          today += 1;
        }
        if (dateKey >= todayKey && dateKey <= nextWeekKey) {
          upcoming += 1;
        }
      }
      if (t.project_id) {
        byProject.set(t.project_id, (byProject.get(t.project_id) ?? 0) + 1);
      }
      const tTags = tagsByTask.get(t.id);
      if (tTags) {
        for (const tg of tTags) {
          byTag.set(tg.id, (byTag.get(tg.id) ?? 0) + 1);
        }
      }
    }

    return { total: taskList.length, open, done, focus, inbox, today, upcoming, byProject, byTag };
  }, [taskList, todayKey, nextWeekKey, tagsByTask]);

  const filteredTasks = useMemo(() => {
    if (selectedProjectId) {
      return taskList.filter((t) => t.project_id === selectedProjectId);
    }
    if (selectedTagId) {
      return taskList.filter((t) =>
        (tagsByTask.get(t.id) ?? []).some((tg) => tg.id === selectedTagId),
      );
    }
    if (activeView === 'inbox') {
      return taskList.filter((t) => !t.project_id && t.status !== 'done');
    }
    if (activeView === 'today') {
      return taskList.filter((t) => {
        if (t.status === 'done') return false;
        const dk = getTaskDateKey(t);
        return Boolean(dk && dk <= todayKey);
      });
    }
    if (activeView === 'upcoming') {
      return taskList.filter((t) => {
        if (t.status === 'done') return false;
        const dk = getTaskDateKey(t);
        return Boolean(dk && dk >= todayKey && dk <= nextWeekKey);
      });
    }
    if (activeView === 'focus') {
      return taskList.filter((t) => Boolean(t.is_daily_focus));
    }
    if (activeView === 'done') {
      return taskList.filter((t) => t.status === 'done');
    }
    return taskList;
  }, [taskList, selectedProjectId, selectedTagId, activeView, tagsByTask, todayKey, nextWeekKey]);

  const projectMap = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    for (const p of projectList) {
      if (p.name) {
        map.set(p.id, { name: p.name, color: p.color ?? '#7a8a99' });
      }
    }
    return map;
  }, [projectList]);

  const currentContextTitle = useMemo(() => {
    if (selectedProjectId) {
      return projectMap.get(selectedProjectId)?.name ?? 'Projeto';
    }
    if (selectedTagId) {
      return `#${tagMap.get(selectedTagId)?.name ?? 'Etiqueta'}`;
    }
    if (activeView === 'inbox') return 'Caixa de entrada';
    if (activeView === 'today') return 'Hoje';
    if (activeView === 'upcoming') return 'Próximos 7 dias';
    if (activeView === 'agenda') return 'Agenda';
    if (activeView === 'reminders') return 'Lembretes';
    if (activeView === 'focus') return 'Foco do dia';
    if (activeView === 'done') return 'Concluídas';
    return 'Todas';
  }, [selectedProjectId, selectedTagId, activeView, projectMap, tagMap]);

  const dateHeading = useMemo(() => formatDateHeading(new Date()), []);

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newTaskTitle.trim();
    if (!trimmed) return;

    const nowIso = new Date().toISOString();
    const t0 = performance.now();

    await localDb.insert(tasks).values({
      id: crypto.randomUUID(),
      user_id: user.id,
      project_id: selectedProjectId,
      title: trimmed,
      status: 'todo',
      priority: newTaskPriority,
      due_date: activeView === 'today' && !selectedProjectId && !selectedTagId ? todayKey : null,
      is_daily_focus: activeView === 'focus' && !selectedProjectId && !selectedTagId ? 1 : 0,
      created_at: nowIso,
      updated_at: nowIso,
    });

    setLastWriteMs(Number((performance.now() - t0).toFixed(1)));
    setNewTaskTitle('');
  };

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newProjectName.trim();
    if (!trimmed) return;

    const nowIso = new Date().toISOString();
    const id = crypto.randomUUID();
    const color = PROJECT_PALETTE[projectList.length % PROJECT_PALETTE.length] ?? '#7a8a99';

    await localDb.insert(projects).values({
      id,
      user_id: user.id,
      name: trimmed,
      color,
      sort_order: projectList.length,
      created_at: nowIso,
      updated_at: nowIso,
    });
    setNewProjectName('');
    setShowNewProject(false);
    setSelectedTagId(null);
    setSelectedProjectId(id);
  };

  const handleSaveProjectEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingProjectId) return;
    const trimmed = editingProjectName.trim();
    if (!trimmed) return;
    await localDb
      .update(projects)
      .set({
        name: trimmed,
        color: editingProjectColor,
        updated_at: new Date().toISOString(),
      })
      .where(eq(projects.id, editingProjectId));
    setEditingProjectId(null);
  };

  const handleDeleteProject = async (projectId: string) => {
    await localDb.delete(projects).where(eq(projects.id, projectId));
    if (selectedProjectId === projectId) {
      setSelectedProjectId(null);
    }
    if (editingProjectId === projectId) {
      setEditingProjectId(null);
    }
  };

  const handleMoveProject = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= projectList.length) return;
    const current = projectList[index];
    const target = projectList[targetIdx];
    if (!current || !target) return;
    const nowIso = new Date().toISOString();
    await localDb
      .update(projects)
      .set({ sort_order: targetIdx, updated_at: nowIso })
      .where(eq(projects.id, current.id));
    await localDb
      .update(projects)
      .set({ sort_order: index, updated_at: nowIso })
      .where(eq(projects.id, target.id));
  };

  const handleCreateTag = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newTagName.trim();
    if (!trimmed) return;
    const id = crypto.randomUUID();
    const color = TAG_PALETTE[tagList.length % TAG_PALETTE.length] ?? '#64748b';
    await localDb.insert(tags).values({
      id,
      user_id: user.id,
      name: trimmed,
      color,
      created_at: new Date().toISOString(),
    });
    setNewTagName('');
    setShowNewTag(false);
    setSelectedProjectId(null);
    setSelectedTagId(id);
  };

  const handleDeleteTag = async (tagId: string) => {
    await localDb.delete(tags).where(eq(tags.id, tagId));
    if (selectedTagId === tagId) {
      setSelectedTagId(null);
    }
  };

  const handleToggleTask = async (taskId: string, currentStatus: string | null) => {
    const nextStatus = currentStatus === 'done' ? 'todo' : 'done';
    const nowIso = new Date().toISOString();
    const t0 = performance.now();
    await localDb
      .update(tasks)
      .set({
        status: nextStatus,
        completed_at: nextStatus === 'done' ? nowIso : null,
        updated_at: nowIso,
      })
      .where(eq(tasks.id, taskId));
    setLastWriteMs(Number((performance.now() - t0).toFixed(1)));
  };

  const handleToggleFocus = async (taskId: string, currentFocus: number | null) => {
    const nowIso = new Date().toISOString();
    const t0 = performance.now();
    await localDb
      .update(tasks)
      .set({
        is_daily_focus: currentFocus ? 0 : 1,
        updated_at: nowIso,
      })
      .where(eq(tasks.id, taskId));
    setLastWriteMs(Number((performance.now() - t0).toFixed(1)));
  };

  const handleDeleteTask = async (taskId: string) => {
    const t0 = performance.now();
    await localDb.delete(tasks).where(eq(tasks.id, taskId));
    setLastWriteMs(Number((performance.now() - t0).toFixed(1)));
  };

  const handleToggleTheme = async () => {
    const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
    const nowIso = new Date().toISOString();
    if (prefRows.length > 0) {
      await localDb
        .update(userPreferences)
        .set({ theme: nextTheme, updated_at: nowIso })
        .where(eq(userPreferences.id, user.id));
    } else {
      await localDb.insert(userPreferences).values({
        id: user.id,
        user_id: user.id,
        theme: nextTheme,
        work_day_start_hour: 8,
        work_day_end_hour: 19,
        default_task_duration: 30,
        weekly_goals: '[]',
        updated_at: nowIso,
      });
    }
  };

  const navItems: Array<{
    id: SmartView;
    label: string;
    count: number;
    icon: typeof Inbox;
    alert?: boolean;
  }> = [
    { id: 'all', label: 'Todas', count: counts.total, icon: Layers },
    { id: 'inbox', label: 'Caixa de entrada', count: counts.inbox, icon: Inbox },
    {
      id: 'today',
      label: 'Hoje',
      count: counts.today + todayEvents.length,
      icon: CalendarDays,
    },
    { id: 'upcoming', label: 'Próximos 7 dias', count: counts.upcoming, icon: CalendarRange },
    { id: 'agenda', label: 'Agenda', count: upcomingEventsCount, icon: CalendarClock },
    {
      id: 'reminders',
      label: 'Lembretes',
      count: reminderEngine.activeReminders.length,
      icon: Bell,
      alert: reminderEngine.dueReminders.length > 0,
    },
    { id: 'focus', label: 'Foco do dia', count: counts.focus, icon: Star },
    { id: 'done', label: 'Concluídas', count: counts.done, icon: CheckCircle2 },
  ];

  const handleOpenReminderItem = (item: ReminderItem) => {
    if (item.kind === 'task') {
      setSelectedTaskId(item.id);
    } else {
      setEventDrawerState({
        open: true,
        eventId: item.id,
        dateKey: todayKey,
        hour: null,
      });
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--surface-page)] text-[var(--text-primary)] lg:flex-row">
      {/* Left Sidebar (256px desktop, deepest neutral surface) */}
      <aside className="flex w-full shrink-0 flex-col border-b border-[var(--hairline)] bg-[var(--surface-deep)] lg:w-64 lg:border-b-0 lg:border-r">
        {/* Brand bar (56px) */}
        <div className="flex h-14 items-center justify-between border-b border-[var(--hairline)] px-4">
          <div className="flex items-center gap-2">
            <ChronosMark className="h-5 w-5 text-[var(--text-primary)]" />
            <span className="text-[16px] font-medium leading-none">Chronos</span>
          </div>

          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={currentTheme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
            title={currentTheme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
            className="chronos-focus flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] active:scale-[0.98]"
          >
            {currentTheme === 'dark' ? (
              <Sun strokeWidth={1.5} className="h-4 w-4" />
            ) : (
              <Moon strokeWidth={1.5} className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Navigation groups */}
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <div className="mb-2 px-2 text-[12px] leading-4 text-[var(--text-muted)]">
            Visualizações
          </div>

          <nav aria-label="Visualizações" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                selectedProjectId === null && selectedTagId === null && activeView === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedProjectId(null);
                    setSelectedTagId(null);
                    setActiveView(item.id);
                  }}
                  style={{
                    boxShadow: isActive ? 'var(--bevel-top)' : undefined,
                  }}
                  className={`chronos-focus relative flex h-9 w-full items-center justify-between rounded-[8px] px-3 text-left text-[14px] leading-5 transition-colors duration-150 ${
                    isActive
                      ? 'bg-[var(--surface-raised)] font-medium text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-2 left-0 top-2 w-[2px] rounded-r-full"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center text-[var(--text-muted)]">
                      <Icon strokeWidth={1.5} className="h-4 w-4" />
                    </span>
                    <span className="truncate">{item.label}</span>
                    {item.alert && (
                      <span
                        aria-label="Lembretes aguardando ação"
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: 'var(--accent)' }}
                      />
                    )}
                  </span>
                  <span className="font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                    {item.count}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Projects group: 24px above, 8px below */}
          <div className="mb-2 mt-6 flex items-center justify-between px-2">
            <span className="text-[12px] leading-4 text-[var(--text-muted)]">Projetos</span>
            <button
              type="button"
              data-testid="btn-new-project"
              onClick={() => setShowNewProject((v) => !v)}
              aria-label="Novo projeto"
              title="Novo projeto"
              className="chronos-focus flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] active:scale-[0.98]"
            >
              <FolderPlus strokeWidth={1.5} className="h-4 w-4" />
            </button>
          </div>

          {showNewProject && (
            <form onSubmit={handleCreateProject} className="mb-2 px-1">
              <input
                type="text"
                data-testid="input-project-name"
                autoFocus
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="Nome do projeto"
                className="chronos-input h-9 w-full rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-150"
              />
            </form>
          )}

          <nav aria-label="Projetos" className="space-y-1">
            {projectList.length === 0 && !showNewProject ? (
              <p className="px-3 py-2 text-[12px] leading-4 text-[var(--text-muted)]">
                Nenhum projeto criado
              </p>
            ) : (
              projectList.map((project, idx) => {
                const isActive = selectedProjectId === project.id;
                const isEditing = editingProjectId === project.id;
                const projectCount = counts.byProject.get(project.id) ?? 0;

                if (isEditing) {
                  return (
                    <form
                      key={project.id}
                      onSubmit={handleSaveProjectEdit}
                      className="space-y-2 rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] p-2"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={editingProjectName}
                        onChange={(e) => setEditingProjectName(e.target.value)}
                        className="chronos-input h-8 w-full rounded-[6px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2 text-[13px] text-[var(--text-primary)]"
                      />
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          {PROJECT_PALETTE.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setEditingProjectColor(c)}
                              aria-label={`Cor ${c}`}
                              className={`h-4 w-4 rounded-full border ${
                                editingProjectColor === c
                                  ? 'border-[var(--text-primary)] scale-110'
                                  : 'border-transparent'
                              }`}
                              style={{ backgroundColor: c }}
                            />
                          ))}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="submit"
                            aria-label="Salvar projeto"
                            className="chronos-focus flex h-6 w-6 items-center justify-center rounded-[6px] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                          >
                            <Check strokeWidth={1.5} className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProjectId(null)}
                            aria-label="Cancelar edição"
                            className="chronos-focus flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--surface-raised)]"
                          >
                            <X strokeWidth={1.5} className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={project.id}
                    className={`group relative flex h-9 w-full items-center justify-between rounded-[8px] px-3 text-[14px] leading-5 transition-colors duration-150 ${
                      isActive
                        ? 'bg-[var(--surface-raised)] font-medium text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                    }`}
                    style={{
                      boxShadow: isActive ? 'var(--bevel-top)' : undefined,
                    }}
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-2 left-0 top-2 w-[2px] rounded-r-full"
                        style={{ backgroundColor: 'var(--accent)' }}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTagId(null);
                        setSelectedProjectId(project.id);
                      }}
                      className="chronos-focus flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: project.color ?? '#7a8a99' }}
                        />
                      </span>
                      <span className="truncate">{project.name}</span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <div className="hidden items-center gap-0.5 group-hover:flex">
                        {idx > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleMoveProject(idx, -1)}
                            aria-label="Mover projeto para cima"
                            className="flex h-6 w-6 items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)]"
                          >
                            <ArrowUp strokeWidth={1.5} className="h-3 w-3" />
                          </button>
                        )}
                        {idx < projectList.length - 1 && (
                          <button
                            type="button"
                            onClick={() => void handleMoveProject(idx, 1)}
                            aria-label="Mover projeto para baixo"
                            className="flex h-6 w-6 items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)]"
                          >
                            <ArrowDown strokeWidth={1.5} className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProjectId(project.id);
                            setEditingProjectName(project.name ?? '');
                            setEditingProjectColor(project.color ?? '#7a8a99');
                          }}
                          aria-label="Editar projeto"
                          className="flex h-6 w-6 items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)]"
                        >
                          <Pencil strokeWidth={1.5} className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteProject(project.id)}
                          aria-label="Excluir projeto"
                          className="flex h-6 w-6 items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--surface-card)] hover:text-[var(--sem-negative)]"
                        >
                          <Trash2 strokeWidth={1.5} className="h-3 w-3" />
                        </button>
                      </div>
                      <span className="font-mono text-[12px] tabular-nums text-[var(--text-muted)] group-hover:hidden">
                        {projectCount}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </nav>

          {/* Tags group */}
          <div className="mb-2 mt-6 flex items-center justify-between px-2">
            <span className="text-[12px] leading-4 text-[var(--text-muted)]">Etiquetas</span>
            <button
              type="button"
              data-testid="btn-new-tag"
              onClick={() => setShowNewTag((v) => !v)}
              aria-label="Nova etiqueta"
              title="Nova etiqueta"
              className="chronos-focus flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-raised)] hover:text-[var(--text-primary)] active:scale-[0.98]"
            >
              <TagIcon strokeWidth={1.5} className="h-3.5 w-3.5" />
            </button>
          </div>

          {showNewTag && (
            <form onSubmit={handleCreateTag} className="mb-2 px-1">
              <input
                type="text"
                data-testid="input-tag-name"
                autoFocus
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                placeholder="Nome da etiqueta"
                className="chronos-input h-9 w-full rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-150"
              />
            </form>
          )}

          <nav aria-label="Etiquetas" className="space-y-1">
            {tagList.length === 0 && !showNewTag ? (
              <p className="px-3 py-1.5 text-[12px] leading-4 text-[var(--text-muted)]">
                Nenhuma etiqueta
              </p>
            ) : (
              tagList.map((tag) => {
                const isActive = selectedTagId === tag.id;
                const tagCount = counts.byTag.get(tag.id) ?? 0;

                return (
                  <div
                    key={tag.id}
                    className={`group relative flex h-8 w-full items-center justify-between rounded-[8px] px-3 text-[13px] transition-colors duration-150 ${
                      isActive
                        ? 'bg-[var(--surface-raised)] font-medium text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProjectId(null);
                        setSelectedTagId(tag.id);
                      }}
                      className="chronos-focus flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: tag.color ?? '#64748b' }}
                      />
                      <span className="truncate">{tag.name}</span>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleDeleteTag(tag.id)}
                        aria-label="Excluir etiqueta"
                        className="hidden h-6 w-6 items-center justify-center rounded-[4px] text-[var(--text-muted)] group-hover:flex hover:text-[var(--sem-negative)]"
                      >
                        <Trash2 strokeWidth={1.5} className="h-3 w-3" />
                      </button>
                      <span className="font-mono text-[12px] tabular-nums text-[var(--text-muted)] group-hover:hidden">
                        {tagCount}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </nav>
        </div>

        {/* Quiet local storage readout + account footer */}
        <div className="border-t border-[var(--hairline)] p-4">
          <dl className="mb-4 space-y-2 text-[12px] leading-4">
            <div className="flex items-center justify-between text-[var(--text-muted)]">
              <dt>Armazenamento</dt>
              <dd className="font-mono text-[var(--text-secondary)]">OPFS local</dd>
            </div>
            <div className="flex items-center justify-between text-[var(--text-muted)]">
              <dt>Fila de envio</dt>
              <dd className="font-mono tabular-nums text-[var(--text-secondary)]">
                {pendingMutations}
              </dd>
            </div>
            <div className="flex items-center justify-between text-[var(--text-muted)]">
              <dt>Última escrita</dt>
              <dd className="font-mono tabular-nums text-[var(--text-secondary)]">
                {lastWriteMs !== null ? `${lastWriteMs} ms` : '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between text-[var(--text-muted)]">
              <dt>Checkpoint</dt>
              <dd className="font-mono tabular-nums text-[var(--text-secondary)]">
                {status.lastSyncedAt
                  ? status.lastSyncedAt.toLocaleTimeString('pt-BR')
                  : 'aguardando'}
              </dd>
            </div>
          </dl>

          <div className="flex items-center justify-between gap-2 border-t border-[var(--hairline)] pt-4">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium leading-4 text-[var(--text-primary)]">
                {user.name}
              </p>
              <p className="mt-1 truncate text-[12px] leading-4 text-[var(--text-muted)]">
                {user.email}
              </p>
            </div>

            <button
              type="button"
              data-testid="btn-logout"
              onClick={() => void onLogout()}
              aria-label="Sair e limpar banco local"
              title="Sair e limpar banco local"
              className="chronos-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--surface-raised)] hover:text-[var(--sem-negative)] active:scale-[0.98]"
            >
              <LogOut strokeWidth={1.5} className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Fluid Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Quiet 56px Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--hairline)] px-6 lg:px-8">
          <span className="text-[14px] font-medium leading-5 text-[var(--text-primary)]">
            {currentContextTitle}
          </span>

          <div className="flex items-center gap-3">
            <button
              type="button"
              data-testid="btn-open-search"
              onClick={() => setShowSearchModal(true)}
              className="chronos-focus inline-flex h-8 items-center gap-2 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-card)] px-2.5 text-[12px] text-[var(--text-muted)] transition-colors duration-150 hover:border-[var(--hairline-strong)] hover:text-[var(--text-primary)]"
            >
              <Search strokeWidth={1.5} className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Buscar</span>
              <kbd className="chronos-keycap hidden sm:inline-flex">⌘K</kbd>
            </button>
            <SyncStatusBadge />
          </div>
        </header>

        {/* Scrollable Content Canvas */}
        <main className="chronos-enter mx-auto w-full max-w-[1040px] flex-1 space-y-8 px-6 py-8 lg:px-8">
          {/* Context Title + Tabular Summary Figures */}
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="text-[28px] font-normal leading-[1.15] tracking-[-0.015em] text-[var(--text-primary)]">
                {dateHeading.dayAndMonth}
              </h1>
              <span className="font-mono text-[20px] font-normal leading-none tabular-nums text-[var(--text-muted)]">
                {dateHeading.year}
              </span>
            </div>

            <div className="flex items-center gap-6 text-[12px] leading-4 text-[var(--text-muted)]">
              <div className="flex items-baseline gap-2">
                <span>Abertas</span>
                <span className="font-mono text-[14px] font-medium tabular-nums text-[var(--text-primary)]">
                  {counts.open}
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span>Foco</span>
                <span className="font-mono text-[14px] font-medium tabular-nums text-[var(--text-primary)]">
                  {counts.focus}
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span>Concluídas</span>
                <span className="font-mono text-[14px] font-medium tabular-nums text-[var(--text-primary)]">
                  {counts.done}
                </span>
              </div>
            </div>
          </div>

          {/* Moment: Calibrated Day Chronograph */}
          <DayChronographBar startHour={workStartHour} endHour={workEndHour} />

          {selectedProjectId === null && selectedTagId === null && activeView === 'agenda' ? (
            <AgendaView
              selectedDateKey={agendaDateKey}
              todayKey={todayKey}
              onSelectDateKey={setAgendaDateKey}
              events={eventList}
              tasks={taskList}
              workStartHour={workStartHour}
              workEndHour={workEndHour}
              onCreateEvent={(dk, hour) =>
                setEventDrawerState({
                  open: true,
                  eventId: null,
                  dateKey: dk,
                  hour: hour ?? null,
                })
              }
              onSelectEvent={(evId) =>
                setEventDrawerState({
                  open: true,
                  eventId: evId,
                  dateKey: agendaDateKey,
                  hour: null,
                })
              }
              onSelectTask={(tId) => setSelectedTaskId(tId)}
              onToggleTask={handleToggleTask}
            />
          ) : selectedProjectId === null && selectedTagId === null && activeView === 'reminders' ? (
            <RemindersView
              userId={user.id}
              dueReminders={reminderEngine.dueReminders}
              upcomingReminders={reminderEngine.upcomingReminders}
              permission={reminderEngine.permission}
              onRequestPermission={reminderEngine.requestPermission}
              onSnooze={reminderEngine.snoozeReminder}
              onDismiss={reminderEngine.dismissReminder}
              onCompleteTask={reminderEngine.completeTaskFromReminder}
              onOpenItem={handleOpenReminderItem}
            />
          ) : (
            <>
              {/* Today's Appointments summary inside Today view */}
              {selectedProjectId === null && selectedTagId === null && activeView === 'today' && (
                <section
                  aria-label="Compromissos de hoje"
                  className="rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)] p-4"
                  style={{ boxShadow: 'var(--shadow-card)' }}
                >
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]">
                      <CalendarClock strokeWidth={1.5} className="h-4 w-4 text-[var(--text-muted)]" />
                      <span>Compromissos de hoje</span>
                      <span className="font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                        {todayEvents.length}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="btn-today-new-event"
                      onClick={() =>
                        setEventDrawerState({
                          open: true,
                          eventId: null,
                          dateKey: todayKey,
                          hour: null,
                        })
                      }
                      className="chronos-focus inline-flex h-7 items-center gap-1 rounded-[6px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:border-[var(--hairline-strong)] hover:text-[var(--text-primary)]"
                    >
                      <Plus strokeWidth={1.5} className="h-3.5 w-3.5" />
                      <span>Compromisso</span>
                    </button>
                  </div>

                  {todayEvents.length === 0 ? (
                    <p className="text-[12px] text-[var(--text-muted)]">
                      Nenhum compromisso agendado para hoje. Pressione{' '}
                      <kbd className="chronos-keycap">C</kbd> para criar.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {todayEvents.map((ev) => {
                        const timeText = ev.is_all_day
                          ? 'Dia inteiro'
                          : ev.start_time
                            ? new Date(ev.start_time).toLocaleTimeString('pt-BR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '';

                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() =>
                              setEventDrawerState({
                                open: true,
                                eventId: ev.id,
                                dateKey: todayKey,
                                hour: null,
                              })
                            }
                            className="chronos-focus relative flex w-full items-center justify-between gap-3 overflow-hidden rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-3 py-2 text-left hover:bg-[var(--surface-hover)]"
                          >
                            <span
                              aria-hidden="true"
                              className="absolute bottom-0 left-0 top-0 w-[3px]"
                              style={{ backgroundColor: ev.color ?? '#e05a2b' }}
                            />
                            <div className="flex min-w-0 items-center gap-2.5 pl-1">
                              <span className="w-16 shrink-0 font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                                {timeText}
                              </span>
                              <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                                {ev.title}
                              </span>
                            </div>
                            {ev.location && (
                              <span className="hidden shrink-0 items-center gap-1 text-[12px] text-[var(--text-muted)] sm:inline-flex">
                                <MapPin strokeWidth={1.5} className="h-3 w-3" />
                                <span className="max-w-[160px] truncate">{ev.location}</span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* Quick Task Capture Bar: outer 12px, padding 8px, inner controls 8px */}
              <form
                onSubmit={handleCreateTask}
                className="flex flex-col gap-2 rounded-[12px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] p-2 sm:flex-row sm:items-center"
                style={{ boxShadow: 'var(--shadow-card)' }}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3 px-2">
                  <Plus strokeWidth={1.5} className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                  <input
                    ref={captureInputRef}
                    data-testid="input-new-task"
                    type="text"
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Nova tarefa"
                    className="h-9 w-full bg-transparent text-[14px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
                  />
                  {newTaskTitle.length === 0 && (
                    <kbd aria-hidden="true" className="chronos-keycap hidden sm:inline-flex">
                      N
                    </kbd>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <div className="relative">
                    <select
                      aria-label="Prioridade"
                      data-testid="select-task-priority"
                      value={newTaskPriority}
                      onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority)}
                      className="chronos-input h-9 appearance-none rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-deep)] pl-3 pr-8 text-[13px] text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--hairline-strong)]"
                    >
                      <option value="low">Baixa</option>
                      <option value="medium">Média</option>
                      <option value="high">Alta</option>
                      <option value="urgent">Urgente</option>
                    </select>
                    <ChevronDown
                      strokeWidth={1.5}
                      aria-hidden="true"
                      className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                    />
                  </div>

                  <button
                    type="submit"
                    data-testid="btn-add-task"
                    className="chronos-focus h-9 rounded-[8px] bg-[var(--btn-primary-bg)] px-4 text-[13px] font-medium text-[var(--btn-primary-fg)] transition-[background-color,transform] duration-150 hover:bg-[var(--btn-primary-bg-hover)] active:scale-[0.98]"
                  >
                    Adicionar
                  </button>
                </div>
              </form>

              {/* Task List */}
              <section
                aria-label="Lista de tarefas"
                className="overflow-hidden rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)]"
                style={{ boxShadow: 'var(--shadow-card)' }}
              >
                {filteredTasks.length === 0 ? (
                  <div
                    data-testid="empty-tasks-state"
                    className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center"
                  >
                    <p className="text-[14px] font-medium text-[var(--text-secondary)]">
                      Nenhuma tarefa aqui
                    </p>
                    <p className="flex items-center gap-2 text-[13px] text-[var(--text-muted)]">
                      <span>Pressione</span>
                      <kbd className="chronos-keycap">N</kbd>
                      <span>para capturar</span>
                    </p>
                  </div>
                ) : (
                  <ul data-testid="task-list" className="divide-y divide-[var(--hairline)]">
                    {filteredTasks.map((task) => {
                      const isDone = task.status === 'done';
                      const priorityKey = (task.priority as TaskPriority | null) ?? 'medium';
                      const priorityMeta = PRIORITY_META[priorityKey] ?? PRIORITY_META.medium;
                      const proj = task.project_id ? projectMap.get(task.project_id) : null;
                      const isFocus = Boolean(task.is_daily_focus);
                      const subCount = subtaskCounts.get(task.id);
                      const taskTagsForRow = tagsByTask.get(task.id) ?? [];
                      const taskDateKey = getTaskDateKey(task);
                      const isOverdue = Boolean(!isDone && taskDateKey && taskDateKey < todayKey);
                      const hasActiveReminder =
                        !isDone && isReminderActive(task.remind_at, task.reminded_at);

                      return (
                        <li
                          key={task.id}
                          data-testid="task-item"
                          data-task-id={task.id}
                          data-task-status={task.status ?? 'todo'}
                          className="group relative flex min-h-12 items-center justify-between gap-4 px-4 py-3 transition-colors duration-150 hover:bg-[var(--surface-hover)]"
                        >
                          {isFocus && !isDone && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-2 left-0 top-2 w-[2px] rounded-r-full"
                              style={{ backgroundColor: 'var(--accent)' }}
                            />
                          )}

                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <button
                              type="button"
                              data-testid="btn-toggle-task"
                              onClick={() => void handleToggleTask(task.id, task.status)}
                              aria-label={isDone ? 'Marcar como pendente' : 'Concluir tarefa'}
                              className={`chronos-focus flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors duration-150 ${
                                isDone
                                  ? 'border-transparent bg-[var(--sem-positive)] text-[#0f0f10]'
                                  : 'border-[var(--hairline-strong)] bg-transparent hover:border-[var(--text-secondary)]'
                              }`}
                            >
                              {isDone && (
                                <svg
                                  viewBox="0 0 12 12"
                                  fill="none"
                                  aria-hidden="true"
                                  className="h-3 w-3"
                                >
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
                              onClick={() => setSelectedTaskId(task.id)}
                              className="chronos-focus flex min-w-0 flex-1 items-center gap-2 text-left"
                            >
                              <span
                                className={`truncate text-[14px] leading-5 ${
                                  isDone
                                    ? 'text-[var(--text-muted)] line-through'
                                    : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {task.title}
                              </span>
                            </button>

                            {proj && (
                              <span className="inline-flex shrink-0 items-center gap-2 rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2 py-0.5 text-[12px] leading-4 text-[var(--text-secondary)]">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: proj.color }}
                                />
                                <span>{proj.name}</span>
                              </span>
                            )}

                            {taskTagsForRow.map((tg) => (
                              <span
                                key={tg.id}
                                className="hidden shrink-0 items-center gap-1.5 rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-1.5 py-0.5 text-[11px] leading-4 text-[var(--text-muted)] sm:inline-flex"
                              >
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: tg.color }}
                                />
                                <span>{tg.name}</span>
                              </span>
                            ))}

                            {subCount && subCount.total > 0 && (
                              <span className="hidden shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums text-[var(--text-muted)] sm:inline-flex">
                                <ListChecks strokeWidth={1.5} className="h-3.5 w-3.5" />
                                <span>
                                  {subCount.done}/{subCount.total}
                                </span>
                              </span>
                            )}

                            {hasActiveReminder && (
                              <span
                                title="Lembrete ativo"
                                className="hidden shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums text-[var(--accent)] sm:inline-flex"
                              >
                                <Bell strokeWidth={1.5} className="h-3 w-3" />
                              </span>
                            )}

                            {(taskDateKey || task.duration_minutes) && (
                              <span
                                className="hidden shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums sm:inline-flex"
                                style={{
                                  color: isOverdue ? 'var(--sem-negative)' : 'var(--text-muted)',
                                }}
                              >
                                {taskDateKey && <span>{taskDateKey.slice(5)}</span>}
                                {task.duration_minutes && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <Clock strokeWidth={1.5} className="h-3 w-3" />
                                    {task.duration_minutes}m
                                  </span>
                                )}
                              </span>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <span className="hidden w-20 items-center justify-end gap-2 text-[12px] leading-4 text-[var(--text-muted)] sm:inline-flex">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: priorityMeta.dotColor }}
                              />
                              <span>{priorityMeta.label}</span>
                            </span>

                            <button
                              type="button"
                              onClick={() => void handleToggleFocus(task.id, task.is_daily_focus)}
                              aria-label={isFocus ? 'Remover do foco do dia' : 'Marcar como foco do dia'}
                              title={isFocus ? 'Remover do foco do dia' : 'Foco do dia'}
                              style={{ color: isFocus ? 'var(--accent)' : undefined }}
                              className={`chronos-focus flex h-8 w-8 items-center justify-center rounded-[8px] transition-[color,opacity,background-color] duration-150 hover:bg-[var(--surface-raised)] active:scale-[0.98] ${
                                isFocus
                                  ? 'opacity-100'
                                  : 'text-[var(--text-muted)] opacity-40 group-focus-within:opacity-100 group-hover:opacity-100 hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <Star
                                strokeWidth={1.5}
                                className="h-4 w-4"
                                fill={isFocus ? 'currentColor' : 'none'}
                              />
                            </button>

                            <button
                              type="button"
                              data-testid="btn-delete-task"
                              onClick={() => void handleDeleteTask(task.id)}
                              aria-label="Excluir tarefa"
                              title="Excluir tarefa"
                              className="chronos-focus flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--text-muted)] opacity-40 transition-[color,opacity,background-color] duration-150 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-[var(--surface-raised)] hover:text-[var(--sem-negative)] active:scale-[0.98]"
                            >
                              <Trash2 strokeWidth={1.5} className="h-4 w-4" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </>
          )}
        </main>
      </div>

      {selectedTaskId &&
        (() => {
          const activeTask = taskList.find((t) => t.id === selectedTaskId);
          if (!activeTask) return null;
          return (
            <TaskDetailDrawer
              task={activeTask}
              userId={user.id}
              projects={projectList}
              allTags={tagList}
              onClose={() => setSelectedTaskId(null)}
              onDeleteTask={handleDeleteTask}
            />
          );
        })()}

      {eventDrawerState.open && (
        <EventDetailDrawer
          event={
            eventDrawerState.eventId
              ? (eventList.find((ev) => ev.id === eventDrawerState.eventId) ?? null)
              : null
          }
          userId={user.id}
          initialDateKey={eventDrawerState.dateKey}
          initialHour={eventDrawerState.hour}
          onClose={() =>
            setEventDrawerState((prev) => ({
              ...prev,
              open: false,
              eventId: null,
              hour: null,
            }))
          }
        />
      )}

      <ReminderToastStack
        dueReminders={reminderEngine.dueReminders}
        onSnooze={reminderEngine.snoozeReminder}
        onDismiss={reminderEngine.dismissReminder}
        onCompleteTask={reminderEngine.completeTaskFromReminder}
        onOpenItem={handleOpenReminderItem}
      />

      {showSearchModal && (
        <CommandSearchModal
          tasks={taskList}
          events={eventList}
          projects={projectList}
          tags={tagList}
          onSelectTask={(taskId) => setSelectedTaskId(taskId)}
          onSelectEvent={(eventId) =>
            setEventDrawerState({
              open: true,
              eventId,
              dateKey: todayKey,
              hour: null,
            })
          }
          onSelectProject={(projectId) => {
            setSelectedTagId(null);
            setSelectedProjectId(projectId);
          }}
          onSelectTag={(tagId) => {
            setSelectedProjectId(null);
            setSelectedTagId(tagId);
          }}
          onClose={() => setShowSearchModal(false)}
        />
      )}
    </div>
  );
}
