import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { getPrismaClient } from "@/lib/db/prisma";

const PREFIX = "frlr_";

export function hashRecorderKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

/** New key for a device; the plain key is returned once and only its hash is stored. */
export async function createRecorderKey(userId: number, label: string): Promise<{ id: number; key: string }> {
  const key = `${PREFIX}${randomBytes(24).toString("base64url")}`;
  const created = await getPrismaClient().recorderKey.create({
    data: { userId, label: label.trim().slice(0, 60) || "Recorder", tokenHash: hashRecorderKey(key), tokenPrefix: key.slice(0, 12) },
    select: { id: true },
  });
  return { id: created.id, key };
}

export type RecorderCaller = {
  keyId: number;
  userId: number;
  label: string;
  displayName: string;
  driverName: string | null;
};

/** The key from `Authorization: Bearer frlr_…`; null when missing, unknown or revoked. */
export async function recorderCaller(request: Request): Promise<RecorderCaller | null> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(frlr_[A-Za-z0-9_-]{20,64})$/.exec(header.trim());
  if (!match) return null;
  const key = await getPrismaClient().recorderKey.findUnique({
    where: { tokenHash: hashRecorderKey(match[1]) },
    select: {
      id: true, label: true, revokedAt: true, userId: true,
      user: { select: { discordGlobalName: true, discordUsername: true, driver: { select: { name: true } } } },
    },
  });
  if (!key || key.revokedAt) return null;
  await getPrismaClient().recorderKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
  return {
    keyId: key.id,
    userId: key.userId,
    label: key.label,
    displayName: key.user.driver?.name ?? key.user.discordGlobalName ?? key.user.discordUsername ?? "FRL",
    driverName: key.user.driver?.name ?? null,
  };
}
