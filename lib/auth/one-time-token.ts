import { createHash, randomBytes } from "node:crypto";

export const TOKEN_PURPOSE = { passwordReset: "password_reset", emailChange: "email_change" } as const;
export type TokenPurpose = (typeof TOKEN_PURPOSE)[keyof typeof TOKEN_PURPOSE];

/** Random link token for an e-mail; only its SHA-256 goes into the database. */
export function newLinkToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashLinkToken(token) };
}

export function hashLinkToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isWellFormedToken(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
}

/** Only paths inside the app, never "//evil.com" or "https://…". */
export function safeCallbackPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/dashboard";
  if (value.startsWith("/login") || value.startsWith("/api/")) return "/dashboard";
  return value.slice(0, 500);
}

/** Auth.js names the cookie with "__Secure-" on https. Must match, or Auth.js would not see the session. */
export function sessionCookieName(secure: boolean): string {
  return secure ? "__Secure-authjs.session-token" : "authjs.session-token";
}

export function isSecureRequest(forwardedProto: string | null, host: string | null, authUrl = process.env.AUTH_URL): boolean {
  if (authUrl) return authUrl.startsWith("https://");
  if (forwardedProto) return forwardedProto.split(",")[0].trim() === "https";
  return !(host ?? "").startsWith("localhost") && !(host ?? "").startsWith("127.0.0.1");
}
