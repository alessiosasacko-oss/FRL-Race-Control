import Link from "next/link";
import type { CSSProperties } from "react";
import { CalendarDays, EyeOff, Flag, Trophy } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import CountryFlag from "@/components/ui/CountryFlag";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import {
  leagueAccentColor,
  leagueShortLabel,
} from "@/lib/championship/league-colors";
import { getPrismaClient } from "@/lib/db/prisma";
import { publicRaceTrack } from "@/lib/races/visibility";
import RemakeResults from "@/components/remake/RemakeResults";
import { getAppDesign } from "@/lib/design/app-design-server";
import { getRemakeResultEvents } from "@/lib/remake/results";

type AccentStyle = CSSProperties & Record<`--${string}`, string>;

export default async function ResultsPage() {
  await requirePermission(Permission.ViewChampionship);
  if ((await getAppDesign()) === "remake") {
    const events = await getRemakeResultEvents();
    return (
      <AppLayout>
        <div className="page-stack">
          <RemakeResults events={events} />
          {events.length ? null : <EmptyState icon={<Trophy size={22} />} title="Noch keine Ergebnisse" description="Sobald eine Klassifikation veröffentlicht wurde, erscheint sie hier." />}
        </div>
      </AppLayout>
    );
  }
  const sessions = await getPrismaClient().raceResultSession.findMany({
    where: { publicationStatus: "PUBLISHED" },
    orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
    take: 120,
    select: {
      id: true, session: true, leagueId: true, publishedAt: true,
      league: { select: { code: true, name: true, color: true } },
      race: { select: {
        id: true, name: true, circuit: true, countryCode: true, round: true,
        scheduledAt: true, timezone: true, mystery: true,
        season: { select: { name: true } },
      } },
      results: { orderBy: [{ finalPosition: { sort: "asc", nulls: "last" } }, { position: "asc" }], take: 1, select: { driver: { select: { name: true, flag: true } } } },
    },
  });

  // One row per event; every league with a published classification gets a chip.
  const events = new Map<number, typeof sessions>();
  for (const session of sessions) {
    events.set(session.race.id, [...(events.get(session.race.id) ?? []), session]);
  }
  const rows = [...events.values()].slice(0, 24);

  return (
    <AppLayout>
      <div className="page-stack page-accent-results">
        <PageHeader title="Ergebnisse" subtitle="Alle veröffentlichten Klassifikationen – pro Rennwochenende mit jeder Liga, die schon gefahren ist." eyebrow="Official classification" icon={Trophy} />
        {rows.length ? (
          <section className="tower min-w-0" aria-label="Veröffentlichte Rennwochenenden">
            {rows.map((event) => {
              const first = event[0];
              const track = publicRaceTrack(first.race);
              const leagues = [...new Map(event.map((item) => [item.leagueId, item])).values()]
                .sort((left, right) => left.league.code.localeCompare(right.league.code, "de-DE", { numeric: true }));
              return (
                <article key={first.race.id} className="relative grid min-w-0 gap-3 border-b border-[color-mix(in_srgb,var(--color-border)_70%,transparent)] px-4 py-4 last:border-b-0 sm:px-5 lg:grid-cols-[4.5rem_minmax(14rem,1.3fr)_minmax(16rem,1.4fr)_9rem] lg:items-center lg:gap-5">
                  <span className="flex items-center gap-3 lg:block">
                    <span className="pos-badge !h-10 !w-14 !text-lg">R{String(first.race.round).padStart(2, "0")}</span>
                    <span className="text-xs font-semibold uppercase tracking-[0.1em] text-slate-500 lg:hidden">{first.race.season.name}</span>
                  </span>
                  <span className="min-w-0">
                    <span className="hidden text-[0.65rem] font-bold uppercase tracking-[0.16em] text-slate-500 lg:block">{first.race.season.name}</span>
                    <span className="mt-0.5 flex items-center gap-2">
                      {track.revealed && track.countryCode ? <CountryFlag countryCode={track.countryCode} size="sm" /> : <EyeOff className="shrink-0 text-amber-300" size={16} />}
                      <span className="truncate text-lg font-black uppercase leading-tight text-white">{track.name}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-sm text-slate-500">{track.circuit ?? "Mystery Track"}</span>
                  </span>
                  <span className="flex min-w-0 flex-wrap gap-1.5" aria-label="Ligen">
                    {leagues.map((item, index) => {
                      const winner = event.find((candidate) => candidate.leagueId === item.leagueId && candidate.session === "RACE")?.results[0]?.driver;
                      return (
                        <Link
                          key={item.leagueId}
                          href={`/results/${first.race.id}?leagueId=${item.leagueId}`}
                          title={winner ? `${item.league.name} · Sieger ${winner.name}` : item.league.name}
                          className="league-chip !min-h-11 !px-3 !text-xs"
                          style={{ "--chip-color": leagueAccentColor(item.league, index) } as AccentStyle}
                        >
                          {leagueShortLabel(item.league.code)}
                          {winner ? (
                            <span className="hidden max-w-28 truncate font-semibold normal-case tracking-normal text-slate-400 sm:inline">
                              <Flag size={12} className="mr-1 inline text-amber-300" aria-hidden="true" />
                              {winner.name}
                            </span>
                          ) : null}
                        </Link>
                      );
                    })}
                  </span>
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-slate-500 lg:justify-end">
                    <CalendarDays size={14} />
                    {new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone: first.race.timezone }).format(first.race.scheduledAt)}
                  </span>
                </article>
              );
            })}
          </section>
        ) : <EmptyState icon={<Trophy size={22} />} title="Noch keine Ergebnisse" description="Sobald eine Klassifikation veröffentlicht wurde, erscheint sie hier." />}
      </div>
    </AppLayout>
  );
}
