import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';

const ARGON2_OPTIONS: argon2.HashOptions = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
};

let dummyHashPromise: Promise<string> | undefined;

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

/**
 * Verifies against a throwaway hash when the account does not exist so that
 * unknown-email and wrong-password requests take comparable time.
 */
export async function verifyDummyPassword(password: string): Promise<void> {
  dummyHashPromise ??= hashPassword(randomBytes(32).toString('hex'));
  const dummyHash = await dummyHashPromise;
  await verifyPassword(dummyHash, password);
}

export function passwordNeedsRehash(hash: string): boolean {
  try {
    return argon2.needsRehash(hash, ARGON2_OPTIONS);
  } catch {
    return true;
  }
}
