"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import type { AccountFormState } from "@/lib/auth/password-actions";

// 16 px text: iOS does not zoom into the field.
export const authInputClass =
  "block min-h-12 w-full rounded-xl border border-white/15 bg-black/40 px-4 text-base text-white placeholder:text-slate-500 transition focus:border-[#5865F2] focus:outline-none focus:ring-2 focus:ring-[#5865F2]/40";

export function AuthLabel({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold text-slate-200">{children}</label>;
}

/** Password input with show/hide; `autoComplete` tells Apple Passwords whether to fill or to suggest a new one. */
export function PasswordInput({ id, name, autoComplete, label, describedBy }: {
  id: string;
  name: string;
  autoComplete: "current-password" | "new-password";
  label: string;
  describedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
        minLength={autoComplete === "new-password" ? 8 : undefined}
        maxLength={128}
        aria-describedby={describedBy}
        className={`${authInputClass} pr-12`}
      />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        aria-label={visible ? `${label} verbergen` : `${label} anzeigen`}
        aria-pressed={visible}
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-slate-400 hover:text-white"
      >
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}

export function AuthSubmit({ children, pendingText }: { children: React.ReactNode; pendingText: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-white px-5 text-base font-bold text-[#0c0e14] transition hover:bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white disabled:cursor-wait disabled:opacity-70"
    >
      {pending ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : null}
      {pending ? pendingText : children}
    </button>
  );
}

export function AuthMessage({ state }: { state: AccountFormState }) {
  if (!state.message) return null;
  return (
    <p
      role={state.status === "error" ? "alert" : "status"}
      className={`rounded-xl border px-4 py-3 text-sm leading-6 ${
        state.status === "error" ? "border-red-500/40 bg-red-500/10 text-red-100" : "border-emerald-400/40 bg-emerald-500/10 text-emerald-100"
      }`}
    >
      {state.message}
    </p>
  );
}
