import Link from "next/link";
import { ArrowRightLeft, BadgeEuro, FilePen, Handshake, Info, Landmark, ChartLine, Wallet } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getFinanceArchiveCarryOver, getFinanceArchiveEntries, listFinanceArchiveSeasons } from "@/lib/archive/finance";
import { buildFinanceSeasonView, formatEuroFull, formatEuroShort, type FinanceEvent } from "@/lib/archive/finance-view";
import { getPrismaClient } from "@/lib/db/prisma";

export const metadata = { title: "Finanzarchiv" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const dateFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

function day(iso: string | null): string {
  return iso ? dateFormat.format(new Date(`${iso}T00:00:00.000Z`)) : "";
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function tone(value: number): string {
  return value > 0 ? "text-emerald-300" : value < 0 ? "text-rose-300" : "text-[var(--color-text-muted)]";
}

async function teamColors(): Promise<Record<string, string>> {
  try {
    const rows = await getPrismaClient().teamOrganization.findMany({ select: { name: true, color: true } });
    return Object.fromEntries(rows.map((row) => [row.name, row.color]));
  } catch {
    return {};
  }
}

function TeamDot({ color }: { color?: string }) {
  return <span aria-hidden="true" className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: color ?? "var(--color-border)" }} />;
}

function EventTeamList({ event, teams, colors }: { event: FinanceEvent; teams: string[]; colors: Record<string, string> }) {
  const leagues = Object.keys(event.leagues).sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
  return (
    <div className="mt-2 grid gap-1">
      {teams.filter((team) => team in event.totals).map((team) => (
        <div key={team} className="flex min-h-8 items-center gap-2 text-sm">
          <TeamDot color={colors[team]} />
          <span className="min-w-0 flex-1 truncate">{team}</span>
          <span className={`shrink-0 font-bold tabular-nums ${tone(event.totals[team])}`}>{formatEuroShort(event.totals[team], true)}</span>
        </div>
      ))}
      {leagues.length ? (
        <details className="mt-1 rounded-lg border border-[var(--color-border)] px-3 py-1">
          <summary className="min-h-11 cursor-pointer content-center text-sm font-bold">Je Liga ({leagues.join(", ")})</summary>
          <div className="grid gap-3 pb-2">
            {leagues.map((league) => (
              <div key={league}>
                <p className="text-xs font-black text-[var(--color-text-muted)]">{league}</p>
                {teams.filter((team) => team in event.leagues[league]).map((team) => (
                  <div key={team} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{team}</span>
                    <span className={`shrink-0 tabular-nums ${tone(event.leagues[league][team])}`}>{formatEuroShort(event.leagues[league][team], true)}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </details>
      ) : null}
      {event.notes.length ? <p className="text-xs text-[var(--color-text-muted)]">{event.notes.join(" · ")}</p> : null}
    </div>
  );
}

export default async function FinanceArchivePage({ searchParams }: Props) {
  await requirePermission(Permission.ViewFinance);
  const params = await searchParams;
  const seasons = await listFinanceArchiveSeasons();

  if (seasons.length === 0) {
    return (
      <AppLayout>
        <div className="page-stack">
          <PageHeader title="Finanzarchiv" eyebrow="Frühere Saisons" icon={Landmark} backHref="/saisonarchiv" backLabel="Zum Saisonarchiv" />
          <EmptyState title="Noch keine früheren Finanzen" description="Sobald alte Kontostände, Sponsoren und Transfers eingetragen sind, findest du sie hier." />
        </div>
      </AppLayout>
    );
  }

  const requested = Number(first(params.saison));
  const season = seasons.find((entry) => entry.season === requested)?.season ?? seasons.at(-1)!.season;
  const [entries, colors, carry] = await Promise.all([getFinanceArchiveEntries(season), teamColors(), getFinanceArchiveCarryOver(season).catch(() => null)]);
  const view = buildFinanceSeasonView(entries);
  // Finances are carried over: the season starts with the last balance of the previous season.
  if (carry) {
    view.checkpoints.unshift({ title: `Übertrag aus Saison ${carry.season}`, date: carry.date, values: carry.values });
    for (const team of Object.keys(carry.values)) if (!view.teams.includes(team)) view.teams.push(team);
  }
  const finalCheckpoint = view.checkpoints.at(-1);
  const maxAbs = finalCheckpoint ? Math.max(1, ...Object.values(finalCheckpoint.values).map((value) => Math.abs(value))) : 1;
  const richest = finalCheckpoint ? view.teams.find((team) => team in finalCheckpoint.values) : undefined;
  const eventTeams = view.teams.filter((team) => view.events.some((event) => team in event.totals));

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader
          title="Finanzarchiv"
          eyebrow="Frühere Saisons"
          subtitle="Kontostände, Gewinn/Verlust je Rennen, Sponsoren, Transfers und Marktwerte vergangener Saisons."
          icon={Landmark}
          backHref="/saisonarchiv"
          backLabel="Zum Saisonarchiv"
        />

        <nav aria-label="Saison wählen" className="scroll-strip -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {seasons.map((entry) => {
            const active = entry.season === season;
            return (
              <Link
                key={entry.season}
                href={`/finanzarchiv?saison=${entry.season}`}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 shrink-0 items-center rounded-xl border px-4 text-sm font-black transition ${active ? "border-[var(--color-primary)] bg-[var(--color-primary)]/15 text-[var(--color-text)]" : "border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"}`}
              >
                Saison {entry.season}
              </Link>
            );
          })}
        </nav>

        <section className="surface-panel min-w-0 p-4 sm:p-5">
          <h2 className="text-xl font-black">Saison {season}</h2>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            {view.teams.length} Teams · {view.events.length} Abrechnungen{view.transfers.length ? ` · ${view.transfers.length} Transfers` : ""}
            {finalCheckpoint ? ` · letzter Stand: ${finalCheckpoint.title}${finalCheckpoint.date ? ` (${day(finalCheckpoint.date)})` : ""}` : ""}
          </p>
          {carry ? (
            <p className="mt-2 text-sm text-[var(--color-text-muted)]">Start mit dem Übertrag aus Saison {carry.season} ({carry.title}).</p>
          ) : null}
          {richest && finalCheckpoint ? (
            <p className="mt-3 inline-flex flex-wrap items-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-2 text-sm font-bold text-emerald-200">
              <Wallet size={16} aria-hidden="true" /> Höchster Kontostand: {richest} · {formatEuroShort(finalCheckpoint.values[richest])}
            </p>
          ) : null}
        </section>

        {finalCheckpoint ? (
          <section className="min-w-0" aria-labelledby="kontostaende">
            <h3 id="kontostaende" className="mb-3 flex items-center gap-2 text-lg font-black"><Wallet size={18} aria-hidden="true" /> Kontostände {finalCheckpoint.title}</h3>
            <ol className="surface-panel divide-y divide-[var(--color-border)]">
              {view.teams.filter((team) => team in finalCheckpoint.values).map((team, index) => {
                const value = finalCheckpoint.values[team];
                return (
                  <li key={team} className="grid min-h-12 grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2">
                    <span className="text-right text-sm font-black text-[var(--color-text-muted)]">{index + 1}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-2"><TeamDot color={colors[team]} /><span className="truncate font-bold">{team}</span></span>
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-800">
                        <span className={`block h-full rounded-full ${value < 0 ? "bg-rose-500" : "bg-emerald-500"}`} style={{ width: `${Math.max(2, (Math.abs(value) / maxAbs) * 100)}%` }} />
                      </span>
                    </span>
                    <span className={`text-right font-black tabular-nums ${value < 0 ? "text-rose-300" : ""}`} title={formatEuroFull(value)}>{formatEuroShort(value)}</span>
                  </li>
                );
              })}
            </ol>

            {view.checkpoints.length > 1 ? (
              <>
                {/* Phone and tablet: earlier checkpoints as collapsible lists */}
                <div className="mt-3 grid gap-2 lg:hidden">
                  {view.checkpoints.slice(0, -1).reverse().map((checkpoint) => (
                    <details key={checkpoint.title} className="surface-panel px-3">
                      <summary className="min-h-11 cursor-pointer content-center text-sm font-bold">{checkpoint.title}{checkpoint.date ? <span className="font-normal text-[var(--color-text-muted)]"> · {day(checkpoint.date)}</span> : null}</summary>
                      <div className="grid gap-1 pb-3">
                        {view.teams.filter((team) => team in checkpoint.values).map((team) => (
                          <div key={team} className="flex items-center gap-2 text-sm"><TeamDot color={colors[team]} /><span className="min-w-0 flex-1 truncate">{team}</span><span className={`tabular-nums ${checkpoint.values[team] < 0 ? "text-rose-300" : ""}`}>{formatEuroShort(checkpoint.values[team])}</span></div>
                        ))}
                      </div>
                    </details>
                  ))}
                </div>
                {/* Desktop: all checkpoints side by side */}
                <div className="surface-panel mt-3 hidden overflow-x-auto lg:block">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-[var(--color-text-muted)]">
                      <tr>
                        <th className="sticky left-0 bg-[var(--color-card)] px-4 py-3">Team</th>
                        {view.checkpoints.map((checkpoint) => <th key={checkpoint.title} className="whitespace-nowrap px-3 py-3 text-right">{checkpoint.title}</th>)}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border)]">
                      {view.teams.map((team) => (
                        <tr key={team}>
                          <td className="sticky left-0 whitespace-nowrap bg-[var(--color-card)] px-4 py-2 font-bold"><span className="flex items-center gap-2"><TeamDot color={colors[team]} />{team}</span></td>
                          {view.checkpoints.map((checkpoint) => {
                            const value = checkpoint.values[team];
                            return <td key={checkpoint.title} className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${value !== undefined && value < 0 ? "text-rose-300" : ""}`}>{value === undefined ? "–" : formatEuroShort(value)}</td>;
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </section>
        ) : null}

        {view.events.length ? (
          <section className="min-w-0" aria-labelledby="bilanz">
            <h3 id="bilanz" className="mb-3 flex items-center gap-2 text-lg font-black"><ChartLine size={18} aria-hidden="true" /> Gewinn / Verlust je Abrechnung</h3>

            {/* Phone and tablet: one card per race / settlement */}
            <div className="grid gap-2 lg:hidden">
              {view.events.map((event) => (
                <details key={event.title} className="surface-panel px-3">
                  <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-bold">
                    <span className="min-w-0 truncate">{event.title}</span>
                    {event.date ? <span className="shrink-0 text-xs font-normal text-[var(--color-text-muted)]">{day(event.date)}</span> : null}
                  </summary>
                  <div className="pb-3"><EventTeamList event={event} teams={view.teams} colors={colors} /></div>
                </details>
              ))}
              <div className="surface-panel p-3">
                <p className="text-sm font-black">Saison gesamt</p>
                <div className="mt-2 grid gap-1">
                  {eventTeams.map((team) => (
                    <div key={team} className="flex items-center gap-2 text-sm"><TeamDot color={colors[team]} /><span className="min-w-0 flex-1 truncate">{team}</span><span className={`font-black tabular-nums ${tone(view.seasonTotals[team] ?? 0)}`}>{formatEuroShort(view.seasonTotals[team] ?? 0, true)}</span></div>
                  ))}
                </div>
              </div>
            </div>

            {/* Desktop: settlements × teams */}
            <div className="surface-panel hidden overflow-x-auto lg:block">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-[var(--color-text-muted)]">
                  <tr>
                    <th className="sticky left-0 bg-[var(--color-card)] px-4 py-3">Abrechnung</th>
                    {eventTeams.map((team) => <th key={team} className="whitespace-nowrap px-3 py-3 text-right"><span className="inline-flex items-center gap-1.5"><TeamDot color={colors[team]} />{team}</span></th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {view.events.map((event) => (
                    <tr key={event.title}>
                      <td className="sticky left-0 max-w-56 bg-[var(--color-card)] px-4 py-2">
                        <span className="block truncate font-bold" title={event.notes.join(" · ") || undefined}>{event.title}</span>
                        {event.date ? <span className="block text-xs text-[var(--color-text-muted)]">{day(event.date)}</span> : null}
                      </td>
                      {eventTeams.map((team) => {
                        const value = event.totals[team];
                        return <td key={team} className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${value === undefined ? "text-[var(--color-text-muted)]" : tone(value)}`} title={value === undefined ? undefined : formatEuroFull(value, true)}>{value === undefined ? "–" : formatEuroShort(value, true)}</td>;
                      })}
                    </tr>
                  ))}
                  <tr className="bg-slate-900/40">
                    <td className="sticky left-0 bg-[var(--color-card)] px-4 py-2.5 font-black">Saison gesamt</td>
                    {eventTeams.map((team) => <td key={team} className={`whitespace-nowrap px-3 py-2.5 text-right font-black tabular-nums ${tone(view.seasonTotals[team] ?? 0)}`}>{formatEuroShort(view.seasonTotals[team] ?? 0, true)}</td>)}
                  </tr>
                </tbody>
              </table>
              {view.events.some((event) => Object.keys(event.leagues).length) ? <p className="px-4 pb-3 text-xs text-[var(--color-text-muted)]">Aufteilung je Liga: in der Handy-Ansicht oder unten bei der jeweiligen Abrechnung.</p> : null}
            </div>
            {view.events.some((event) => Object.keys(event.leagues).length) ? (
              <div className="mt-3 hidden gap-2 lg:grid lg:grid-cols-2 xl:grid-cols-3">
                {view.events.filter((event) => Object.keys(event.leagues).length).map((event) => (
                  <details key={event.title} className="surface-panel px-3">
                    <summary className="min-h-11 cursor-pointer content-center text-sm font-bold">{event.title} je Liga</summary>
                    <div className="pb-3"><EventTeamList event={event} teams={view.teams} colors={colors} /></div>
                  </details>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        {view.sponsors.length ? (
          <section className="min-w-0" aria-labelledby="sponsoren">
            <h3 id="sponsoren" className="mb-3 flex items-center gap-2 text-lg font-black"><Handshake size={18} aria-hidden="true" /> Sponsoren der Teams</h3>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {view.sponsors.map((team) => (
                <article key={team.team} className="surface-panel min-w-0 p-3">
                  <p className="flex items-center gap-2 font-black"><TeamDot color={colors[team.team]} />{team.team}</p>
                  <dl className="mt-2 grid gap-2 text-sm">
                    {team.main.map((sponsor) => (
                      <div key={`m-${sponsor.name}`} className="min-w-0">
                        <dt className="text-xs font-bold text-amber-200">Hauptsponsor</dt>
                        <dd className="min-w-0"><span className="font-bold">{sponsor.name}</span>{sponsor.amount !== null ? <span className="text-[var(--color-text-muted)]"> · {formatEuroShort(sponsor.amount)}</span> : null}{sponsor.detail ? <span className="block text-xs text-[var(--color-text-muted)]">{sponsor.detail}</span> : null}</dd>
                      </div>
                    ))}
                    {team.secondary.length ? (
                      <div className="min-w-0">
                        <dt className="text-xs font-bold text-[var(--color-text-muted)]">Nebensponsoren</dt>
                        {team.secondary.map((sponsor) => (
                          <dd key={`n-${sponsor.name}`} className="min-w-0"><span className="font-bold">{sponsor.name}</span>{sponsor.amount !== null ? <span className="text-[var(--color-text-muted)]"> · {formatEuroShort(sponsor.amount)}</span> : null}{sponsor.detail ? <span className="block text-xs text-[var(--color-text-muted)]">{sponsor.detail}</span> : null}</dd>
                        ))}
                      </div>
                    ) : null}
                  </dl>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {view.transfers.length ? (
          <section className="min-w-0" aria-labelledby="transfers">
            <h3 id="transfers" className="mb-3 flex items-center gap-2 text-lg font-black"><ArrowRightLeft size={18} aria-hidden="true" /> Transfers</h3>
            <ul className="surface-panel divide-y divide-[var(--color-border)]">
              {view.transfers.map((transfer) => (
                <li key={transfer.id} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="font-bold">{transfer.driver}</span>{transfer.league ? <span className="text-[var(--color-text-muted)]"> · {transfer.league}</span> : null}
                    <span className="block text-xs text-[var(--color-text-muted)]">{[transfer.detail ? `von ${transfer.detail}` : null, transfer.team ? `zu ${transfer.team}` : null, transfer.title || null, day(transfer.date) || null].filter(Boolean).join(" · ")}</span>
                  </span>
                  {transfer.amount !== null ? <span className="shrink-0 font-black tabular-nums">{formatEuroShort(transfer.amount)}</span> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {view.marketValues.length ? (
          <section className="min-w-0" aria-labelledby="marktwerte">
            <h3 id="marktwerte" className="mb-3 flex items-center gap-2 text-lg font-black"><BadgeEuro size={18} aria-hidden="true" /> Marktwerte</h3>
            <div className="grid gap-2 lg:grid-cols-2">
              {view.marketValues.map((group) => (
                <details key={group.league} className="surface-panel px-3">
                  <summary className="min-h-11 cursor-pointer content-center text-sm font-bold">{group.league} · {group.entries.length} Fahrer</summary>
                  <ol className="grid gap-1 pb-3">
                    {group.entries.map((entry) => (
                      <li key={entry.id} className="flex items-center gap-2 text-sm">
                        <span className="min-w-0 flex-1 truncate">{entry.driver}{entry.team ? <span className="text-[var(--color-text-muted)]"> · {entry.team}</span> : null}</span>
                        <span className="shrink-0 font-bold tabular-nums">{entry.amount !== null ? formatEuroShort(entry.amount) : entry.detail ?? "–"}</span>
                      </li>
                    ))}
                  </ol>
                </details>
              ))}
            </div>
          </section>
        ) : null}

        {view.contracts.length ? (
          <section className="min-w-0" aria-labelledby="vertraege">
            <h3 id="vertraege" className="mb-3 flex items-center gap-2 text-lg font-black"><FilePen size={18} aria-hidden="true" /> Verträge</h3>
            <div className="grid gap-2 lg:grid-cols-2">
              {view.contracts.map((group) => (
                <details key={group.team} className="surface-panel px-3">
                  <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-bold"><TeamDot color={colors[group.team]} />{group.team} · {group.entries.length}</summary>
                  <ul className="grid gap-2 pb-3">
                    {group.entries.map((entry) => (
                      <li key={entry.id} className="text-sm">
                        <span className="font-bold">{entry.driver}</span>{entry.league ? <span className="text-[var(--color-text-muted)]"> · {entry.league}</span> : null}{entry.amount !== null ? <span className="text-[var(--color-text-muted)]"> · {formatEuroShort(entry.amount)}</span> : null}
                        {entry.title || entry.detail ? <span className="block break-words text-xs text-[var(--color-text-muted)]">{[entry.title, entry.detail].filter(Boolean).join(" · ")}</span> : null}
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </section>
        ) : null}

        {view.catalog.length ? (
          <details className="surface-panel min-w-0 px-3">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-bold"><Handshake size={16} aria-hidden="true" /> Sponsorenliste der Saison ({view.catalog.length})</summary>
            <ul className="grid gap-1 pb-3 sm:grid-cols-2">
              {view.catalog.map((sponsor, index) => (
                <li key={`${sponsor.tier}-${sponsor.name}-${index}`} className="min-w-0 text-sm">
                  <span className="font-bold">{sponsor.name}</span> <span className="text-xs text-[var(--color-text-muted)]">({sponsor.tier})</span>
                  <span className="block text-xs text-[var(--color-text-muted)]">{[sponsor.amount !== null ? formatEuroShort(sponsor.amount) : null, sponsor.detail].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        {view.infos.length ? (
          <section className="min-w-0" aria-labelledby="infos">
            <h3 id="infos" className="mb-3 flex items-center gap-2 text-lg font-black"><Info size={18} aria-hidden="true" /> Weitere Infos</h3>
            <ul className="surface-panel divide-y divide-[var(--color-border)]">
              {view.infos.map((entry) => (
                <li key={entry.id} className="px-3 py-2 text-sm">
                  <span className="font-bold">{entry.title}</span>{entry.team ? <span className="text-[var(--color-text-muted)]"> · {entry.team}</span> : null}{entry.amount !== null ? <span className={`ml-1 tabular-nums ${tone(entry.amount)}`}>{formatEuroShort(entry.amount, true)}</span> : null}
                  {entry.detail ? <span className="block break-words text-xs text-[var(--color-text-muted)]">{entry.detail}</span> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </AppLayout>
  );
}
