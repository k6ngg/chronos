import { PowerSyncContext } from '@powersync/react';
import { useEffect, useState } from 'react';
import {
  apiLogout,
  loadStoredSession,
  refreshAccessTokenIfNeeded,
  type StoredAuthSession,
} from './auth/session.js';
import { AuthScreen } from './components/AuthScreen.js';
import { ChronosMark } from './components/ChronosMark.js';
import { FoundationWorkspace } from './components/FoundationWorkspace.js';
import {
  connectSyncEngine,
  powerSyncDb,
  resetAndDisconnectSyncEngine,
} from './db/powersync.js';

export function App() {
  const [session, setSession] = useState<StoredAuthSession | null>(() => loadStoredSession());
  const [dbReady, setDbReady] = useState(false);

  useEffect(() => {
    let active = true;
    async function boot() {
      if (!session) {
        setDbReady(false);
        return;
      }
      await connectSyncEngine();
      if (active) {
        setDbReady(true);
      }
      const refreshed = await refreshAccessTokenIfNeeded(false);
      if (active && refreshed) {
        setSession(refreshed);
      }
    }
    void boot();
    return () => {
      active = false;
    };
  }, [session?.user.id]);

  const handleAuthenticated = async (nextSession: StoredAuthSession) => {
    setSession(nextSession);
    await connectSyncEngine();
    setDbReady(true);
  };

  const handleLogout = async () => {
    await apiLogout();
    await resetAndDisconnectSyncEngine();
    setDbReady(false);
    setSession(null);
  };

  if (!session) {
    return <AuthScreen onAuthenticated={(s) => void handleAuthenticated(s)} />;
  }

  if (!dbReady) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-3 bg-[var(--surface-page)] text-[14px] text-[var(--text-muted)]">
        <ChronosMark className="h-5 w-5 text-[var(--text-primary)]" />
        <span>Abrindo banco local</span>
      </div>
    );
  }

  return (
    <PowerSyncContext.Provider value={powerSyncDb}>
      <FoundationWorkspace user={session.user} onLogout={handleLogout} />
    </PowerSyncContext.Provider>
  );
}
