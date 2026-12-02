import { loginInputSchema, registerInputSchema } from '@chronos/shared';
import { zValidator } from '@hono/zod-validator';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import {
  type AuthenticatedUser,
  createRequireAuthMiddleware,
  type JwtConfig,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../auth/jwt.js';
import type { SigningKeyBundle } from '../auth/keys.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import type { AppDatabase } from '../db/client.js';
import { userPreferences, users } from '../db/schema.js';

const REFRESH_COOKIE_NAME = 'chronos_refresh';

export function createAuthRoutes(deps: {
  db: AppDatabase;
  keys: SigningKeyBundle;
  jwtConfig: JwtConfig;
  secureCookies?: boolean;
}) {
  const { db, keys, jwtConfig, secureCookies = false } = deps;
  const router = new Hono<{ Variables: { authUser: AuthenticatedUser } }>();
  const requireAuth = createRequireAuthMiddleware(keys, jwtConfig);

  router.post('/register', zValidator('json', registerInputSchema), async (c) => {
    const input = c.req.valid('json');

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);

    if (existing.length > 0) {
      throw new HTTPException(409, { message: 'Este e-mail já está cadastrado' });
    }

    const passwordHash = await hashPassword(input.password);

    const createdUser = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(users)
        .values({
          name: input.name,
          email: input.email,
          password_hash: passwordHash,
        })
        .returning({
          id: users.id,
          name: users.name,
          email: users.email,
        });

      if (!inserted) {
        throw new HTTPException(500, { message: 'Falha ao criar usuário' });
      }

      await tx.insert(userPreferences).values({
        id: inserted.id,
        user_id: inserted.id,
        theme: 'dark',
        work_day_start_hour: 8,
        work_day_end_hour: 19,
        default_task_duration: 30,
        weekly_goals: [],
      });

      return inserted;
    });

    const { token: accessToken, expiresAt } = await signAccessToken(createdUser, keys, jwtConfig);
    const refreshToken = await signRefreshToken(createdUser, keys, jwtConfig);

    setCookie(c, REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      secure: secureCookies,
      sameSite: 'Lax',
      path: '/api/auth',
      maxAge: 60 * 60 * 24 * 30,
    });

    return c.json(
      {
        accessToken,
        expiresAt,
        user: createdUser,
      },
      201,
    );
  });

  router.post('/login', zValidator('json', loginInputSchema), async (c) => {
    const input = c.req.valid('json');

    const [found] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        password_hash: users.password_hash,
      })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);

    if (!found) {
      throw new HTTPException(401, { message: 'Credenciais inválidas' });
    }

    const valid = await verifyPassword(found.password_hash, input.password);
    if (!valid) {
      throw new HTTPException(401, { message: 'Credenciais inválidas' });
    }

    const userPayload = { id: found.id, name: found.name, email: found.email };
    const { token: accessToken, expiresAt } = await signAccessToken(userPayload, keys, jwtConfig);
    const refreshToken = await signRefreshToken(userPayload, keys, jwtConfig);

    setCookie(c, REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      secure: secureCookies,
      sameSite: 'Lax',
      path: '/api/auth',
      maxAge: 60 * 60 * 24 * 30,
    });

    return c.json({
      accessToken,
      expiresAt,
      user: userPayload,
    });
  });

  router.post('/refresh', async (c) => {
    const refreshToken = getCookie(c, REFRESH_COOKIE_NAME);
    if (!refreshToken) {
      throw new HTTPException(401, { message: 'Refresh token ausente' });
    }

    let userId: string;
    try {
      const verified = await verifyRefreshToken(refreshToken, keys, jwtConfig);
      userId = verified.userId;
    } catch {
      deleteCookie(c, REFRESH_COOKIE_NAME, { path: '/api/auth' });
      throw new HTTPException(401, { message: 'Refresh token inválido ou expirado' });
    }

    const [found] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!found) {
      deleteCookie(c, REFRESH_COOKIE_NAME, { path: '/api/auth' });
      throw new HTTPException(401, { message: 'Usuário não encontrado' });
    }

    const { token: accessToken, expiresAt } = await signAccessToken(found, keys, jwtConfig);
    const rotatedRefresh = await signRefreshToken(found, keys, jwtConfig);

    setCookie(c, REFRESH_COOKIE_NAME, rotatedRefresh, {
      httpOnly: true,
      secure: secureCookies,
      sameSite: 'Lax',
      path: '/api/auth',
      maxAge: 60 * 60 * 24 * 30,
    });

    return c.json({
      accessToken,
      expiresAt,
      user: found,
    });
  });

  router.post('/logout', (c) => {
    deleteCookie(c, REFRESH_COOKIE_NAME, { path: '/api/auth' });
    return c.json({ ok: true });
  });

  router.get('/me', requireAuth, (c) => {
    const authUser = c.get('authUser');
    return c.json({
      user: {
        id: authUser.userId,
        name: authUser.name,
        email: authUser.email,
      },
    });
  });

  return router;
}
