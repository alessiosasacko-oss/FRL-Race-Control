"use client";

import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { signInWithTwitch } from "@/lib/auth/actions";

export function TwitchGlyph({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`${className} shrink-0 fill-current`}>
      <path d="M4.3 3 3 6.4v13.1h4.5V22h2.5l2.5-2.5h3.7l4.9-4.9V3H4.3Zm15.2 10.8-2.8 2.8h-4.5l-2.4 2.4v-2.4H6V4.8h13.5v9ZM16.7 7.6V12h-1.8V7.6h1.8Zm-4.9 0V12H10V7.6h1.8Z" />
    </svg>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex min-h-12 w-full items-center justify-center gap-3 rounded-2xl bg-[#9146FF] px-6 text-base font-bold text-white transition hover:bg-[#772CE8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white disabled:cursor-wait disabled:opacity-80"
    >
      {pending ? <Loader2 size={20} className="animate-spin" aria-hidden="true" /> : <TwitchGlyph />}
      {pending ? "Verbinde mit Twitch …" : "Mit Twitch anmelden"}
    </button>
  );
}

/** For accounts that connected Twitch in Einstellungen → Anmeldung. */
export default function TwitchLoginButton({ callbackUrl = "/dashboard" }: { callbackUrl?: string }) {
  return (
    <form action={signInWithTwitch} className="mt-3">
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <SubmitButton />
    </form>
  );
}
