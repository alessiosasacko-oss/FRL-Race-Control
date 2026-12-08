"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginWithPasswordAction, type AccountFormState } from "@/lib/auth/password-actions";
import { AuthLabel, AuthMessage, AuthSubmit, PasswordInput, authInputClass } from "./AuthFields";

const initial: AccountFormState = { status: "idle", message: "" };

/** E-mail + password. Field names and autocomplete values let Apple Passwords fill in and save the login. */
export default function PasswordLoginForm({ callbackUrl = "/dashboard" }: { callbackUrl?: string }) {
  const [state, action] = useActionState(loginWithPasswordAction, initial);
  return (
    <form action={action} className="space-y-4" aria-label="Mit E-Mail und Passwort anmelden">
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <AuthMessage state={state} />
      <div>
        <AuthLabel htmlFor="login-email">E-Mail</AuthLabel>
        <input
          id="login-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          maxLength={320}
          placeholder="name@beispiel.de"
          className={authInputClass}
        />
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <label htmlFor="login-password" className="text-sm font-semibold text-slate-200">Passwort</label>
          <Link href="/login/passwort-vergessen" className="inline-flex min-h-11 items-center text-sm text-slate-400 underline-offset-2 hover:text-white hover:underline">
            Passwort vergessen?
          </Link>
        </div>
        <PasswordInput id="login-password" name="password" autoComplete="current-password" label="Passwort" />
      </div>
      <AuthSubmit pendingText="Melde an …">Anmelden</AuthSubmit>
    </form>
  );
}
