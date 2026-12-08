import { randomBytes, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from "node:crypto";

/** scrypt from Node itself (no extra package). Stored as "scrypt$N$r$p$salt$hash" so the cost can rise later. */
const COST = { N: 16384, r: 8, p: 1 } as const;
const KEY_LENGTH = 64;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

function scrypt(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password.normalize("NFKC"), salt, KEY_LENGTH, { ...options, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, COST);
  return ["scrypt", COST.N, COST.r, COST.p, salt.toString("base64"), key.toString("base64")].join("$");
}

// Used when no account matches, so "unknown e-mail" takes as long as "wrong password".
const DUMMY_HASH = "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + Buffer.alloc(KEY_LENGTH).toString("base64");

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const parts = (stored ?? DUMMY_HASH).split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [N, r, p] = parts.slice(1, 4).map(Number);
  if (![N, r, p].every((value) => Number.isInteger(value) && value > 0) || N > 1 << 20) return false;
  const expected = Buffer.from(parts[5], "base64");
  const key = await scrypt(password, Buffer.from(parts[4], "base64"), { N, r, p });
  return Boolean(stored) && expected.length === key.length && timingSafeEqual(expected, key);
}

/** German message for a weak password, or null when it is fine. */
export function passwordProblem(password: string, email?: string | null): string | null {
  if (password.length < PASSWORD_MIN) return `Das Passwort braucht mindestens ${PASSWORD_MIN} Zeichen.`;
  if (password.length > PASSWORD_MAX) return `Das Passwort darf höchstens ${PASSWORD_MAX} Zeichen haben.`;
  if (/^\s|\s$/.test(password)) return "Das Passwort darf nicht mit einem Leerzeichen anfangen oder enden.";
  if (new Set(password).size < 4) return "Das Passwort ist zu einfach – nimm mehr verschiedene Zeichen.";
  if (email && password.toLowerCase() === email.toLowerCase()) return "Das Passwort darf nicht deine E-Mail-Adresse sein.";
  return null;
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;

export function normalizeEmail(input: unknown): string | null {
  const value = typeof input === "string" ? input.trim().toLowerCase() : "";
  return value.length <= 320 && EMAIL.test(value) ? value : null;
}
