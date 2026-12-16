import { CalendarCheck, Check, CircleHelp, X } from "lucide-react";
import SignupButtons from "@/components/attendance/SignupButtons";
import AppLayout from "@/components/layout/AppLayout";
import CountryFlag from "@/components/ui/CountryFlag";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import { getDriverSignups } from "@/lib/attendance/queries";
import { signupOpen } from "@/lib/attendance/view";
import { requireAuthenticatedUser } from "@/lib/auth/session";

export const metadata = { title: "Rennanmeldung" };

const when = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });

const chip = {
  REGISTERED: { label: "Du bist dabei", icon: Check, className: "bg-emerald-500/15 text-emerald-200" },
  DECLINED: { label: "Abgesagt", icon: X, className: "bg-rose-500/15 text-rose-200" },
  NO_RESPONSE: { label: "Noch keine Antwort", icon: CircleHelp, className: "bg-amber-500/15 text-amber-200" },
} as const;

/** Drivers say for each race whether they are in – their team principal sees it right away. */
export default async function SignupPage() {
  const user = await requireAuthenticatedUser();
  const { driver, assignment, races } = await getDriverSignups(user.id);

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader
          title="Rennanmeldung"
          eyebrow={assignment ? `${assignment.leagueCode}${assignment.teamName ? ` · ${assignment.teamName}` : ""}${assignment.reserve ? " · Reserve" : ""}` : "Anmeldung"}
          subtitle="Sag für jedes Rennen, ob du dabei bist. Dein Teamchef sieht es sofort. Ändern kannst du es bis zum Rennstart."
          icon={CalendarCheck}
        />

        {!driver ? (
          <EmptyState title="Kein Fahrerprofil" description="Dein Konto ist noch keinem Fahrer zugeordnet. Melde dich bei der Rennleitung." />
        ) : !assignment ? (
          <EmptyState title="Kein Cockpit in dieser Saison" description="Du bist in der aktuellen Saison keinem Team und keiner Liga zugeordnet." />
        ) : races.length === 0 ? (
          <EmptyState title="Keine anstehenden Rennen" description="Sobald der Kalender für deine Liga steht, kannst du dich hier anmelden." />
        ) : (
          <ol className="grid gap-3 lg:grid-cols-2">
            {races.map((race, index) => {
              const status = chip[race.status];
              const Icon = status.icon;
              return (
                <li key={race.scheduleId} className={`surface-panel min-w-0 p-4 ${index === 0 ? "border-[var(--color-primary)]/60" : ""}`}>
                  <div className="flex items-start gap-3">
                    <CountryFlag countryCode={race.countryCode} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[var(--color-text-muted)]">
                        {index === 0 ? "Nächstes Rennen · " : ""}R{race.round} · {race.leagueCode}
                      </p>
                      <h2 className="truncate text-lg font-black">{race.trackName}</h2>
                      <p className="text-sm text-[var(--color-text-muted)]">{when.format(new Date(race.scheduledAt))} Uhr</p>
                    </div>
                    <span className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-black ${status.className}`}>
                      <Icon size={13} aria-hidden="true" />
                      {status.label}
                    </span>
                  </div>
                  {race.status === "DECLINED" && race.reason ? <p className="mt-2 text-xs text-[var(--color-text-muted)]">Grund: {race.reason}</p> : null}
                  <div className="mt-3">
                    <SignupButtons scheduleId={race.scheduleId} status={race.status} reason={race.reason} open={signupOpen(race.scheduledAt)} />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </AppLayout>
  );
}
