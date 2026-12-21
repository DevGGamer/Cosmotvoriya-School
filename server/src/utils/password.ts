import { randomBytes } from 'node:crypto';
import { Algorithm, hash as argonHash, hashSync as argonHashSync, verify as argonVerify } from '@node-rs/argon2';
import bcrypt from 'bcryptjs';

// Ambiguous characters (0/O, 1/l/I) removed for human-readable passwords.
const CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

export function generateRandomPassword(length = 12): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += CHARSET[bytes[i] % CHARSET.length];
  return out;
}

/**
 * Password hashing: argon2id with the OWASP baseline (19 MiB of memory, 2 passes, 1 lane).
 * Memory-hard, so guessing stolen hashes on GPUs costs far more than with bcrypt.
 * Raising these numbers later is safe: older hashes are rehashed on the next login.
 */
export const ARGON2_OPTIONS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19456, // KiB
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(plain: string): Promise<string> {
  return argonHash(plain, ARGON2_OPTIONS);
}

const isBcrypt = (hash: string) => /^\$2[aby]\$/.test(hash);

/** Whether an argon2 hash was made with weaker settings than the current ones. */
function argonOutdated(hash: string): boolean {
  if (!hash.startsWith('$argon2id$')) return true;
  const m = /\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(hash);
  if (!m) return true;
  return (
    Number(m[1]) < ARGON2_OPTIONS.memoryCost ||
    Number(m[2]) < ARGON2_OPTIONS.timeCost ||
    Number(m[3]) !== ARGON2_OPTIONS.parallelism
  );
}

/**
 * Check a password against a stored hash: argon2id, or bcrypt for accounts created before the
 * switch. `needsRehash` = the password is right but the hash is bcrypt or uses old settings:
 * the caller stores `hashPassword(plain)` in its place.
 */
export async function verifyPassword(
  plain: string,
  hash: string,
): Promise<{ ok: boolean; needsRehash: boolean }> {
  if (isBcrypt(hash)) {
    const ok = await bcrypt.compare(plain, hash);
    return { ok, needsRehash: ok };
  }
  let ok = false;
  try {
    ok = await argonVerify(hash, plain);
  } catch {
    ok = false; // malformed hash: treat as a wrong password
  }
  return { ok, needsRehash: ok && argonOutdated(hash) };
}

// A hash of a random string with the current settings: unknown logins are checked against it,
// so a missing login takes as long as a wrong password.
const DUMMY_HASH = argonHashSync(`dummy-${randomBytes(16).toString('hex')}`, ARGON2_OPTIONS);

export async function burnPasswordCheck(plain: string): Promise<void> {
  await verifyPassword(plain, DUMMY_HASH);
}
