"use server";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";

/** Removes the Twitch sign-in. The channel stays on the profile, but no longer counts as confirmed. */
export async function unlinkTwitchAction(): Promise<void> {
  const actor = await requireAuthenticatedUser();
  const prisma = getPrismaClient();
  await prisma.$transaction([
    prisma.account.deleteMany({ where: { userId: actor.id, provider: "twitch" } }),
    prisma.driver.updateMany({ where: { userId: actor.id }, data: { twitchVerifiedAt: null } }),
  ]);
  revalidatePath("/settings");
  revalidatePath("/profile");
  revalidatePath("/live");
}
