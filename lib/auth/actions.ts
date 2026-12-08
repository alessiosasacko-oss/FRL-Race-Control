"use server";

import { signIn, signOut } from "@/auth";

function safeRedirectPath(value: FormDataEntryValue | null): string {
  if (
    typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//")
  ) {
    return value;
  }

  return "/dashboard";
}

export async function signInWithDiscord(formData: FormData): Promise<void> {
  await signIn("discord", {
    redirectTo: safeRedirectPath(formData.get("callbackUrl")),
  });
}

export async function signOutCurrentUser(): Promise<void> {
  await signOut({ redirectTo: "/" });
}

export async function reconnectDiscordAccount(): Promise<void> {
  await signIn(
    "discord",
    { redirectTo: "/settings" },
    { prompt: "consent" },
  );
}

export async function signInWithTwitch(formData: FormData): Promise<void> {
  await signIn("twitch", {
    redirectTo: safeRedirectPath(formData.get("callbackUrl")),
  });
}

/** Signed in already: Auth.js links the Twitch account to this user. */
export async function linkTwitchAccount(): Promise<void> {
  await signIn("twitch", { redirectTo: "/settings?twitch=verbunden#anmeldung" });
}
