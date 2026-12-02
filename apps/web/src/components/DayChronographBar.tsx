import { useEffect, useMemo, useState } from 'react';

interface DayChronographBarProps {
  startHour: number;
  endHour: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function DayChronographBar({ startHour, endHour }: DayChronographBarProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const safeStart = Math.max(0, Math.min(22, startHour));
  const safeEnd = Math.max(safeStart + 1, Math.min(24, endHour));
  const totalHours = safeEnd - safeStart;

  const { progressPct, currentTimeLabel, windowStatus } = useMemo(() => {
    const currentHours = now.getHours() + now.getMinutes() / 60;
    const rawPct = ((currentHours - safeStart) / totalHours) * 100;
    const clampedPct = Math.max(0, Math.min(100, rawPct));
    const timeLabel = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;

    let statusText = `${Math.round(clampedPct)}% da janela`;
    if (currentHours < safeStart) {
      statusText = `Início às ${pad2(safeStart)}:00`;
    } else if (currentHours >= safeEnd) {
      statusText = `Encerrada às ${pad2(safeEnd)}:00`;
    }

    return {
      progressPct: clampedPct,
      currentTimeLabel: timeLabel,
      windowStatus: statusText,
    };
  }, [now, safeStart, safeEnd, totalHours]);

  // Display hourly marks; label every 2 hours when range is wide to keep labels calm
  const tickStep = totalHours > 12 ? 2 : 1;
  const hourLabels = useMemo(() => {
    const labels: number[] = [];
    for (let h = safeStart; h <= safeEnd; h += tickStep) {
      labels.push(h);
    }
    if (labels[labels.length - 1] !== safeEnd) {
      labels.push(safeEnd);
    }
    return labels;
  }, [safeStart, safeEnd, tickStep]);

  const totalSubTicks = totalHours * 2; // every 30 minutes

  return (
    <div
      className="rounded-[12px] border border-[var(--hairline)] bg-[var(--surface-card)] p-5"
      style={{ boxShadow: 'var(--shadow-card)' }}
    >
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <span className="text-[13px] font-medium leading-5 text-[var(--text-primary)]">
            Régua do dia
          </span>
          <span className="font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
            {pad2(safeStart)}:00–{pad2(safeEnd)}:00
          </span>
        </div>

        <div className="flex items-baseline gap-3 font-mono text-[12px] tabular-nums">
          <span className="text-[var(--text-muted)]">{windowStatus}</span>
          <span className="font-medium" style={{ color: 'var(--accent)' }}>
            {currentTimeLabel}
          </span>
        </div>
      </div>

      {/* Calibrated graduation rail */}
      <div className="relative">
        <div className="relative h-7 w-full rounded-[6px] border border-[var(--hairline)] bg-[var(--surface-deep)]">
          {/* Elapsed segment */}
          <div
            className="absolute inset-y-0 left-0 rounded-l-[5px] bg-[var(--surface-raised)] transition-[width] duration-300"
            style={{ width: `${progressPct}%` }}
          />

          {/* 30-minute and 1-hour ticks */}
          <div className="absolute inset-0 flex justify-between px-2">
            {Array.from({ length: totalSubTicks + 1 }).map((_, idx) => {
              const isMajor = idx % 2 === 0;
              return (
                <span
                  key={idx}
                  className={`self-end w-px ${
                    isMajor
                      ? 'h-3 bg-[var(--hairline-strong)]'
                      : 'h-1.5 bg-[var(--hairline)]'
                  }`}
                />
              );
            })}
          </div>

          {/* Vermilion chronograph needle (signature detail) */}
          <div
            aria-hidden="true"
            className="absolute -bottom-1 -top-1 w-[2px] -translate-x-1/2 rounded-full"
            style={{
              left: `${progressPct}%`,
              backgroundColor: 'var(--accent)',
            }}
          />
        </div>

        {/* Hour scale labels */}
        <div className="mt-2 flex justify-between font-mono text-[12px] leading-4 tabular-nums text-[var(--text-muted)]">
          {hourLabels.map((h) => (
            <span key={h}>{pad2(h)}h</span>
          ))}
        </div>
      </div>
    </div>
  );
}
