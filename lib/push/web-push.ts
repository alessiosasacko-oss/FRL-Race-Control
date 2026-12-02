// Web Push without extra packages: VAPID (RFC 8292) + message encryption "aes128gcm" (RFC 8291 / RFC 8188).
// Works with every browser push service (Apple, Google, Mozilla, Microsoft).
import { createCipheriv, createECDH, createHmac, createPrivateKey, randomBytes, sign } from "node:crypto";

export type PushSubscriptionKeys = { endpoint: string; p256dh: string; auth: string };
export type VapidKeys = { publicKey: string; privateKey: string; subject: string };
export type PushUrgency = "very-low" | "low" | "normal" | "high";

export function base64UrlEncode(buffer: Uint8Array): string {
  return Buffer.from(buffer).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlDecode(value: string): Buffer {
  return Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

function hmac(key: Buffer, data: Buffer): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

/** Known browser push services – we never send to any other host (no SSRF via fake endpoints). */
const PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "push.apple.com",
  "push.services.mozilla.com",
  "notify.windows.com",
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    return PUSH_HOST_SUFFIXES.some((suffix) => url.hostname === suffix || url.hostname.endsWith(`.${suffix}`));
  } catch {
    return false;
  }
}

/** Signed VAPID header that identifies our server to the push service. */
export function vapidAuthorization(endpoint: string, keys: VapidKeys, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const publicKey = base64UrlDecode(keys.publicKey);
  if (publicKey.length !== 65 || publicKey[0] !== 0x04) throw new Error("VAPID_PUBLIC_KEY_INVALID");
  const privateKey = createPrivateKey({
    key: { kty: "EC", crv: "P-256", d: keys.privateKey, x: base64UrlEncode(publicKey.subarray(1, 33)), y: base64UrlEncode(publicKey.subarray(33, 65)) },
    format: "jwk",
  });
  const header = base64UrlEncode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = base64UrlEncode(Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: nowSeconds + 12 * 60 * 60, sub: keys.subject })));
  const unsigned = `${header}.${claims}`;
  const signature = sign("sha256", Buffer.from(unsigned), { key: privateKey, dsaEncoding: "ieee-p1363" });
  return `vapid t=${unsigned}.${base64UrlEncode(signature)}, k=${keys.publicKey}`;
}

/** Encrypts the payload for one subscription (RFC 8291, single record). */
export function encryptPushPayload(
  payload: Uint8Array,
  subscription: { p256dh: string; auth: string },
  fixed?: { salt?: Buffer; ecdh?: ReturnType<typeof createECDH> },
): Buffer {
  const userAgentPublic = base64UrlDecode(subscription.p256dh);
  const authSecret = base64UrlDecode(subscription.auth);
  if (userAgentPublic.length !== 65 || authSecret.length < 16) throw new Error("PUSH_SUBSCRIPTION_KEYS_INVALID");
  if (payload.length > 3800) throw new Error("PUSH_PAYLOAD_TOO_LARGE");

  const ecdh = fixed?.ecdh ?? createECDH("prime256v1");
  if (!fixed?.ecdh) ecdh.generateKeys();
  const serverPublic = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(userAgentPublic);
  const salt = fixed?.salt ?? randomBytes(16);

  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), userAgentPublic, serverPublic]);
  const ikm = hmac(hmac(authSecret, sharedSecret), Buffer.concat([keyInfo, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const contentKey = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01", "binary")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01", "binary")).subarray(0, 12);

  const cipher = createCipheriv("aes-128-gcm", contentKey, nonce);
  const ciphertext = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);

  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096, 0);
  return Buffer.concat([salt, recordSize, Buffer.from([serverPublic.length]), serverPublic, ciphertext]);
}

export type PushSendResult = { ok: true } | { ok: false; status: number; gone: boolean };

/** Sends one encrypted push message. `gone` means the subscription no longer exists and should be deleted. */
export async function sendWebPush(
  subscription: PushSubscriptionKeys,
  payload: object,
  keys: VapidKeys,
  options: { ttlSeconds?: number; urgency?: PushUrgency; timeoutMs?: number } = {},
): Promise<PushSendResult> {
  if (!isAllowedPushEndpoint(subscription.endpoint)) return { ok: false, status: 0, gone: true };
  const body = encryptPushPayload(Buffer.from(JSON.stringify(payload)), subscription);
  const response = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: vapidAuthorization(subscription.endpoint, keys),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(options.ttlSeconds ?? 24 * 60 * 60),
      Urgency: options.urgency ?? "normal",
    },
    body: new Uint8Array(body),
    redirect: "error",
    signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
  });
  if (response.status >= 200 && response.status < 300) return { ok: true };
  return { ok: false, status: response.status, gone: response.status === 404 || response.status === 410 };
}
