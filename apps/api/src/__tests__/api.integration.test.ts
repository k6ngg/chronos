import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { createLocalJWKSet, decodeProtectedHeader, jwtVerify } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { generateEphemeralSigningKeys } from '../auth/keys.js';
import { type AppDatabase, runBootstrapMigrations } from '../db/client.js';
import { events, pgSchema, tasks, users } from '../db/schema.js';

describe('Chronos API Integration (Auth + JWKS + PowerSync Upload)', () => {
  let pg: PGlite;
  let db: AppDatabase;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    pg = new PGlite();
    db = drizzle(pg, { schema: pgSchema }) as unknown as AppDatabase;
    await runBootstrapMigrations(db, { requireLogicalWal: false });

    const keys = await generateEphemeralSigningKeys();
    app = createApp({
      db,
      keys,
      jwtConfig: {
        issuer: 'chronos-api',
        audience: 'powersync',
      },
    });
  });

  afterAll(async () => {
    await pg.close();
  });

  it('registers a user with Argon2id hash and exposes matching EdDSA JWKS for PowerSync', async () => {
    const regRes = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Alice LocalFirst',
        email: 'alice@chronos.app',
        password: 'super-secret-password',
      }),
    });

    expect(regRes.status).toBe(201);
    const regBody = (await regRes.json()) as {
      accessToken: string;
      user: { id: string; email: string; name: string };
    };
    expect(regBody.user.email).toBe('alice@chronos.app');
    expect(regBody.accessToken).toBeTruthy();

    const setCookieHeader = regRes.headers.get('set-cookie') ?? '';
    expect(setCookieHeader).toContain('chronos_refresh=');
    expect(setCookieHeader).toContain('HttpOnly');

    // Verify Argon2id hash stored in PostgreSQL
    const [storedUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, regBody.user.id));
    expect(storedUser?.password_hash.startsWith('$argon2id$')).toBe(true);

    // Fetch /.well-known/jwks.json exactly as PowerSync Service does
    const jwksRes = await app.request('/.well-known/jwks.json');
    expect(jwksRes.status).toBe(200);
    const jwks = (await jwksRes.json()) as { keys: Array<{ kid: string; alg: string; kty: string }> };
    expect(jwks.keys).toHaveLength(1);
    expect(jwks.keys[0]?.alg).toBe('EdDSA');
    expect(jwks.keys[0]?.kty).toBe('OKP');

    // Verify JWT header kid matches JWKS kid and signature validates
    const header = decodeProtectedHeader(regBody.accessToken);
    expect(header.kid).toBe(jwks.keys[0]?.kid);

    const localJwks = createLocalJWKSet(jwks);
    const verified = await jwtVerify(regBody.accessToken, localJwks, {
      issuer: 'chronos-api',
      audience: 'powersync',
    });
    expect(verified.payload.sub).toBe(regBody.user.id);
  });

  it('applies idempotent PUT/PATCH/DELETE sync batches and strictly isolates user_id across tenants', async () => {
    // Login Alice
    const aliceLogin = await app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'alice@chronos.app',
        password: 'super-secret-password',
      }),
    });
    const alice = (await aliceLogin.json()) as { accessToken: string; user: { id: string } };

    // Register Bob (second tenant)
    const bobReg = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bob Tenant',
        email: 'bob@chronos.app',
        password: 'bob-secret-password',
      }),
    });
    const bob = (await bobReg.json()) as { accessToken: string; user: { id: string } };

    const projectId = '11111111-1111-4111-8111-111111111111';
    const taskId = '22222222-2222-4222-8222-222222222222';
    const subtaskId = '33333333-3333-4333-8333-333333333333';

    // 1. Alice uploads offline batch (Project + Task with SQLite integer bool + Subtask)
    const uploadBatch = {
      transactionId: 1,
      crud: [
        {
          op: 'PUT',
          type: 'projects',
          id: projectId,
          opData: {
            name: 'Arquitetura Chronos',
            color: '#0ea5e9',
            sort_order: 1,
          },
        },
        {
          op: 'PUT',
          type: 'tasks',
          id: taskId,
          opData: {
            project_id: projectId,
            title: 'Validar replicação lógica',
            status: 'todo',
            priority: 'high',
            is_daily_focus: 1, // SQLite integer boolean!
            scheduled_start: '2026-12-02T14:00:00.000Z',
            duration_minutes: 45,
          },
        },
        {
          op: 'PUT',
          type: 'subtasks',
          id: subtaskId,
          opData: {
            task_id: taskId,
            title: 'Testar dois navegadores offline',
            is_completed: 0,
            sort_order: 0,
          },
        },
      ],
    };

    const syncRes1 = await app.request('/api/sync/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify(uploadBatch),
    });
    expect(syncRes1.status).toBe(200);

    // Replay exact same batch to verify idempotency on network retry
    const syncResReplay = await app.request('/api/sync/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify(uploadBatch),
    });
    expect(syncResReplay.status).toBe(200);

    // 2. Bob attempts to hijack Alice's task via PUT (UUID collision attack)
    const bobPutAttack = await app.request('/api/sync/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({
        crud: [
          {
            op: 'PUT',
            type: 'tasks',
            id: taskId,
            opData: { title: 'Hacked by Bob' },
          },
        ],
      }),
    });
    expect(bobPutAttack.status).toBe(403);

    // 3. Bob attempts to PATCH or DELETE Alice's task
    const bobPatchAttack = await app.request('/api/sync/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({
        crud: [
          {
            op: 'PATCH',
            type: 'tasks',
            id: taskId,
            opData: { title: 'Patched by Bob' },
          },
        ],
      }),
    });
    expect(bobPatchAttack.status).toBe(403);

    const bobDeleteAttack = await app.request('/api/sync/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({
        crud: [{ op: 'DELETE', type: 'tasks', id: taskId }],
      }),
    });
    expect(bobDeleteAttack.status).toBe(403);

    // 4. Bob attempts to spoof user_id = alice.user.id on a new task
    const bobSpoofUser = await app.request('/api/sync/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({
        crud: [
          {
            op: 'PUT',
            type: 'tasks',
            id: '44444444-4444-4444-8444-444444444444',
            opData: {
              user_id: alice.user.id,
              title: 'Injected into Alice inbox',
            },
          },
        ],
      }),
    });
    expect(bobSpoofUser.status).toBe(403);

    // Verify Alice's task in Postgres remained 100% intact!
    const [aliceTask] = await db.select().from(tasks).where(eq(tasks.id, taskId));
    expect(aliceTask?.title).toBe('Validar replicação lógica');
    expect(aliceTask?.user_id).toBe(alice.user.id);
    expect(aliceTask?.is_daily_focus).toBe(true);

    // 5. Alice legitimately completes her own task via PATCH
    const alicePatch = await app.request('/api/sync/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({
        crud: [
          {
            op: 'PATCH',
            type: 'tasks',
            id: taskId,
            opData: {
              status: 'done',
              completed_at: '2026-12-02T15:00:00.000Z',
            },
          },
        ],
      }),
    });
    expect(alicePatch.status).toBe(200);

    const [completedTask] = await db.select().from(tasks).where(eq(tasks.id, taskId));
    expect(completedTask?.status).toBe('done');
    expect(completedTask?.completed_at).toBeInstanceOf(Date);

    // 6. Appointments (events) + Reminder snooze/dismiss sync and cross-tenant isolation
    const eventId = '77777777-7777-4777-8777-777777777777';
    const aliceEventUpload = await app.request('/api/sync/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({
        crud: [
          {
            op: 'PUT',
            type: 'events',
            id: eventId,
            opData: {
              title: 'Reunião de Planejamento Semanal',
              location: 'Sala Braun',
              start_time: '2026-12-03T13:00:00.000Z',
              end_time: '2026-12-03T14:00:00.000Z',
              is_all_day: 0,
              color: '#2563eb',
              reminder_minutes: 15,
              remind_at: '2026-12-03T12:45:00.000Z',
            },
          },
          {
            op: 'PATCH',
            type: 'tasks',
            id: taskId,
            opData: {
              remind_at: '2026-12-03T12:00:00.000Z',
              reminded_at: null,
            },
          },
        ],
      }),
    });
    expect(aliceEventUpload.status).toBe(200);

    // Bob cannot PATCH Alice's appointment
    const bobEventAttack = await app.request('/api/sync/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bob.accessToken}`,
      },
      body: JSON.stringify({
        crud: [
          {
            op: 'PATCH',
            type: 'events',
            id: eventId,
            opData: { title: 'Sabotaged Meeting' },
          },
        ],
      }),
    });
    expect(bobEventAttack.status).toBe(403);

    // Alice snoozes and then dismisses the event reminder without altering start_time
    const snoozeDismissRes = await app.request('/api/sync/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.accessToken}`,
      },
      body: JSON.stringify({
        crud: [
          {
            op: 'PATCH',
            type: 'events',
            id: eventId,
            opData: {
              remind_at: '2026-12-03T12:55:00.000Z',
              reminded_at: '2026-12-03T12:55:10.000Z',
            },
          },
        ],
      }),
    });
    expect(snoozeDismissRes.status).toBe(200);

    const [storedEvent] = await db.select().from(events).where(eq(events.id, eventId));
    expect(storedEvent?.title).toBe('Reunião de Planejamento Semanal');
    expect(storedEvent?.color).toBe('#2563eb');
    expect(storedEvent?.reminder_minutes).toBe(15);
    expect(storedEvent?.start_time.toISOString()).toBe('2026-12-03T13:00:00.000Z');
    expect(storedEvent?.reminded_at?.toISOString()).toBe('2026-12-03T12:55:10.000Z');
  });
});
