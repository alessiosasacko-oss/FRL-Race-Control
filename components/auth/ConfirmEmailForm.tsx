"use client";

import Link from "next/link";
import { useActionState } from "react";
import { confirmEmailChangeAction, type AccountFormState } from "@/lib/auth/password-actions";
import { AuthMessage, AuthSubmit } from "./AuthFields";

const initial: AccountFormState = { status: "idle", message: "" };

/** A button instead of confirming on page load: mail scanners open links, they don't press buttons. */
export default function ConfirmEmailForm({ token, newEmail }: { token: string; newEmail: string }) {
  const [state, action] = useActionState(confirmEmailChangeAction, initial);
  if (state.status === "success") {
    return (
      <div className="space-y-4">
        <AuthMessage state={state} />
        <Link href="/settings#anmeldung" className="flex min-h-12 w-full items-center justify-center rounded-xl bg-white px-5 text-base font-bold text-[#0c0e14] hover:bg-slate-200">
          Zu den Einstellungen
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <AuthMessage state={state} />
      <p className="text-sm leading-6 text-slate-300">Neue Adresse: <span className="break-all font-semibold text-white">{newEmail}</span></p>
      <AuthSubmit pendingText="Bestätige …">E-Mail-Adresse bestätigen</AuthSubmit>
    </form>
  );
}
