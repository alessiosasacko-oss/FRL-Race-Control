"use server";

import { z } from "zod";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { getVapidKeys, pushToUser } from "./delivery";
import { isAllowedPushEndpoint } from "./web-push";

export type PushActionResult = { ok: boolean; message: string };

const base64Url = /^[A-Za-z0-9_-]+$/;
const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000).refine(isAllowedPushEndpoint, "Unbekannter Push-Dienst."),
  p256dh: z.string().min(80).max(200).regex(base64Url),
  auth: z.string().min(16).max(100).regex(base64Url),
  userAgent: z.string().max(300).optional(),
});

/** Registers this device for push messages of the signed-in user. */
export async function savePushSubscriptionAction(input: unknown): Promise<PushActionResult> {
  const user = await requireAuthenticatedUser();
  if (!getVapidKeys()) return { ok: false, message: "Push ist auf dem Server noch nicht eingerichtet." };
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Dieses Gerät konnte nicht angemeldet werden." };
  const data = { userId: user.id, p256dh: parsed.data.p256dh, auth: parsed.data.auth, userAgent: parsed.data.userAgent?.slice(0, 300) ?? null, failureCount: 0 };
  // The same device may have belonged to someone else before – it always belongs to whoever is signed in now.
  await getPrismaClient().pushSubscription.upsert({
    where: { endpoint: parsed.data.endpoint },
    create: { endpoint: parsed.data.endpoint, ...data },
    update: data,
  });
  return { ok: true, message: "Push-Benachrichtigungen sind auf diesem Gerät aktiv." };
}

export async function removePushSubscriptionAction(endpoint: unknown): Promise<PushActionResult> {
  const user = await requireAuthenticatedUser();
  if (typeof endpoint !== "string" || endpoint.length > 1000) return { ok: false, message: "Gerät nicht gefunden." };
  await getPrismaClient().pushSubscription.deleteMany({ where: { endpoint, userId: user.id } });
  return { ok: true, message: "Push-Benachrichtigungen sind auf diesem Gerät aus." };
}

export async function sendTestPushAction(): Promise<PushActionResult> {
  const user = await requireAuthenticatedUser();
  const result = await pushToUser(user.id, {
    title: "FRL Race Control",
    body: `Hey ${user.displayName}, Push-Benachrichtigungen funktionieren! 🏁`,
    url: "/notifications",
    tag: "frl-test",
  });
  if (result.sent > 0) return { ok: true, message: `Test gesendet an ${result.sent} Gerät(e). Schau auf dein Handy.` };
  return { ok: false, message: result.failed > 0 ? "Senden fehlgeschlagen – bitte Push auf diesem Gerät neu aktivieren." : "Für dich ist noch kein Gerät angemeldet." };
}
