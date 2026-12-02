import type { AuthUser } from '@chronos/shared';
import type { MiddlewareHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { jwtVerify, SignJWT } from 'jose';
import type { SigningKeyBundle } from './keys.js';

export interface JwtConfig {
  issuer: string;
  audience: string;
  accessTtlSeconds?: number;
  refreshTtlSeconds?: number;
}

export interface AuthenticatedUser {
  userId: string;
  email: string;
  name: string;
}

const DEFAULT_ACCESS_TTL = 60 * 60; // 1 hour
const DEFAULT_REFRESH_TTL = 60 * 60 * 24 * 30; // 30 days
const REFRESH_AUDIENCE = 'chronos-refresh';

export async function signAccessToken(
  user: AuthUser,
  keys: SigningKeyBundle,
  config: JwtConfig,
): Promise<{ token: string; expiresAt: number }> {
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = nowSec + (config.accessTtlSeconds ?? DEFAULT_ACCESS_TTL);

  const token = await new SignJWT({
    email: user.email,
    name: user.name,
    user_id: user.id,
  })
    .setProtectedHeader({ alg: keys.alg, kid: keys.kid, typ: 'JWT' })
    .setSubject(user.id)
    .setIssuer(config.issuer)
    .setAudience(config.audience)
    .setIssuedAt(nowSec)
    .setExpirationTime(expiresAt)
    .sign(keys.privateKey);

  return { token, expiresAt: expiresAt * 1000 };
}

export async function signRefreshToken(
  user: AuthUser,
  keys: SigningKeyBundle,
  config: JwtConfig,
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = nowSec + (config.refreshTtlSeconds ?? DEFAULT_REFRESH_TTL);

  return new SignJWT({
    typ: 'refresh',
    email: user.email,
    name: user.name,
  })
    .setProtectedHeader({ alg: keys.alg, kid: keys.kid, typ: 'JWT' })
    .setSubject(user.id)
    .setIssuer(config.issuer)
    .setAudience(REFRESH_AUDIENCE)
    .setIssuedAt(nowSec)
    .setExpirationTime(expiresAt)
    .sign(keys.privateKey);
}

export async function verifyAccessToken(
  token: string,
  keys: SigningKeyBundle,
  config: JwtConfig,
): Promise<AuthenticatedUser> {
  const { payload } = await jwtVerify(token, keys.publicKey, {
    issuer: config.issuer,
    audience: config.audience,
    algorithms: [keys.alg],
  });

  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Missing sub claim');
  }

  return {
    userId: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    name: typeof payload.name === 'string' ? payload.name : '',
  };
}

export async function verifyRefreshToken(
  token: string,
  keys: SigningKeyBundle,
  config: JwtConfig,
): Promise<{ userId: string }> {
  const { payload } = await jwtVerify(token, keys.publicKey, {
    issuer: config.issuer,
    audience: REFRESH_AUDIENCE,
    algorithms: [keys.alg],
  });

  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Missing sub claim');
  }

  return { userId: payload.sub };
}

export function createRequireAuthMiddleware(
  keys: SigningKeyBundle,
  config: JwtConfig,
): MiddlewareHandler<{ Variables: { authUser: AuthenticatedUser } }> {
  return async (c, next) => {
    const authHeader = c.req.header('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new HTTPException(401, { message: 'Missing or invalid Authorization header' });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    try {
      const authUser = await verifyAccessToken(token, keys, config);
      c.set('authUser', authUser);
      await next();
    } catch {
      throw new HTTPException(401, { message: 'Invalid or expired access token' });
    }
  };
}
