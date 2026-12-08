"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Eye, EyeOff, KeyRound, Loader2, Mail } from "lucide-react";
import { changePasswordAction, requestEmailChangeAction, type AccountFormState } from "@/lib/auth/password-actions";
import { linkTwitchAccount } from "@/lib/auth/actions";
import { unlinkTwitchAction } from "@/lib/twitch/link-actions";
import { TwitchGlyph } from "@/components/auth/TwitchLoginButton";

const initial: AccountFormState = { status: "idle", message: "" };

function Message({ state }: { state: AccountFormState }) {
  if (!state.message) return null;
  return (
    <p role={state.status === "error" ? "alert" : "status"} className={`rounded-xl border px-3.5 py-2.5 text-sm leading-6 ${state.status === "error" ? "border-red-500/40 bg-red-500/10 text-red-100" : "border-emerald-400/40 bg-emerald-500/10 text-emerald-100"}`}>
      {state.message}
    </p>
  );
}

function Submit({ children, pendingText }: { children: React.ReactNode; pendingText: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="wizard-primary-button min-h-11 w-full justify-center px-5 sm:w-auto disabled:opacity-60">
      {pending ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}
      {pending ? pendingText : children}
    </button>
  );
}

function Secret({ id, name, label, autoComplete }: { id: string; name: string; label: string; autoComplete: "current-password" | "new-password" }) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-slate-200">{label}</label>
      <div className="relative">
        <input id={id} name={name} type={visible ? "text" : "password"} autoComplete={autoComplete} autoCapitalize="none" autoCorrect="off" spellCheck={false} required maxLength={128} minLength={autoComplete === "new-password" ? 8 : undefined} className="form-control min-h-11 w-full pr-12 text-base" />
        <button type="button" onClick={() => setVisible((value) => !value)} aria-label={visible ? `${label} verbergen` : `${label} anzeigen`} aria-pressed={visible} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400 hover:text-white">
          {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

/** Settings → Anmeldung: e-mail address and password for signing in without Discord. */
export type TwitchLinkInfo = { available: boolean; linked: boolean; channel: string | null; justLinked: boolean };

export default function LoginSecurityPanel({ email, hasPassword, passwordUpdatedAt, mailReady, twitch }: {
  email: string | null;
  hasPassword: boolean;
  passwordUpdatedAt: string | null;
  mailReady: boolean;
  twitch: TwitchLinkInfo;
}) {
  const [passwordState, passwordAction] = useActionState(changePasswordAction, initial);
  const [emailState, emailAction] = useActionState(requestEmailChangeAction, initial);
  const passwordForm = useRef<HTMLFormElement>(null);
  const passwordSet = hasPassword || passwordState.status === "success";

  // Empty the password fields after saving (Apple Passwords has already offered to save them).
  useEffect(() => {
    if (passwordState.status === "success") passwordForm.current?.reset();
  }, [passwordState]);

  const updated = passwordUpdatedAt ? new Date(passwordUpdatedAt).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : null;

  return (
    <section id="anmeldung" aria-labelledby="anmeldung-title" className="master-card scroll-mt-24">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-blue-500/15 p-3 text-blue-300"><KeyRound size={22} aria-hidden="true" /></span>
        <div className="min-w-0">
          <h2 id="anmeldung-title" className="text-xl font-semibold text-white">Anmeldung</h2>
          <p className="mt-1 text-sm text-slate-400">
            {passwordSet
              ? `Du kannst dich mit Discord oder mit ${email ?? "deiner E-Mail"} und Passwort anmelden.`
              : "Leg ein Passwort fest, dann kannst du dich auch ohne Discord mit E-Mail und Passwort anmelden."}
          </p>
        </div>
      </div>
      {!mailReady ? (
        <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-100">
          Der E-Mail-Versand ist noch nicht eingerichtet: Passwort festlegen geht, aber Bestätigungs-Mails, „Passwort vergessen“ und E-Mail ändern funktionieren erst danach.
        </p>
      ) : null}

      {twitch.available ? <TwitchLinkBox twitch={twitch} /> : null}

      <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-2">
        <form ref={passwordForm} action={passwordAction} className="min-w-0 space-y-4 rounded-xl border border-slate-800 bg-slate-950/30 p-4">
          <div>
            <h3 className="font-semibold text-white">{passwordSet ? "Passwort ändern" : "Passwort festlegen"}</h3>
            <p className="mt-1 text-xs leading-5 text-slate-400">
              {updated ? `Zuletzt geändert am ${updated}. ` : ""}Mindestens 8 Zeichen. Auf iPhone, iPad und Mac schlägt „Passwörter“ ein sicheres Passwort vor und speichert es.
            </p>
          </div>
          {/* Hidden account name, so Apple Passwords saves the password for the right login. */}
          <input type="email" name="username" autoComplete="username" value={email ?? ""} readOnly hidden />
          <Message state={passwordState} />
          {email ? (
            <>
              {passwordSet && hasPassword ? <Secret id="pw-current" name="current" label="Aktuelles Passwort" autoComplete="current-password" /> : null}
              <Secret id="pw-new" name="password" label="Neues Passwort" autoComplete="new-password" />
              <Secret id="pw-confirm" name="confirm" label="Neues Passwort wiederholen" autoComplete="new-password" />
              <Submit pendingText="Speichere …">{hasPassword ? "Passwort ändern" : "Passwort festlegen"}</Submit>
            </>
          ) : (
            <p className="text-sm text-slate-300">Hinterlege zuerst rechts eine E-Mail-Adresse – mit ihr meldest du dich später an.</p>
          )}
        </form>

        <form action={emailAction} className="min-w-0 space-y-4 rounded-xl border border-slate-800 bg-slate-950/30 p-4">
          <div>
            <h3 className="flex items-center gap-2 font-semibold text-white"><Mail size={16} aria-hidden="true" /> {email ? "E-Mail ändern" : "E-Mail hinterlegen"}</h3>
            <p className="mt-1 break-all text-xs leading-5 text-slate-400">Aktuell: {email ?? "keine E-Mail hinterlegt"}</p>
          </div>
          <Message state={emailState} />
          <div>
            <label htmlFor="email-new" className="mb-1.5 block text-sm font-semibold text-slate-200">Neue E-Mail-Adresse</label>
            <input id="email-new" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} required maxLength={320} placeholder="name@beispiel.de" className="form-control min-h-11 w-full text-base" />
          </div>
          {hasPassword ? <Secret id="email-current" name="current" label="Dein Passwort zur Bestätigung" autoComplete="current-password" /> : null}
          <p className="text-xs leading-5 text-slate-400">Wir schicken einen Link an die neue Adresse. Erst wenn du ihn öffnest, wird sie übernommen.</p>
          <Submit pendingText="Sende Link …">Bestätigungslink schicken</Submit>
        </form>
      </div>
    </section>
  );
}

function TwitchLinkBox({ twitch }: { twitch: TwitchLinkInfo }) {
  return (
    <div className="mt-6 flex min-w-0 flex-col gap-3 rounded-xl border border-[#9146FF]/35 bg-[#9146FF]/10 p-4 sm:flex-row sm:items-center">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#9146FF] text-white"><TwitchGlyph /></span>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold text-white">Twitch</h3>
        <p className="mt-0.5 text-sm leading-6 text-slate-300">
          {twitch.linked
            ? `Verbunden${twitch.channel ? ` mit twitch.tv/${twitch.channel}` : ""}. Du kannst dich mit Twitch anmelden, und dein Kanal steht bestätigt auf der Live-Seite.`
            : "Verbinde Twitch: Dann meldest du dich auch mit Twitch an, und dein Kanal kommt automatisch und bestätigt auf die Live-Seite."}
        </p>
        {twitch.justLinked && twitch.linked ? <p role="status" className="mt-1 text-sm font-semibold text-emerald-300">Twitch ist jetzt verbunden.</p> : null}
      </div>
      {twitch.linked ? (
        <form action={unlinkTwitchAction}>
          <button type="submit" className="wizard-secondary-button min-h-11 w-full justify-center px-4 sm:w-auto">Trennen</button>
        </form>
      ) : (
        <form action={linkTwitchAccount}>
          <button type="submit" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#9146FF] px-4 text-sm font-bold text-white hover:bg-[#772CE8] sm:w-auto">
            <TwitchGlyph className="size-4" /> Twitch verbinden
          </button>
        </form>
      )}
    </div>
  );
}
