import Image from "next/image";
import Link from "next/link";
import ThemeSurface from "@/components/design/ThemeSurface";
import { getResolvedTheme } from "@/lib/design/queries";
import DiscordLoginButton from "./DiscordLoginButton";
import PasswordLoginForm from "./PasswordLoginForm";
import TwitchLoginButton from "./TwitchLoginButton";
import { twitchSignInConfigured } from "@/lib/twitch/account-link";

/**
 * Start / sign-in page: one screen, one action. The five start lights go on one
 * after another and out again ("lights out") – then the sign-in button lights up.
 */
function loginErrorText(error: string): string {
  if (error === "twitch-nicht-verknuepft") {
    return "Dieser Twitch-Account ist noch mit keinem Konto verbunden. Melde dich einmal mit Discord an und verbinde Twitch unter Einstellungen → Anmeldung.";
  }
  if (error === "OAuthAccountNotLinked") return "Dieser Twitch- oder Discord-Account gehört schon zu einem anderen Konto.";
  if (error === "konto-gesperrt") return "Mit diesem Konto ist keine Anmeldung möglich. Melde dich beim Race Control.";
  return "Die Anmeldung wurde nicht abgeschlossen. Versuch es bitte noch einmal.";
}

export default async function LoginScreen({ callbackUrl, error, privacyDeclined, passwordChanged }: { callbackUrl?: string; error?: string; privacyDeclined?: boolean; passwordChanged?: boolean }) {
  const theme = await getResolvedTheme();
  const twitch = twitchSignInConfigured();
  return (
    <ThemeSurface config={theme.config} mode={theme.mode} scope="LOGIN">
      <main className="login-screen relative isolate flex min-h-[100svh] flex-col overflow-hidden px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 text-white sm:px-8">
        {/* Track surface: dark asphalt with the racing line in league blue. */}
        <div aria-hidden="true" className="login-track pointer-events-none absolute inset-0 -z-10" />

        <header className="mx-auto flex w-full max-w-5xl items-center gap-3">
          <Image src="/images/frl-logo.png" alt="" width={44} height={44} className="size-11 rounded-lg" priority />
          <div className="leading-tight">
            <p className="text-base font-black italic tracking-[-0.01em]">FRL Race Control</p>
            <p className="text-xs text-slate-400">F1 Realistic League</p>
          </div>
        </header>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10 lg:max-w-5xl lg:flex-row lg:items-center lg:justify-between lg:gap-16">
          <section className="lg:max-w-xl">
            {/* The start gantry: the one moving element on the page. */}
            <div className="login-gantry inline-flex gap-2.5 rounded-2xl border border-white/10 bg-black/60 p-3 sm:gap-3 sm:p-3.5" role="img" aria-label="Startampel">
              {[0, 1, 2, 3, 4].map((light) => (
                <span key={light} className="login-light" style={{ "--light": light } as React.CSSProperties} />
              ))}
            </div>

            <h1 className="mt-8 text-[clamp(3.25rem,15vw,6.5rem)] font-black italic leading-[0.88] tracking-[-0.035em]">
              Lights out.
            </h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-slate-300">
              Ergebnisse, WM-Stand, Teams und Finanzen der FRL – an einem Ort. Anmelden geht mit Discord, Twitch oder mit E-Mail und Passwort.
            </p>
          </section>

          <section className="mt-10 w-full lg:mt-0 lg:max-w-sm">
            <div className="login-cta rounded-3xl border border-white/10 bg-[#0c0e14]/85 p-5 sm:p-6">
              {error ? (
                <p role="alert" className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm leading-6 text-red-100">
                  {loginErrorText(error)}
                </p>
              ) : null}
              {privacyDeclined ? (
                <p role="status" className="mb-4 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm leading-6 text-slate-200">
                  Du wurdest abgemeldet, weil du der Datenschutzerklärung nicht zugestimmt hast. Du kannst dich jederzeit wieder anmelden.
                </p>
              ) : null}
              {passwordChanged ? (
                <p role="status" className="mb-4 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-3 text-sm leading-6 text-emerald-100">
                  Dein neues Passwort ist gespeichert. Melde dich jetzt damit an.
                </p>
              ) : null}
              <DiscordLoginButton callbackUrl={callbackUrl} />
              {twitch ? <TwitchLoginButton callbackUrl={callbackUrl} /> : null}
              <div className="my-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500" aria-hidden="true">
                <span className="h-px flex-1 bg-white/10" />
                oder mit E-Mail
                <span className="h-px flex-1 bg-white/10" />
              </div>
              <PasswordLoginForm callbackUrl={callbackUrl} />
              <p className="mt-4 text-sm leading-6 text-slate-400">
                Für Mitglieder des FRL-Discords. Twitch und E-Mail gehen, sobald du dich einmal mit Discord angemeldet und sie in den Einstellungen eingerichtet hast.
              </p>
            </div>
            <p className="mt-4 text-center text-xs leading-5 text-slate-500 lg:text-left">
              Du bleibst 30 Tage angemeldet. Welche Discord-Daten wir nutzen, steht in der{" "}
              <Link href="/datenschutz" className="text-slate-300 underline underline-offset-2 hover:text-white">
                Datenschutzerklärung
              </Link>
              .{" "}
              <Link href="/impressum" className="text-slate-300 underline underline-offset-2 hover:text-white">
                Impressum
              </Link>
            </p>
          </section>
        </div>

        <footer aria-hidden="true" className="login-watermark pointer-events-none absolute -bottom-[0.14em] -right-[0.06em] -z-10 select-none font-black italic leading-none tracking-[-0.06em] text-white/[0.03]">
          FRL
        </footer>
      </main>
    </ThemeSurface>
  );
}
