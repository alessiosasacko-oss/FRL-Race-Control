import assert from "node:assert/strict";
import { createDecipheriv, createECDH, createHmac, createPublicKey, verify } from "node:crypto";
import test from "node:test";
import { base64UrlDecode, base64UrlEncode, encryptPushPayload, isAllowedPushEndpoint, vapidAuthorization } from "./web-push";

const hmac = (key: Buffer, data: Buffer) => createHmac("sha256", key).update(data).digest();

// Decrypts like a phone/browser would (RFC 8291 receiver side).
function decryptAsUserAgent(body: Buffer, userAgent: ReturnType<typeof createECDH>, authSecret: Buffer): string {
  const salt = body.subarray(0, 16);
  const idLength = body[20];
  const serverPublic = body.subarray(21, 21 + idLength);
  const ciphertext = body.subarray(21 + idLength);
  const shared = userAgent.computeSecret(serverPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), userAgent.getPublicKey(), serverPublic]);
  const ikm = hmac(hmac(authSecret, shared), Buffer.concat([keyInfo, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const key = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01", "binary")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01", "binary")).subarray(0, 12);
  const decipher = createDecipheriv("aes-128-gcm", key, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const plain = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);
  assert.equal(plain[plain.length - 1], 2, "last record delimiter");
  return plain.subarray(0, plain.length - 1).toString("utf8");
}

test("matches the official RFC 8291 example byte for byte", () => {
  const server = createECDH("prime256v1");
  server.setPrivateKey(base64UrlDecode("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"));
  const body = encryptPushPayload(Buffer.from("When I grow up, I want to be a watermelon"), {
    p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    auth: "BTBZMqHH6r4Tts7J_aSIgg",
  }, { salt: base64UrlDecode("DGv6ra1nlYgDCS1FRnbzlw"), ecdh: server });
  assert.equal(
    base64UrlEncode(body),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

test("a phone can decrypt our message (round trip with fresh keys)", () => {
  const phone = createECDH("prime256v1");
  phone.generateKeys();
  const auth = Buffer.from("0123456789abcdef");
  const payload = JSON.stringify({ title: "Ergebnis F2 Runde 3 ist online", body: "Tippe hier für die Tabelle", url: "/results" });
  const body = encryptPushPayload(Buffer.from(payload), { p256dh: base64UrlEncode(phone.getPublicKey()), auth: base64UrlEncode(auth) });
  assert.equal(decryptAsUserAgent(body, phone, auth), payload);
});

test("VAPID header is a valid ES256 token for the push service", () => {
  const server = createECDH("prime256v1");
  server.generateKeys();
  const keys = { publicKey: base64UrlEncode(server.getPublicKey()), privateKey: base64UrlEncode(server.getPrivateKey()), subject: "mailto:race-control@frl.example" };
  const header = vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", keys, 1_800_000_000);
  const match = header.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/);
  assert.ok(match);
  const [, head, claims, signature, k] = match;
  assert.equal(k, keys.publicKey);
  assert.deepEqual(JSON.parse(base64UrlDecode(claims).toString()), { aud: "https://fcm.googleapis.com", exp: 1_800_000_000 + 43_200, sub: "mailto:race-control@frl.example" });
  const publicKey = createPublicKey({ key: { kty: "EC", crv: "P-256", x: base64UrlEncode(server.getPublicKey().subarray(1, 33)), y: base64UrlEncode(server.getPublicKey().subarray(33)) }, format: "jwk" });
  assert.ok(verify("sha256", Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, base64UrlDecode(signature)));
});

test("only real browser push services are contacted", () => {
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/x"), true);
  assert.equal(isAllowedPushEndpoint("https://web.push.apple.com/QG9"), true);
  assert.equal(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x"), true);
  assert.equal(isAllowedPushEndpoint("https://wns2-db5p.notify.windows.com/w/?token=x"), true);
  assert.equal(isAllowedPushEndpoint("http://fcm.googleapis.com/x"), false);
  assert.equal(isAllowedPushEndpoint("https://evil.example/fcm.googleapis.com"), false);
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com.evil.example/x"), false);
  assert.equal(isAllowedPushEndpoint("https://localhost/x"), false);
  assert.equal(isAllowedPushEndpoint("https://fcm.googleapis.com:8443/x"), false);
});
