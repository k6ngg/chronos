import { wrapPowerSyncWithDrizzle } from '@powersync/drizzle-driver';
import { PowerSyncDatabase } from '@powersync/web';
import { chronosConnector } from './connector.js';
import { AppPowerSyncSchema, sqliteSchema } from './schema.js';

export const powerSyncDb = new PowerSyncDatabase({
  schema: AppPowerSyncSchema,
  database: {
    dbFilename: 'chronos-local-v1.sqlite',
  },
});

export const localDb = wrapPowerSyncWithDrizzle(powerSyncDb, {
  schema: sqliteSchema,
});

let isConnected = false;

export async function connectSyncEngine(): Promise<void> {
  await powerSyncDb.init();
  if (!isConnected) {
    isConnected = true;
    void powerSyncDb.connect(chronosConnector);
  }
}

export async function resetAndDisconnectSyncEngine(): Promise<void> {
  isConnected = false;
  await powerSyncDb.disconnectAndClear();
}
