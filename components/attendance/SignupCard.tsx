import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import CountryFlag from "@/components/ui/CountryFlag";
import { getOpenSignupPrompt } from "@/lib/attendance/queries";
import SignupButtons from "./SignupButtons";

const when = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });

/** Start page: the open sign-up right at the top until the driver answered. */
export default async function SignupCard({ userId, className = "" }: { userId: number; className?: string }) {
  const prompt = await getOpenSignupPrompt(userId).catch(() => null);
  if (!prompt) return null;
  return (
    <section className={`surface-panel min-w-0 border-[var(--color-primary)]/60 p-4 sm:p-5 ${className}`} aria-labelledby="start-anmeldung">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[var(--color-primary)]/15 text-[var(--color-primary)]">
          <CalendarCheck size={22} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-[var(--color-text-muted)]">Anmeldung offen · {prompt.leagueCode}{prompt.teamName ? ` · ${prompt.teamName}` : ""}</p>
          <h2 id="start-anmeldung" className="mt-0.5 flex items-center gap-2 text-lg font-black leading-tight">
            <CountryFlag countryCode={prompt.countryCode} size="sm" />
            R{prompt.round} {prompt.trackName} – bist du dabei?
          </h2>
          <p className="text-sm text-[var(--color-text-muted)]">{when.format(new Date(prompt.scheduledAt))} Uhr</p>
        </div>
      </div>
      <div className="mt-3">
        <SignupButtons scheduleId={prompt.scheduleId} status="NO_RESPONSE" reason={null} phase="open" opensAt={prompt.scheduledAt} />
      </div>
      {prompt.teamId ? (
        <Link href={`/teamchannel/${prompt.teamId}`} className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-[var(--color-primary)]">
          Wer ist noch dabei? Zum Team-Channel
        </Link>
      ) : null}
    </section>
  );
}
