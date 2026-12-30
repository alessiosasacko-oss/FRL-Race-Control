"use server";

import { getCurrentUser } from "@/lib/auth/session";
import { touchPresence } from "./presence";

/** Heartbeat from the open app (about once a minute). Never redirects. */
export async function pingPresenceAction(): Promise<void> {
  const user = await getCurrentUser().catch(() => null);
  if (!user) return;
  await touchPresence(user.id).catch(() => undefined);
}
