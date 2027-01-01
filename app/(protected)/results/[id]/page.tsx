import Link from "next/link";
import type { CSSProperties } from "react";
import { EyeOff, Flag, Medal, Timer, Trophy } from "lucide-react";
import { notFound } from "next/navigation";
import AppLayout from "@/components/layout/AppLayout";
import ResultMediaPanel from "@/components/championship/ResultMediaPanel";
import { getGlobalWeekendState } from "@/lib/graphics/global-team-graphic";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import SectionHeader from "@/components/ui/SectionHeader";
import CountryFlag from "@/components/ui/CountryFlag";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import TeamLogo from "@/components/teams/TeamLogo";
import { resultSessionLabels, resultStatusLabels } from "@/domain";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import {
  leagueAccentColor,
  leagueShortLabel,
} from "@/lib/championship/league-colors";
import { getRaceResults } from "@/lib/championship/queries";
import { getPrismaClient } from "@/lib/db/prisma";
import { entityIdSchema } from "@/lib/master-data/schemas";
import { getAppDesign } from "@/lib/design/app-design-server";
import { leagueChipStyle } from "@/components/remake/LeagueBadge";
import { paintColor, podiumColor, teamWash } from "@/lib/design/team-paint";

type ResultPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type ResultData = NonNullable<Awaited<ReturnType<typeof getRaceResults>>>;
type SessionResult = ResultData["sessions"][number]["results"][number];

function duration(value: number | null): string {
  if (value === null) return "–";
  const seconds = value / 1000;
  if (seconds < 60) return `${seconds.toFixed(3)} s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${(seconds % 60).toFixed(3).padStart(6, "0")}`;
}

/** Qualifying: gaps from the lap times (the stored gaps only keep the order there). */
function withQualifyingGaps(session: ResultData["sessions"][number]): ResultData["sessions"][number] {
  if (session.session !== "QUALIFYING") return session;
  const times = session.results.map((result) => result.qualifyingTimeMs).filter((time): time is number => time !== null && time > 0);
  if (!times.length) return session;
  const pole = Math.min(...times);
  const results = session.results.map((result, index) => {
    const time = result.qualifyingTimeMs;
    if (time === null || time <= 0) return result;
    const before = index > 0 ? session.results[index - 1].qualifyingTimeMs : null;
    return { ...result, gapToWinnerMs: time - pole, gapToPreviousMs: before && before > 0 ? Math.max(0, time - before) : null };
  });
  return { ...session, results };
}

export default async function ResultPage({
  params,
  searchParams,
}: ResultPageProps) {
  const user = await requirePermission(Permission.ViewChampionship);
  const canManageResults = hasPermission(user.roles, Permission.ManageResults);
  const parsedId = entityIdSchema.safeParse((await params).id);
  if (!parsedId.success) notFound();

  const query = await searchParams;
  const rawLeagueId = query.leagueId;
  const parsedLeagueId = entityIdSchema.safeParse(
    Array.isArray(rawLeagueId) ? rawLeagueId[0] : rawLeagueId,
  );
  const data = await getRaceResults(
    parsedId.data,
    parsedLeagueId.success ? parsedLeagueId.data : undefined,
  );
  if (!data) notFound();
  const remake = (await getAppDesign()) === "remake";
  const publishedLeagues = await getPrismaClient().raceResultSession.findMany({
    where: { raceId: data.race.id, publicationStatus: "PUBLISHED" },
    distinct: ["leagueId"],
    orderBy: { leagueId: "asc" },
    select: { league: { select: { id: true, code: true, name: true, color: true } } },
  });
  const media = canManageResults
    ? await Promise.all([
        getGlobalWeekendState(data.race.id),
        getPrismaClient().systemAuditLog.findMany({
          where: { action: "RESULT_MEDIA_DISCORD_POSTED", entityType: "Race", entityId: data.race.id },
          orderBy: { createdAt: "desc" },
          take: 60,
          select: { createdAt: true, metadata: true },
        }),
      ])
    : null;
  const lastPosted = (predicate: (metadata: Record<string, unknown>) => boolean) =>
    media?.[1].find((entry) => predicate((entry.metadata ?? {}) as Record<string, unknown>))?.createdAt.toISOString() ?? null;
  // The race matters most: it opens first, sprint and qualifying are one tap away.
  const tabOrder: string[] = ["RACE", "SPRINT", "QUALIFYING"];
  const orderedSessions = [...data.sessions].sort((left, right) => tabOrder.indexOf(left.session) - tabOrder.indexOf(right.session));
  const rawSession = Array.isArray(query.session) ? query.session[0] : query.session;
  const activeSession = orderedSessions.find((session) => session.session === rawSession) ?? orderedSessions[0] ?? null;
  const sessionHref = (session: string) => `/results/${data.race.id}?leagueId=${data.race.season.league.id}&session=${session}`;
  const leagueChips = publishedLeagues
    .map(({ league }) => league)
    .sort((left, right) => left.code.localeCompare(right.code, "de-DE", { numeric: true }));

  return (
    <AppLayout>
      <div className="page-stack page-accent-results">
        {remake ? (
          <div className="remake-page">
            <section className="remake-bleed remake-hero relative overflow-hidden px-5 pb-6 pt-4 text-white sm:rounded-[1.75rem] sm:px-8 sm:pb-8 sm:pt-6">
              <Link href="/results" className="inline-flex min-h-11 items-center text-sm font-semibold text-white/80 hover:text-white">‹ Ergebnisse</Link>
              <p className="mt-1 text-[13px] font-semibold text-white/85">{data.race.season.league.name} · {data.race.season.name} · Runde {data.race.round}</p>
              <h1 className="mt-1 max-w-[36rem] break-words text-[2.4rem] font-extrabold leading-[1.02] tracking-[-0.04em] sm:text-6xl">{data.race.name}</h1>
              <p className="mt-3 flex items-center gap-2 text-base font-semibold text-white/90">
                {data.race.revealMystery && data.race.countryCode !== "–" ? <CountryFlag countryCode={data.race.countryCode} size="sm" /> : null}
                <span>{data.race.revealMystery ? data.race.circuit : "Mystery Track"}</span>
              </p>
              {!data.race.revealMystery ? <p className="mt-3 max-w-xl rounded-2xl bg-black/30 p-3 text-sm text-white/90">Details dieses Mystery Tracks bleiben bis eine Stunde vor Rennstart verborgen.</p> : null}
              {leagueChips.length > 1 ? (
                <nav aria-label="Liga wählen" className="scroll-strip -mx-1 mt-5 flex gap-2 overflow-x-auto px-1 pb-1">
                  {leagueChips.map((league) => {
                    const active = league.id === data.race.season.league.id;
                    return (
                      <Link key={league.id} href={`/results/${data.race.id}?leagueId=${league.id}${activeSession ? `&session=${activeSession.session}` : ""}`} aria-current={active ? "page" : undefined} title={league.name} className="inline-flex min-h-11 shrink-0 items-center rounded-full border bg-black/35 px-4 text-sm font-black transition hover:brightness-110" style={leagueChipStyle(league.code, active, league.color)}>
                        {leagueShortLabel(league.code)}
                      </Link>
                    );
                  })}
                </nav>
              ) : null}
            </section>
          </div>
        ) : (
          <>
        <PageHeader
          title={data.race.name}
          subtitle={`${data.race.season.league.name} · ${data.race.season.name} · Runde ${data.race.round}`}
          eyebrow="Official classification"
          backHref="/results"
          backLabel="Alle Ergebnisse"
          icon={Flag}
        />

        {leagueChips.length > 1 ? (
          <nav aria-label="Liga wählen" className="scroll-strip -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {leagueChips.map((league, index) => (
              <Link
                key={league.id}
                href={`/results/${data.race.id}?leagueId=${league.id}${activeSession ? `&session=${activeSession.session}` : ""}`}
                aria-current={league.id === data.race.season.league.id ? "page" : undefined}
                title={league.name}
                className="league-chip"
                style={{ "--chip-color": leagueAccentColor(league, index) } as CSSProperties & Record<`--${string}`, string>}
              >
                {leagueShortLabel(league.code)}
              </Link>
            ))}
          </nav>
        ) : null}

        <section className="race-hero relative isolate overflow-hidden rounded-[var(--radius-card)] border p-6 sm:p-8">
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_85%_0%,color-mix(in_srgb,var(--color-primary)_28%,transparent),transparent_32%)]"
          />
          <p className="flex items-center gap-2 text-lg font-semibold text-white">
            {data.race.revealMystery && data.race.countryCode !== "–" ? <CountryFlag countryCode={data.race.countryCode} size="sm" /> : null}
            <span>{data.race.revealMystery ? data.race.circuit : "Mystery Track"}</span>
          </p>
          {!data.race.revealMystery ? (
            <p className="mt-4 flex max-w-2xl items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 text-sm text-amber-100">
              <EyeOff className="mt-0.5 shrink-0" size={17} />
              Details dieses Mystery Tracks bleiben bis eine Stunde vor
              Rennstart verborgen.
            </p>
          ) : null}
        </section>

          </>
        )}

        {media ? (
          <ResultMediaPanel
            raceId={data.race.id}
            leagueId={data.race.season.league.id}
            leagueCode={data.race.season.league.code}
            round={data.race.round}
            publishedSessions={data.sessions.filter((session) => session.publicationStatus === "PUBLISHED" && session.results.length > 0).map((session) => session.session)}
            global={media[0] ? { complete: media[0].complete, leagues: media[0].leagues } : null}
            lastPosted={{
              league: lastPosted((metadata) => metadata.leagueId === data.race.season.league.id),
              global: lastPosted((metadata) => metadata.type === "GLOBAL_TCWM"),
            }}
          />
        ) : null}

        {orderedSessions.length > 1 ? (
          <nav aria-label="Sitzung wählen" className="grid grid-cols-2 gap-1 rounded-full border border-[var(--color-border)] bg-[var(--color-card)] p-1 sm:max-w-md" style={orderedSessions.length > 2 ? { gridTemplateColumns: `repeat(${orderedSessions.length}, minmax(0, 1fr))` } : undefined}>
            {orderedSessions.map((session) => {
              const active = session.id === activeSession?.id;
              return (
                <Link
                  key={session.id}
                  href={sessionHref(session.session)}
                  aria-current={active ? "page" : undefined}
                  scroll={false}
                  className={`inline-flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-bold transition ${active ? "bg-[#1460FF] text-white shadow-[0_6px_18px_rgb(20_96_255/0.35)]" : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"}`}
                >
                  {resultSessionLabels[session.session]}
                </Link>
              );
            })}
          </nav>
        ) : null}

        {(activeSession ? [activeSession] : []).map(withQualifyingGaps).map((session) => (
          <section key={session.id}>
            <SectionHeader
              title={resultSessionLabels[session.session]}
              eyebrow="Result"
              icon={Flag}
              description={`${session.results.length} klassifizierte Fahrer`}
            />

            {session.results.length >= 3 && remake ? (
              <ol aria-label="Podium" className="mb-5 grid grid-cols-3 items-end gap-2 sm:gap-3">
                {[1, 0, 2].map((index) => <RemakePodium key={session.results[index].id} result={session.results[index]} place={index + 1} lapMs={session.session === "QUALIFYING" ? session.results[index].qualifyingTimeMs : undefined} />)}
              </ol>
            ) : session.results.length >= 3 ? (
              <div className="mb-5 grid gap-3 md:grid-cols-3 md:items-stretch">
                {session.results.slice(0, 3).map((result, index) => (
                  <PodiumResult key={result.id} result={result} index={index} lapMs={session.session === "QUALIFYING" ? result.qualifyingTimeMs : undefined} />
                ))}
              </div>
            ) : null}

            <div className="data-table-shell hidden overflow-x-auto lg:block">
              <table className="data-table min-w-[980px]">
                <thead>
                  <tr>
                    <th>Pos.</th>
                    <th>Fahrer</th>
                    <th>Team</th>
                    <th>Status</th>
                    <th className="text-right">Punkte</th>
                    <th className="text-right">Abstand</th>
                    <th className="text-right">Vorheriger</th>
                    <th className="text-right">Runden</th>
                    <th>Marker</th>
                  </tr>
                </thead>
                <tbody>
                  {session.results.map((result) => (
                    <ResultRow key={result.id} result={result} />
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-3 lg:hidden">
              {session.results.map((result) => (
                <MobileResult key={result.id} result={result} />
              ))}
            </div>

            {session.results.length === 0 ? (
              <EmptyState
                icon={<Flag size={22} />}
                title="Noch keine Ergebnisse"
                description="Für diese Sitzung wurde noch keine Klassifikation veröffentlicht."
              />
            ) : null}


            {session.results.some((result) => result.notes) ? (
              <details className="mt-5 border-t border-slate-800 pt-4">
                <summary className="min-h-11 cursor-pointer text-sm font-semibold text-slate-300">
                  Öffentliche Hinweise
                </summary>
                <ul className="mt-3 space-y-2 text-sm text-slate-400">
                  {session.results
                    .filter((result) => result.notes)
                    .map((result) => (
                      <li key={result.id}>
                        <Timer className="mr-2 inline text-cyan-400" size={14} />
                        {result.driver.name}: {result.notes}
                      </li>
                    ))}
                </ul>
              </details>
            ) : null}
          </section>
        ))}

        {data.sessions.length === 0 ? (
          <EmptyState
            icon={<Flag size={22} />}
            title="Noch keine Ergebnisse"
            description="Für dieses Rennen wurde noch keine Sitzung veröffentlicht."
          />
        ) : null}
      </div>
    </AppLayout>
  );
}

/** Remake podium: P2 – P1 – P3 side by side, even on phones. */
function RemakePodium({ result, place, lapMs }: { result: SessionResult; place: number; lapMs?: number | null }) {
  const color = /^#[0-9a-f]{6}$/i.test(result.representedTeam.color ?? "") ? result.representedTeam.color! : "#6B7280";
  return (
    <li>
      <Link href={`/drivers/${result.driver.id}`} className={`relative flex flex-col items-center overflow-hidden rounded-[1.25rem] border px-2 pb-3 text-center transition hover:border-slate-400 ${place === 1 ? "remake-hero border-transparent pt-5 text-white" : "border-[var(--color-border)] bg-[var(--color-card)] pt-4"}`}>
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5" style={{ background: color }} />
        <span className="rounded-full px-2 py-0.5 text-xs font-black text-[#0B0B0C] shadow-[0_4px_12px_rgb(0_0_0/0.3)]" style={{ background: podiumColor(place) ?? "#fff" }}>P{place}</span>
        <span className="mt-2 flex rounded-full border-[3px]" style={{ borderColor: color }}>
          <DriverAvatar imageUrl={result.driver.imageUrl} name={result.driver.name} size="lg" className={place === 1 ? "!size-20 sm:!size-24" : "!size-14 sm:!size-20"} />
        </span>
        <span className="mt-2 block w-full truncate text-sm font-extrabold sm:text-base">{result.driver.name}</span>
        <span className="block w-full truncate text-[11px] opacity-70">{result.representedTeam.name}</span>
        {lapMs !== undefined ? (
          <span className="mt-1.5 font-mono text-sm font-extrabold sm:text-base">{duration(lapMs)}</span>
        ) : (
          <span className="mt-1.5 text-lg font-extrabold sm:text-xl">{formatPoints(result.racePoints + result.bonusPoints)} <span className="text-[10px] font-bold opacity-70">PKT</span></span>
        )}
      </Link>
    </li>
  );
}

function PodiumResult({
  result,
  index,
  lapMs,
}: {
  result: SessionResult;
  index: number;
  /** Qualifying: the lap time is shown instead of points. */
  lapMs?: number | null;
}) {
  const teamColor = /^#[0-9a-f]{6}$/i.test(result.representedTeam.color ?? "")
    ? result.representedTeam.color!
    : "#55555F";

  return (
    <Link
      href={`/drivers/${result.driver.id}`}
      className={`surface-panel relative flex items-center gap-4 overflow-hidden p-4 transition hover:border-slate-500 md:flex-col md:items-start md:p-5 ${index === 0 ? "md:order-2" : index === 1 ? "md:order-1" : "md:order-3"}`}
    >
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: teamColor }} />
      <span aria-hidden="true" className="pointer-events-none absolute -right-2 -top-6 text-[7.5rem] font-black italic leading-none text-white/[0.04]">
        {index + 1}
      </span>
      <div className="flex items-center gap-2">
        <span className="pos-badge" data-pos={index + 1}>{index + 1}</span>
        {index === 0 ? (
          <span className="hidden items-center gap-1.5 text-[0.65rem] font-black uppercase tracking-[0.16em] text-amber-300 md:flex"><Trophy size={15} /> Winner</span>
        ) : (
          <Medal className={`hidden md:block ${index === 1 ? "text-slate-300" : "text-orange-300"}`} size={18} />
        )}
      </div>
      <div className="flex shrink-0 items-end justify-center overflow-hidden md:h-24">
        <DriverAvatar imageUrl={result.driver.imageUrl} name={result.driver.name} size="lg" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 truncate text-lg font-black uppercase leading-tight text-white"><CountryFlag countryCode={null} fallbackFlag={result.driver.flag} size="sm" /><span className="truncate">{result.driver.name}</span></p>
        <p className="mt-1 truncate text-sm text-slate-400">
          <span className="inline-flex items-center gap-2"><TeamLogo logoUrl={result.representedTeam.logoUrl} teamName={result.representedTeam.name} shortName={result.representedTeam.shortName} primaryColor={result.representedTeam.color} size="xs" />{result.representedTeam.name}</span>
        </p>
      </div>
      {lapMs !== undefined ? (
        <p className="points-pill shrink-0 font-mono md:mt-auto md:text-xl">{duration(lapMs)}</p>
      ) : (
        <p className="points-pill shrink-0 md:mt-auto md:text-2xl">
          {formatPoints(result.racePoints + result.bonusPoints)}
          <small>Pkt.</small>
        </p>
      )}
    </Link>
  );
}

function ResultRow({ result }: { result: SessionResult }) {
  const color = paintColor(result.representedTeam.color);
  return (
    <tr style={{ background: teamWash(color, 16) }}>
      <td style={{ boxShadow: `inset 4px 0 0 ${color}` }}>
        <span className="pos-badge" data-pos={result.finalPosition ?? result.position ?? undefined}>
          {result.finalPosition ?? result.position ?? "–"}
        </span>
      </td>
      <td>
        <Link
          href={`/drivers/${result.driver.id}`}
          className="font-bold uppercase text-white hover:text-blue-300"
        >
          <span className="inline-flex items-center gap-2"><span className="flex shrink-0 rounded-full p-[2px]" style={{ background: color }}><DriverAvatar imageUrl={result.driver.imageUrl} name={result.driver.name} size="sm" className="!border-[var(--color-card)]" /></span><CountryFlag countryCode={null} fallbackFlag={result.driver.flag} size="sm" />#{result.driver.number} {result.driver.name}</span>
        </Link>
        {result.substitute ? (
          <p className="mt-1 text-xs text-amber-300">
            EF für {result.expectedDriver?.name ?? "Stammfahrer"}
          </p>
        ) : null}
      </td>
      <td className="text-slate-300"><span className="inline-flex items-center gap-2"><TeamLogo logoUrl={result.representedTeam.logoUrl} teamName={result.representedTeam.name} shortName={result.representedTeam.shortName} primaryColor={result.representedTeam.color} size="xs" />{result.representedTeam.name}</span></td>
      <td className="text-slate-300">{resultStatusLabels[result.status]}</td>
      <td className="text-right text-base font-black tabular-nums text-white">
        {formatPoints(result.racePoints + result.bonusPoints)}
      </td>
      <td className="text-right font-mono text-slate-400">
        {result.lapsBehind > 0
          ? `+${result.lapsBehind} ${
              result.lapsBehind === 1 ? "Runde" : "Runden"
            }`
          : duration(result.gapToWinnerMs)}
      </td>
      <td className="text-right font-mono text-slate-400">
        {duration(result.gapToPreviousMs)}
      </td>
      <td className="text-right text-slate-300">{result.lapsCompleted}</td>
      <td>
        <ResultMarkers result={result} />
      </td>
    </tr>
  );
}

function MobileResult({ result }: { result: SessionResult }) {
  const color = paintColor(result.representedTeam.color);
  return (
    <article className="surface-panel p-3.5" style={{ backgroundImage: teamWash(color, 18), borderLeft: `4px solid ${color}` }}>
      <div className="grid grid-cols-[2.75rem_2.75rem_minmax(0,1fr)_auto] items-center gap-2 sm:gap-3">
        <span className="pos-badge" data-pos={result.finalPosition ?? result.position ?? undefined}>
          {result.finalPosition ?? result.position ?? "–"}
        </span>
        <span className="flex w-fit rounded-full p-[2px]" style={{ background: color }}>
          <DriverAvatar imageUrl={result.driver.imageUrl} name={result.driver.name} size="sm" className="!border-[var(--color-card)]" />
        </span>
        <div className="min-w-0">
          <Link
            href={`/drivers/${result.driver.id}`}
            className="flex min-h-11 items-center truncate font-bold uppercase text-white"
          >
            <span className="inline-flex items-center gap-2"><CountryFlag countryCode={null} fallbackFlag={result.driver.flag} size="sm" />{result.driver.name}</span>
          </Link>
          <p className="mt-1 truncate text-xs text-slate-500">
            <span className="inline-flex items-center gap-2"><TeamLogo logoUrl={result.representedTeam.logoUrl} teamName={result.representedTeam.name} shortName={result.representedTeam.shortName} primaryColor={result.representedTeam.color} size="xs" />{result.representedTeam.name}</span> · {resultStatusLabels[result.status]}
          </p>
        </div>
        <strong className="text-right text-lg font-black tabular-nums text-white">
          {formatPoints(result.racePoints + result.bonusPoints)}
          <span className="block text-[0.62rem] font-medium text-slate-500">
            Punkte
          </span>
        </strong>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
        <span className="font-mono text-sm text-slate-300">
          {result.lapsBehind > 0
            ? `+${result.lapsBehind} R.`
            : duration(result.gapToWinnerMs)}
        </span>
        <ResultMarkers result={result} />
      </div>
    </article>
  );
}

function ResultMarkers({ result }: { result: SessionResult }) {
  return (
    <div className="flex flex-wrap gap-1">
      {result.fastestLap ? (
        <span className="rounded border border-violet-500/25 bg-violet-500/10 px-2 py-1 text-xs text-violet-200">
          SR{result.fastestLapMs ? ` · ${duration(result.fastestLapMs)}` : ""}
        </span>
      ) : null}
      {result.polePosition ? (
        <span className="rounded border border-blue-500/25 bg-blue-500/10 px-2 py-1 text-xs text-blue-200">
          Pole
        </span>
      ) : null}
      {result.substitute ? (
        <span className="rounded border border-amber-500/25 bg-amber-500/10 px-2 py-1 text-xs text-amber-200">
          EF
        </span>
      ) : null}
      {result.effectivePenaltyMs > 0 ? (
        <span className="rounded border border-red-500/25 bg-red-500/10 px-2 py-1 text-xs text-red-200">
          +{result.effectivePenaltyMs / 1000}s
        </span>
      ) : null}
      {result.gridPenalty > 0 ? (
        <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-xs font-bold text-amber-200" title="Grid-Strafe: startet im Rennen so viele Plätze weiter hinten">
          +{result.gridPenalty} Startplätze
        </span>
      ) : null}
      {result.licensePoints > 0 ? (
        <span className="rounded border border-red-500/40 bg-red-500/15 px-2 py-1 text-xs font-bold text-red-100" title="Strafpunkte">
          {result.licensePoints} SP
        </span>
      ) : null}
    </div>
  );
}

function formatPoints(value: number): string {
  return new Intl.NumberFormat("de-DE", {
    maximumFractionDigits: 2,
  }).format(value);
}
