"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { signOut } from "@/auth";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { PRIVACY_COOKIE, PRIVACY_VERSION, privacyCookieValue } from "./policy";

/** Back to the page the consent screen was shown on (same origin only). */
async function returnPath(): Promise<string> {
  const referer = (await headers()).get("referer");
  if (!referer) return "/dashboard";
  try {
    const url = new URL(referer);
    const path = `${url.pathname}${url.search}`;
    return path.startsWith("/") && !path.startsWith("//") && !path.startsWith("/login") ? path : "/dashboard";
  } catch {
    return "/dashboard";
  }
}

export async function acceptPrivacyPolicy(formData: FormData): Promise<void> {
  const user = await requireAuthenticatedUser();
  // The checkbox is required in the form; without it nothing is stored.
  if (formData.get("confirm") !== "on") redirect(await returnPath());

  await getPrismaClient().user.update({
    where: { id: user.id },
    data: { privacyAcceptedAt: new Date(), privacyVersion: PRIVACY_VERSION },
  });

  (await cookies()).set(PRIVACY_COOKIE, privacyCookieValue(user.id), {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });

  redirect(await returnPath());
}

export async function declinePrivacyPolicy(): Promise<void> {
  await signOut({ redirectTo: "/login?privacy=declined" });
}
