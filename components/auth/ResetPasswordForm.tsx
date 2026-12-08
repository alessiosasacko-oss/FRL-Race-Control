"use client";

import { useActionState } from "react";
import { resetPasswordAction, type AccountFormState } from "@/lib/auth/password-actions";
import { AuthLabel, AuthMessage, AuthSubmit, PasswordInput } from "./AuthFields";

const initial: AccountFormState = { status: "idle", message: "" };

export default function ResetPasswordForm({ token, email }: { token: string; email: string | null }) {
  const [state, action] = useActionState(resetPasswordAction, initial);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {/* Tells Apple Passwords which account the new password belongs to. */}
      <input type="email" name="username" autoComplete="username" value={email ?? ""} readOnly hidden />
      <AuthMessage state={state} />
      <div>
        <AuthLabel htmlFor="reset-password">Neues Passwort</AuthLabel>
        <PasswordInput id="reset-password" name="password" autoComplete="new-password" label="Neues Passwort" describedBy="reset-rules" />
        <p id="reset-rules" className="mt-1.5 text-xs leading-5 text-slate-400">Mindestens 8 Zeichen. Das iPhone kann dir ein sicheres Passwort vorschlagen und speichern.</p>
      </div>
      <div>
        <AuthLabel htmlFor="reset-confirm">Neues Passwort wiederholen</AuthLabel>
        <PasswordInput id="reset-confirm" name="confirm" autoComplete="new-password" label="Wiederholung" />
      </div>
      <AuthSubmit pendingText="Speichere …">Passwort speichern</AuthSubmit>
    </form>
  );
}
