import { hash, verify } from '@node-rs/argon2';

const ARGON2_OPTIONS = {
  // 2 corresponds to Algorithm.Argon2id (const enum compatible with isolatedModules)
  algorithm: 2 as const,
  memoryCost: 19456, // 19 MiB (OWASP recommended baseline)
  timeCost: 2,
  parallelism: 1,
};

export async function hashPassword(plainPassword: string): Promise<string> {
  return hash(plainPassword, ARGON2_OPTIONS);
}

export async function verifyPassword(
  passwordHash: string,
  plainPassword: string,
): Promise<boolean> {
  try {
    return await verify(passwordHash, plainPassword);
  } catch {
    return false;
  }
}
