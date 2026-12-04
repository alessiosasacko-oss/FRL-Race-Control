import Image from "next/image";
import Link from "next/link";
import { Ban, Eye, KeyRound } from "lucide-react";
import { acceptPrivacyPolicy, declinePrivacyPolicy } from "@/lib/privacy/actions";
import PrivacyPolicyContent from "./PrivacyPolicyContent";

type PrivacyConsentScreenProps = {
  displayName: string;
};

const summary = [
  {
    icon: KeyRound,
    title: "Was wir von Discord bekommen",
    text: "Discord-ID, Name, Profilbild und E-Mail – dazu deine Rollen und deinen Namen auf dem FRL-Server.",
  },
  {
    icon: Eye,
    title: "Wofür",
    text: "Für die Anmeldung, deine Rechte in der App und dein Fahrerprofil mit Ergebnissen und Statistiken.",
  },
  {
    icon: Ban,
    title: "Was nicht",
    text: "Keine Nachrichten, keine Freundesliste, kein Tracking, keine Werbung. Wir verkaufen nichts weiter.",
  },
] as const;

/** Shown once after login (and after each policy update) before the app opens. */
export default function PrivacyConsentScreen({ displayName }: PrivacyConsentScreenProps) {
  const firstName = displayName.trim().split(/\s+/)[0] ?? "";

  return (
    <main className="relative flex min-h-[100svh] flex-col items-center px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-8 text-white sm:px-8 sm:pt-14">
      <div className="w-full max-w-2xl">
        <div className="flex items-center gap-3">
          <Image src="/images/frl-logo.png" alt="" width={44} height={44} className="h-9 w-auto" priority />
          <span className="text-sm font-bold text-slate-300">FRL Race Control</span>
        </div>

        <h1 className="mt-8 text-[clamp(2rem,8vw,3rem)] font-black leading-[1.02] tracking-[-0.02em]">
          {firstName ? `${firstName}, kurz zum Datenschutz` : "Kurz zum Datenschutz"}
        </h1>
        <p className="mt-3 max-w-xl text-base leading-7 text-slate-300">
          Bevor du loslegst: Die App nutzt Daten aus deinem Discord-Konto. Hier steht, welche und wofür. Ohne deine
          Zustimmung können wir dich nicht anmelden.
        </p>

        <ul className="mt-7 grid gap-3 sm:grid-cols-3">
          {summary.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.title} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <Icon size={20} className="text-[var(--color-primary)]" />
                <p className="mt-3 text-sm font-bold text-white">{item.title}</p>
                <p className="mt-1 text-sm leading-6 text-slate-400">{item.text}</p>
              </li>
            );
          })}
        </ul>

        <details className="group mt-5 rounded-2xl border border-white/10 bg-black/20">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm font-bold text-white [&::-webkit-details-marker]:hidden">
            Ganze Datenschutzerklärung lesen
            <span aria-hidden="true" className="text-slate-400 transition group-open:rotate-45">
              +
            </span>
          </summary>
          <div className="max-h-[50svh] overflow-y-auto border-t border-white/10 px-4 py-5">
            <PrivacyPolicyContent />
          </div>
        </details>

        <form action={acceptPrivacyPolicy} className="mt-6 rounded-2xl border border-white/10 bg-[var(--color-card)] p-4 sm:p-5">
          <label className="flex cursor-pointer gap-3 text-sm leading-6 text-slate-200">
            <input
              type="checkbox"
              name="confirm"
              required
              className="mt-1 size-5 shrink-0 accent-[var(--color-primary)]"
            />
            <span>
              Ich habe die{" "}
              <Link href="/datenschutz" target="_blank" className="font-semibold text-white underline underline-offset-2">
                Datenschutzerklärung
              </Link>{" "}
              gelesen und bin einverstanden, dass meine Discord-Daten wie beschrieben verarbeitet werden.
            </span>
          </label>
          <button
            type="submit"
            className="mt-4 flex min-h-13 w-full items-center justify-center rounded-xl bg-[var(--color-primary)] px-5 py-3.5 text-base font-bold text-white transition hover:brightness-110"
          >
            Zustimmen und weiter
          </button>
        </form>

        <form action={declinePrivacyPolicy} className="mt-3 text-center">
          <button type="submit" className="min-h-11 px-3 text-sm font-semibold text-slate-400 underline-offset-2 transition hover:text-white hover:underline">
            Ablehnen und abmelden
          </button>
        </form>
      </div>
    </main>
  );
}
