import { Loader2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { apiLogin, apiRegister, type StoredAuthSession } from '../auth/session.js';
import { ChronosMark } from './ChronosMark.js';

interface AuthScreenProps {
  onAuthenticated: (session: StoredAuthSession) => void;
}

const PREVIEW_HOURS = ['08', '10', '12', '14', '16', '18'];

const PREVIEW_BLOCKS = [
  {
    time: '09:00',
    duration: '90m',
    title: 'Revisar schema de replicação lógica',
    project: 'Infraestrutura',
    dot: '#7a8a99',
    done: true,
  },
  {
    time: '14:00',
    duration: '60m',
    title: 'Calibrar blocos da grade semanal',
    project: 'Interface',
    dot: '#e05a2b',
    active: true,
    done: false,
  },
  {
    time: '16:30',
    duration: '45m',
    title: 'Validar sincronização offline entre notebooks',
    project: 'Produto',
    dot: '#85858b',
    done: false,
  },
];

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session =
        mode === 'register'
          ? await apiRegister({ name, email, password })
          : await apiLogin({ email, password });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao autenticar');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-[var(--surface-page)] text-[var(--text-primary)] lg:grid-cols-12">
      {/* Left column: calm auth surface */}
      <main className="flex flex-col justify-between px-6 py-8 sm:px-12 lg:col-span-5 lg:py-12">
        <div className="flex items-center gap-2">
          <ChronosMark className="h-5 w-5 text-[var(--text-primary)]" />
          <span className="text-[16px] font-medium leading-none">Chronos</span>
        </div>

        <div className="chronos-enter mx-auto my-12 w-full max-w-[360px]">
          <div className="mb-8 space-y-2">
            <h1 className="text-[28px] font-normal leading-[1.15] tracking-[-0.015em] text-[var(--text-primary)]">
              Tarefas e agenda sem depender da rede
            </h1>
            <p className="text-[14px] leading-5 text-[var(--text-secondary)]">
              Capture no dispositivo, organize blocos de tempo e sincronize entre computadores
            </p>
          </div>

          {/* Segmented mode switch: outer 12px, padding 4px, inner 8px */}
          <div
            role="tablist"
            aria-label="Modo de acesso"
            className="mb-6 grid grid-cols-2 gap-1 rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-deep)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              data-testid="tab-login"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              style={{
                boxShadow: mode === 'login' ? 'var(--bevel-top)' : undefined,
              }}
              className={`chronos-focus h-9 rounded-[8px] border text-[14px] font-medium transition-colors duration-150 ${
                mode === 'login'
                  ? 'border-[var(--hairline-strong)] bg-[var(--surface-raised)] text-[var(--text-primary)]'
                  : 'border-transparent bg-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              data-testid="tab-register"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              style={{
                boxShadow: mode === 'register' ? 'var(--bevel-top)' : undefined,
              }}
              className={`chronos-focus h-9 rounded-[8px] border text-[14px] font-medium transition-colors duration-150 ${
                mode === 'register'
                  ? 'border-[var(--hairline-strong)] bg-[var(--surface-raised)] text-[var(--text-primary)]'
                  : 'border-transparent bg-transparent text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              Criar conta
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-name"
                  className="mb-2 block text-[12px] font-medium leading-4 text-[var(--text-secondary)]"
                >
                  Nome
                </label>
                <input
                  id="auth-name"
                  data-testid="input-name"
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Seu nome"
                  className="chronos-input h-10 w-full rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-150"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-2 block text-[12px] font-medium leading-4 text-[var(--text-secondary)]"
              >
                E-mail
              </label>
              <input
                id="auth-email"
                data-testid="input-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@dominio.com"
                className="chronos-input h-10 w-full rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-150"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-2 block text-[12px] font-medium leading-4 text-[var(--text-secondary)]"
              >
                Senha
              </label>
              <input
                id="auth-password"
                data-testid="input-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Pelo menos 8 caracteres"
                className="chronos-input h-10 w-full rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-150"
              />
            </div>

            {error && (
              <div
                data-testid="auth-error"
                role="alert"
                className="rounded-[8px] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3 py-2 text-[13px] leading-5"
                style={{ color: 'var(--sem-negative)' }}
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              data-testid="submit-auth"
              disabled={submitting}
              className="chronos-focus mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-[8px] bg-[var(--btn-primary-bg)] px-4 text-[14px] font-medium text-[var(--btn-primary-fg)] transition-[background-color,transform,opacity] duration-150 hover:bg-[var(--btn-primary-bg-hover)] active:scale-[0.98] disabled:opacity-50"
            >
              {submitting && <Loader2 strokeWidth={1.5} className="h-4 w-4 animate-spin" />}
              <span>{mode === 'register' ? 'Criar conta' : 'Entrar'}</span>
            </button>
          </form>
        </div>

        <p className="text-[12px] leading-4 text-[var(--text-muted)]">
          Dados mantidos localmente no navegador com sincronização em segundo plano
        </p>
      </main>

      {/* Right column: coded product moment — calibrated chronometer & day view */}
      <aside
        aria-hidden="true"
        className="hidden items-center justify-center border-l border-[var(--hairline)] bg-[var(--surface-deep)] p-8 lg:col-span-7 lg:flex xl:p-16"
      >
        <div
          className="w-full max-w-[640px] overflow-hidden rounded-[16px] border border-[var(--hairline)] bg-[var(--surface-page)]"
          style={{ boxShadow: 'var(--shadow-float)' }}
        >
          {/* Window top bar */}
          <div className="flex h-12 items-center justify-between border-b border-[var(--hairline)] px-6">
            <div className="flex items-center gap-2">
              <ChronosMark className="h-4 w-4 text-[var(--text-primary)]" />
              <span className="text-[14px] font-medium text-[var(--text-primary)]">Hoje</span>
            </div>
            <div className="flex items-center gap-3 font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-2">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: 'var(--sem-positive)' }}
                />
                <span>Sincronizado</span>
              </span>
              <span>14:20</span>
            </div>
          </div>

          <div className="space-y-6 p-6">
            {/* Context heading */}
            <div className="flex items-baseline justify-between">
              <div className="flex items-baseline gap-2">
                <span className="text-[24px] font-normal leading-tight text-[var(--text-primary)]">
                  Terça, 1 de dezembro
                </span>
                <span className="font-mono text-[14px] tabular-nums text-[var(--text-muted)]">
                  2026
                </span>
              </div>
              <span className="font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                08:00–19:00
              </span>
            </div>

            {/* Calibrated Daylight Ruler */}
            <div className="rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
              <div className="relative pb-6 pt-2">
                <div className="relative h-6 w-full rounded-[4px] bg-[var(--surface-deep)]">
                  {/* Elapsed daylight progress */}
                  <div
                    className="absolute inset-y-0 left-0 rounded-l-[4px] bg-[var(--surface-raised)]"
                    style={{ width: '58%' }}
                  />
                  {/* Graduated ticks */}
                  <div className="absolute inset-0 flex justify-between px-2">
                    {Array.from({ length: 23 }).map((_, idx) => (
                      <span
                        key={idx}
                        className={`self-end w-px ${
                          idx % 4 === 0
                            ? 'h-3 bg-[var(--hairline-strong)]'
                            : 'h-1.5 bg-[var(--hairline)]'
                        }`}
                      />
                    ))}
                  </div>
                  {/* Vermilion chronograph needle (signature) */}
                  <div
                    className="absolute -bottom-1 -top-1 w-[2px] rounded-full"
                    style={{ left: '58%', backgroundColor: 'var(--accent)' }}
                  />
                </div>
                <div className="mt-2 flex justify-between font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                  {PREVIEW_HOURS.map((h) => (
                    <span key={h}>{h}:00</span>
                  ))}
                </div>
              </div>
            </div>

            {/* Plausible scheduled task list */}
            <div className="overflow-hidden rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)]">
              <div className="divide-y divide-[var(--hairline)]">
                {PREVIEW_BLOCKS.map((item) => (
                  <div
                    key={item.time}
                    className="relative flex min-h-12 items-center justify-between gap-4 px-4 py-3"
                    style={{
                      backgroundColor: item.active ? 'var(--surface-raised)' : undefined,
                      boxShadow: item.active ? 'var(--bevel-top)' : undefined,
                    }}
                  >
                    {item.active && (
                      <span
                        className="absolute bottom-2 left-0 top-2 w-[2px] rounded-r-full"
                        style={{ backgroundColor: 'var(--accent)' }}
                      />
                    )}
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-12 shrink-0 font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                        {item.time}
                      </span>
                      <span
                        className={`truncate text-[14px] ${
                          item.done
                            ? 'text-[var(--text-muted)] line-through'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {item.title}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="inline-flex items-center gap-2 text-[12px] text-[var(--text-muted)]">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: item.dot }}
                        />
                        <span>{item.project}</span>
                      </span>
                      <span className="w-8 text-right font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                        {item.duration}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
