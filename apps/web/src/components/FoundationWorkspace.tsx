import type { AuthUser, TaskPriority } from '@chronos/shared';
import { toCompilableQuery } from '@powersync/drizzle-driver';
import { useQuery, useStatus } from '@powersync/react';
import { desc, eq } from 'drizzle-orm';
import {
  CheckCircle2,
  ChevronDown,
  FolderPlus,
  Inbox,
  LogOut,
  Moon,
  Plus,
  Star,
  Sun,
  Trash2,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { localDb } from '../db/powersync.js';
import { projects, tasks, userPreferences } from '../db/schema.js';
import { ChronosMark } from './ChronosMark.js';
import { DayChronographBar } from './DayChronographBar.js';
import { SyncStatusBadge } from './SyncStatusBadge.js';

interface FoundationWorkspaceProps {
  user: AuthUser;
  onLogout: () => Promise<void>;
}

type SmartView = 'all' | 'focus' | 'done';

const PRIORITY_META: Record<TaskPriority, { label: string; dotColor: string }> = {
  low: { label: 'Baixa', dotColor: 'var(--text-muted)' },
  medium: { label: 'Média', dotColor: 'var(--text-secondary)' },
  high: { label: 'Alta', dotColor: 'var(--sem-warning)' },
  urgent: { label: 'Urgente', dotColor: 'var(--accent)' },
};

const PROJECT_PALETTE = ['#64748b', '#7a8a99', '#8c7a6b', '#5f8575', '#a67c52', '#7c748a'];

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
  const [newProjectName, setNewProjectName] = useState('');
  const [showNewProject, setShowNewProject] = useState(false);
  const [lastWriteMs, setLastWriteMs] = useState<number | null>(null);

  const tasksQuery = useMemo(
    () => toCompilableQuery(localDb.select().from(tasks).orderBy(desc(tasks.created_at))),
    [],
  );
  const projectsQuery = useMemo(
    () => toCompilableQuery(localDb.select().from(projects).orderBy(projects.sort_order)),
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
  const { data: prefRows } = useQuery(prefsQuery);
  const { data: crudQueueRows } = useQuery<{ count: number }>(
    'SELECT COUNT(*) as count FROM ps_crud',
  );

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
      const target = e.target as HTMLElement | null;
      const isEditing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (!isEditing && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        captureInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const counts = useMemo(() => {
    let open = 0;
    let done = 0;
    let focus = 0;
    const byProject = new Map<string, number>();

    for (const t of taskList) {
      if (t.status === 'done') {
        done += 1;
      } else {
        open += 1;
      }
      if (t.is_daily_focus) {
        focus += 1;
      }
      if (t.project_id) {
        byProject.set(t.project_id, (byProject.get(t.project_id) ?? 0) + 1);
      }
    }

    return { total: taskList.length, open, done, focus, byProject };
  }, [taskList]);

  const filteredTasks = useMemo(() => {
    if (selectedProjectId) {
      return taskList.filter((t) => t.project_id === selectedProjectId);
    }
    if (activeView === 'focus') {
      return taskList.filter((t) => Boolean(t.is_daily_focus));
    }
    if (activeView === 'done') {
      return taskList.filter((t) => t.status === 'done');
    }
    return taskList;
  }, [taskList, selectedProjectId, activeView]);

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
    if (activeView === 'focus') return 'Foco do dia';
    if (activeView === 'done') return 'Concluídas';
    return 'Todas';
  }, [selectedProjectId, activeView, projectMap]);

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
      is_daily_focus: activeView === 'focus' && !selectedProjectId ? 1 : 0,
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
    setSelectedProjectId(id);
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
  }> = [
    { id: 'all', label: 'Todas', count: counts.total, icon: Inbox },
    { id: 'focus', label: 'Foco do dia', count: counts.focus, icon: Star },
    { id: 'done', label: 'Concluídas', count: counts.done, icon: CheckCircle2 },
  ];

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
              const isActive = selectedProjectId === null && activeView === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedProjectId(null);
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
              projectList.map((project) => {
                const isActive = selectedProjectId === project.id;
                const projectCount = counts.byProject.get(project.id) ?? 0;

                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => setSelectedProjectId(project.id)}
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
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: project.color ?? '#7a8a99' }}
                        />
                      </span>
                      <span className="truncate">{project.name}</span>
                    </span>
                    <span className="font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                      {projectCount}
                    </span>
                  </button>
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

          <SyncStatusBadge />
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

                        <span
                          className={`truncate text-[14px] leading-5 ${
                            isDone
                              ? 'text-[var(--text-muted)] line-through'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {task.title}
                        </span>

                        {proj && (
                          <span className="inline-flex shrink-0 items-center gap-2 rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-deep)] px-2 py-0.5 text-[12px] leading-4 text-[var(--text-secondary)]">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: proj.color }}
                            />
                            <span>{proj.name}</span>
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
        </main>
      </div>
    </div>
  );
}
