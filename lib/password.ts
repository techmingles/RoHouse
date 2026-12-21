import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/**
 * Password hashing with Node's built-in scrypt (memory-hard, zero native deps).
 * Stored format: `scrypt$N$r$p$<salt base64>$<derived key base64>`.
 * Used by the seed script and the Auth.js credentials provider.
 */

const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const SCRYPT_N = 16_384; // 2^14 → ~16 MB per hash
const SCRYPT_R = 8;
const SCRYPT_P = 1;
/** scrypt needs roughly 128 * N * r bytes; give it comfortable headroom. */
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

type ScryptParams = { N: number; r: number; p: number };

function deriveKey(
  password: string,
  salt: Buffer,
  keyLength: number,
  params: ScryptParams,
): Buffer {
  return scryptSync(password, salt, keyLength, {
    N: params.N,
    r: params.r,
    p: params.p,
    maxmem: SCRYPT_MAXMEM,
  });
}

export function hashPassword(password: string): string {
  if (typeof password !== "string" || password.length === 0) {
    throw new RangeError("Password must be a non-empty string");
  }
  const salt = randomBytes(SALT_LENGTH);
  const key = deriveKey(password, salt, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return [
    "scrypt",
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString("base64"),
    key.toString("base64"),
  ].join("$");
}

/** Constant-time verification. Returns false for malformed or mismatched hashes. */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (typeof password !== "string" || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;

  const [, nRaw, rRaw, pRaw, saltRaw, keyRaw] = parts;
  const N = Number(nRaw);
  const r = Number(rRaw);
  const p = Number(pRaw);
  const validParams =
    Number.isInteger(N) &&
    Number.isInteger(r) &&
    Number.isInteger(p) &&
    N > 1 &&
    (N & (N - 1)) === 0 && // N must be a power of two
    N <= 1_048_576 &&
    r >= 1 &&
    r <= 32 &&
    p >= 1 &&
    p <= 16;
  if (!validParams || !saltRaw || !keyRaw) return false;

  const salt = Buffer.from(saltRaw, "base64");
  const expected = Buffer.from(keyRaw, "base64");
  if (salt.length === 0 || expected.length === 0) return false;

  try {
    const actual = deriveKey(password, salt, expected.length, { N, r, p });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
