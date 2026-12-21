"use server";

import { revalidatePath } from "next/cache";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { createRecorderKey } from "./keys";

const MAX_ACTIVE_KEYS = 5;

export type CreateKeyResult = { status: "success"; key: string; label: string } | { status: "error"; message: string };

/** New recorder key for one device of the signed-in user (shown once). */
export async function createRecorderKeyAction(label: string): Promise<CreateKeyResult> {
  const user = await requirePermission(Permission.ViewRaceControl);
  const name = typeof label === "string" ? label.trim().slice(0, 60) : "";
  const active = await getPrismaClient().recorderKey.count({ where: { userId: user.id, revokedAt: null } });
  if (active >= MAX_ACTIVE_KEYS) return { status: "error", message: `Höchstens ${MAX_ACTIVE_KEYS} aktive Schlüssel – bitte erst einen alten sperren.` };
  const created = await createRecorderKey(user.id, name || "Recorder");
  revalidatePath("/recorder");
  return { status: "success", key: created.key, label: name || "Recorder" };
}

/** Blocks a key of the signed-in user; the device can no longer send. */
export async function revokeRecorderKeyAction(keyId: number): Promise<{ status: "success" | "error"; message: string }> {
  const user = await requirePermission(Permission.ViewRaceControl);
  const id = Number(keyId);
  if (!Number.isInteger(id) || id <= 0) return { status: "error", message: "Ungültiger Schlüssel." };
  const updated = await getPrismaClient().recorderKey.updateMany({ where: { id, userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
  revalidatePath("/recorder");
  return updated.count ? { status: "success", message: "Schlüssel gesperrt." } : { status: "error", message: "Schlüssel nicht gefunden." };
}
