import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { exportJWK, generateKeyPair, importJWK, type CryptoKey, type JWK } from 'jose';

export interface SigningKeyBundle {
  kid: string;
  alg: 'EdDSA';
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  publicJwk: JWK;
}

interface StoredKeyFile {
  kid: string;
  alg: 'EdDSA';
  privateJwk: JWK;
  publicJwk: JWK;
}

const DEFAULT_KID = 'chronos-ed25519-v1';

export async function loadOrCreateSigningKeys(keysDir?: string): Promise<SigningKeyBundle> {
  if (keysDir) {
    const filePath = path.join(keysDir, 'ed25519-keypair.json');
    try {
      const raw = await readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw) as StoredKeyFile;
      const privateKey = (await importJWK(parsed.privateJwk, 'EdDSA')) as CryptoKey;
      const publicKey = (await importJWK(parsed.publicJwk, 'EdDSA')) as CryptoKey;
      return {
        kid: parsed.kid,
        alg: 'EdDSA',
        privateKey,
        publicKey,
        publicJwk: parsed.publicJwk,
      };
    } catch {
      // Generate fresh keypair below and persist it
    }

    const bundle = await generateEphemeralSigningKeys();
    const privateJwk = await exportJWK(bundle.privateKey);
    await mkdir(keysDir, { recursive: true });
    const stored: StoredKeyFile = {
      kid: bundle.kid,
      alg: 'EdDSA',
      privateJwk: { ...privateJwk, kid: bundle.kid, alg: 'EdDSA', use: 'sig' },
      publicJwk: bundle.publicJwk,
    };
    await writeFile(filePath, JSON.stringify(stored, null, 2), { mode: 0o600 });
    return bundle;
  }

  return generateEphemeralSigningKeys();
}

export async function generateEphemeralSigningKeys(): Promise<SigningKeyBundle> {
  const { publicKey, privateKey } = await generateKeyPair('EdDSA', {
    crv: 'Ed25519',
    extractable: true,
  });

  const exportedPublic = await exportJWK(publicKey);
  const publicJwk: JWK = {
    ...exportedPublic,
    kid: DEFAULT_KID,
    alg: 'EdDSA',
    use: 'sig',
  };

  return {
    kid: DEFAULT_KID,
    alg: 'EdDSA',
    privateKey,
    publicKey,
    publicJwk,
  };
}
