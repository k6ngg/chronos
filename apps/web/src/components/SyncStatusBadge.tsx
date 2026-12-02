import { useQuery, useStatus } from '@powersync/react';
import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';

export function SyncStatusBadge() {
  const status = useStatus();
  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  const { data: crudRows } = useQuery<{ count: number }>(
    'SELECT COUNT(*) as count FROM ps_crud',
  );
  const pendingCount = Number(crudRows[0]?.count ?? 0);

  useEffect(() => {
    const handleOnline = () => setBrowserOnline(true);
    const handleOffline = () => setBrowserOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const isUploadingOrDownloading =
    Boolean(status.dataFlowStatus?.uploading) || Boolean(status.dataFlowStatus?.downloading);
  const isConnected = Boolean(status.connected) && browserOnline;

  if (!browserOnline || (!isConnected && !status.connecting)) {
    return (
      <div
        data-testid="sync-status-badge"
        data-sync-state="offline"
        className="inline-flex h-8 items-center gap-2 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 text-[12px] leading-4 text-[var(--text-secondary)]"
        title="Operando localmente sem rede; alterações serão enviadas ao reconectar"
      >
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: 'var(--sem-warning)' }}
        />
        <span className="font-medium text-[var(--text-primary)]">Offline</span>
        {pendingCount > 0 && (
          <>
            <span aria-hidden="true" className="h-3 w-px bg-[var(--hairline-strong)]" />
            <span
              data-testid="pending-mutations-count"
              className="font-mono text-[12px] tabular-nums text-[var(--text-muted)]"
            >
              {pendingCount} {pendingCount === 1 ? 'pendente' : 'pendentes'}
            </span>
          </>
        )}
      </div>
    );
  }

  if (status.connecting || isUploadingOrDownloading || pendingCount > 0) {
    return (
      <div
        data-testid="sync-status-badge"
        data-sync-state="syncing"
        className="inline-flex h-8 items-center gap-2 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 text-[12px] leading-4 text-[var(--text-secondary)]"
      >
        <RefreshCw
          strokeWidth={1.5}
          className="h-4 w-4 shrink-0 animate-spin text-[var(--text-muted)]"
        />
        <span className="font-medium text-[var(--text-primary)]">Sincronizando</span>
        {pendingCount > 0 && (
          <>
            <span aria-hidden="true" className="h-3 w-px bg-[var(--hairline-strong)]" />
            <span
              data-testid="pending-mutations-count"
              className="font-mono text-[12px] tabular-nums text-[var(--text-muted)]"
            >
              {pendingCount}
            </span>
          </>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="sync-status-badge"
      data-sync-state="synced"
      className="inline-flex h-8 items-center gap-2 rounded-[8px] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 text-[12px] leading-4 text-[var(--text-secondary)]"
    >
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: 'var(--sem-positive)' }}
      />
      <span>Sincronizado</span>
    </div>
  );
}
