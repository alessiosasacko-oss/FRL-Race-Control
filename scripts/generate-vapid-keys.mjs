// Erzeugt die Schlüssel für Push-Benachrichtigungen und den Cron-Schlüssel (einmalig ausführen):
//   node scripts/generate-vapid-keys.mjs
// Die Ausgabe in Vercel unter Settings → Environment Variables eintragen. Nicht ins Git committen.
import { generateKeyPairSync, randomBytes } from "node:crypto";

const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = privateKey.export({ format: "jwk" });
const toBuffer = (value) => Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64");
const toBase64Url = (buffer) => buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const publicKey = toBase64Url(Buffer.concat([Buffer.from([4]), toBuffer(jwk.x), toBuffer(jwk.y)]));

console.log("\nIn Vercel eintragen (Production):\n");
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${jwk.d}`);
console.log("VAPID_SUBJECT=mailto:deine-mail@beispiel.de");
console.log(`CRON_SECRET=${randomBytes(32).toString("hex")}\n`);
