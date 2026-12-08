"use client";

import { useActionState } from "react";
import { requestPasswordResetAction, type AccountFormState } from "@/lib/auth/password-actions";
import { AuthLabel, AuthMessage, AuthSubmit, authInputClass } from "./AuthFields";

const initial: AccountFormState = { status: "idle", message: "" };

export default function ForgotPasswordForm() {
  const [state, action] = useActionState(requestPasswordResetAction, initial);
  return (
    <form action={action} className="space-y-4">
      <AuthMessage state={state} />
      {state.status === "success" ? null : (
        <>
          <div>
            <AuthLabel htmlFor="reset-email">E-Mail deines Kontos</AuthLabel>
            <input id="reset-email" name="email" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required maxLength={320} placeholder="name@beispiel.de" className={authInputClass} />
          </div>
          <AuthSubmit pendingText="Sende Link …">Link schicken</AuthSubmit>
        </>
      )}
    </form>
  );
}
