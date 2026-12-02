import type { SyncCrudEntry, SyncTableName } from '@chronos/shared';
import type { AbstractPowerSyncDatabase, PowerSyncBackendConnector } from '@powersync/web';
import { loadStoredSession, refreshAccessTokenIfNeeded } from '../auth/session.js';
import { API_URL, POWERSYNC_URL } from '../config.js';

export class ChronosBackendConnector implements PowerSyncBackendConnector {
  async fetchCredentials() {
    const session = (await refreshAccessTokenIfNeeded(false)) ?? loadStoredSession();
    if (!session || !session.accessToken) {
      return null;
    }

    return {
      endpoint: POWERSYNC_URL,
      token: session.accessToken,
      expiresAt: new Date(session.expiresAt),
    };
  }

  async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
    while (true) {
      const transaction = await database.getNextCrudTransaction();
      if (!transaction) {
        return;
      }

      if (transaction.crud.length === 0) {
        await transaction.complete();
        continue;
      }

      let session = (await refreshAccessTokenIfNeeded(false)) ?? loadStoredSession();
      if (!session) {
        throw new Error('Sessão de autenticação indisponível para sincronização');
      }

      const crudPayload: SyncCrudEntry[] = transaction.crud.map((entry) => ({
        op: entry.op as 'PUT' | 'PATCH' | 'DELETE',
        type: entry.table as SyncTableName,
        id: entry.id,
        opData: entry.opData,
      }));

      let res = await fetch(`${API_URL}/api/sync/upload`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        },
        credentials: 'include',
        body: JSON.stringify({
          transactionId: transaction.transactionId ?? null,
          crud: crudPayload,
        }),
      });

      // Retry once if token just expired
      if (res.status === 401) {
        session = await refreshAccessTokenIfNeeded(true);
        if (!session) {
          throw new Error('Sessão expirada; aguardando nova autenticação');
        }
        res = await fetch(`${API_URL}/api/sync/upload`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.accessToken}`,
          },
          credentials: 'include',
          body: JSON.stringify({
            transactionId: transaction.transactionId ?? null,
            crud: crudPayload,
          }),
        });
      }

      if (res.ok) {
        await transaction.complete();
        continue;
      }

      // Permanent validation/ownership errors (400/403) should not block the entire local queue forever
      if (res.status === 400 || res.status === 403 || res.status === 422) {
        const errBody = await res.text().catch(() => '');
        console.error(
          `[chronos-sync] Descartando transação rejeitada (${res.status}):`,
          errBody,
        );
        await transaction.complete();
        continue;
      }

      // 5xx or transient errors: throw so PowerSync retries automatically with backoff
      throw new Error(`Upload sync failed with HTTP ${res.status}`);
    }
  }
}

export const chronosConnector = new ChronosBackendConnector();
