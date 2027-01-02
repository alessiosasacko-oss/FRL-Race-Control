import type { Metadata } from "next";
import Link from "next/link";
import { Swords } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import H2HBars, { h2hRows } from "@/components/h2h/H2HBars";
import SaveOpponent from "@/components/h2h/SaveOpponent";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { defaultOpponentId, getH2HData, getH2HOptions, type H2HDriver } from "@/lib/h2h/queries";
import { savedOpponentId } from "@/lib/h2h/opponent-cookie";
import { duelColors } from "@/lib/h2h/duel-colors";

export const metadata: Metadata = { title: "Head-to-Head" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ a?: string; b?: string }> };

const id = (value: string | undefined) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
};

export default async function VergleichPage({ searchParams }: Props) {
  const user = await requirePermission(Permission.ViewRaceControl);
  const query = await searchParams;
  const [options, own] = await Promise.all([
    getH2HOptions(),
    getPrismaClient().driver.findUnique({ where: { userId: user.id }, select: { id: true } }),
  ]);
  const a = id(query.a) ?? own?.id ?? options[0]?.id ?? null;
  const b = id(query.b) ?? (a ? (await savedOpponentId(a)) ?? (await defaultOpponentId(a)) : null) ?? options.find((option) => option.id !== a)?.id ?? null;
  const data = a && b && a !== b ? await getH2HData(a, b) : null;
  const colors = duelColors(data?.a.team?.color, data?.b.team?.color);

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        {data && own?.id === data.a.id ? <SaveOpponent driverId={data.b.id} /> : null}
        {data ? (
          <section
            aria-label={`${data.a.name} gegen ${data.b.name}`}
            className="relative isolate overflow-hidden rounded-[1.75rem] bg-[#07070c] px-4 pb-5 pt-6 text-white sm:px-8 sm:pb-6 sm:pt-8"
          >
            {/* The two team colours meet in a slanted seam, like a fight poster. */}
            <span aria-hidden="true" className="absolute inset-0 -z-10 [clip-path:polygon(0_0,58%_0,42%_100%,0_100%)]" style={{ background: `linear-gradient(150deg, ${colors.a} 0%, color-mix(in srgb, ${colors.a} 45%, #07070c) 70%, #07070c 100%)` }} />
            <span aria-hidden="true" className="absolute inset-0 -z-10 [clip-path:polygon(58%_0,100%_0,100%_100%,42%_100%)]" style={{ background: `linear-gradient(210deg, ${colors.b} 0%, color-mix(in srgb, ${colors.b} 45%, #07070c) 70%, #07070c 100%)` }} />
            <span aria-hidden="true" className="absolute inset-0 -z-10 opacity-[0.07] [background:repeating-linear-gradient(115deg,#fff_0_2px,transparent_2px_14px)]" />
            {/* Bright team colours (silver, white, yellow) still carry white text. */}
            <span aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgb(7_7_12/0.82)_0%,rgb(7_7_12/0.35)_45%,transparent_70%)]" />
            <svg aria-hidden="true" className="absolute inset-0 -z-10 size-full" viewBox="0 0 100 100" preserveAspectRatio="none">
              <line x1="58" y1="0" x2="42" y2="100" stroke="#fff" strokeWidth="6" vectorEffect="non-scaling-stroke" opacity="0.18" />
              <line x1="58" y1="0" x2="42" y2="100" stroke="#fff" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
            <span aria-hidden="true" className="pointer-events-none absolute -left-2 bottom-0 -z-10 select-none text-[7.5rem] font-black italic leading-[0.8] tracking-[-0.06em] text-white/[0.09] sm:text-[12rem] lg:text-[15rem]">{data.a.number}</span>
            <span aria-hidden="true" className="pointer-events-none absolute -right-2 top-2 -z-10 select-none text-[7.5rem] font-black italic leading-[0.8] tracking-[-0.06em] text-white/[0.09] sm:text-[12rem] lg:text-[15rem]">{data.b.number}</span>

            <p className="flex items-center gap-2 text-sm font-semibold text-white/85"><Swords size={16} aria-hidden="true" /> {data.season?.name ?? "Saison"}</p>
            <h1 className="mt-1 text-[2.3rem] font-extrabold leading-none tracking-[-0.035em] drop-shadow-[0_2px_10px_rgb(0_0_0/0.45)] sm:text-5xl">Head-to-Head</h1>

            <div className="mt-5 grid grid-cols-[minmax(0,1fr)_3rem_minmax(0,1fr)] items-center sm:mt-6 sm:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)]">
              <DriverSide driver={data.a} color={colors.a} />
              <span className="mx-auto grid size-12 -rotate-6 place-items-center rounded-xl border-2 border-white bg-[#07070c] text-base font-black italic tracking-tight shadow-[0_0_0_4px_rgb(0_0_0/0.35),0_10px_30px_rgb(0_0_0/0.5)] sm:size-16 sm:text-2xl">VS</span>
              <DriverSide driver={data.b} color={colors.b} />
            </div>

            <dl className="mx-auto mt-5 grid max-w-xl grid-cols-2 gap-2 sm:mt-6">
              <DuelScore label="Renn-Duell" a={data.race.a} b={data.race.b} />
              <DuelScore label="Quali-Duell" a={data.quali.a} b={data.quali.b} />
            </dl>
          </section>
        ) : (
          <section className="neu-hero relative overflow-hidden rounded-[1.75rem] px-4 pb-6 pt-6 text-white sm:px-8 sm:pt-8">
            <p className="flex items-center gap-2 text-sm font-semibold text-white/80"><Swords size={16} aria-hidden="true" /> Saison</p>
            <h1 className="mt-1 text-[2.3rem] font-extrabold leading-none tracking-[-0.035em] sm:text-5xl">Head-to-Head</h1>
            <p className="mt-4 max-w-md text-white/85">Wähle unten zwei Fahrer aus, um sie zu vergleichen.</p>
          </section>
        )}

        <form action="/vergleich" className="grid gap-3 rounded-[1.125rem] border border-[var(--color-border)] bg-[var(--color-card)] p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
          <label className="block min-w-0">
            <span className="mb-1.5 block text-sm font-semibold text-slate-300">Fahrer</span>
            <DriverSelect name="a" value={a} options={options} />
          </label>
          <label className="block min-w-0">
            <span className="mb-1.5 block text-sm font-semibold text-slate-300">Gegner</span>
            <DriverSelect name="b" value={b} options={options} />
          </label>
          <button type="submit" className="wizard-primary-button min-h-11 w-full justify-center px-6 sm:w-auto">Vergleichen</button>
        </form>

        {data ? (
          <>
            <section aria-label="Vergleich" className="rounded-[1.125rem] border border-[var(--color-border)] bg-[var(--color-card)] p-4 sm:p-6">
              <H2HBars rows={h2hRows(data.a.stats, data.b.stats, data.race, data.quali)} colorA={colors.a} colorB={colors.b} />
            </section>
            <section aria-labelledby="duels" className="rounded-[1.125rem] border border-[var(--color-border)] bg-[var(--color-card)] p-4 sm:p-6">
              <h2 id="duels" className="text-lg font-extrabold">Wer war vorne?</h2>
              {data.race.races.length ? (
                <ol className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {data.race.races.map((race) => (
                    <li
                      key={race.raceId}
                      className="rounded-xl border p-3 text-center"
                      style={{ borderColor: race.winner === "a" ? colors.a : race.winner === "b" ? colors.b : "var(--color-border)", background: race.winner === "a" ? `color-mix(in srgb, ${colors.a} 14%, transparent)` : race.winner === "b" ? `color-mix(in srgb, ${colors.b} 14%, transparent)` : "rgb(255 255 255 / 0.03)" }}
                    >
                      <p className="truncate text-xs text-[var(--color-text-muted)]">R{race.round} · {race.raceName}</p>
                      <p className="mt-1 text-sm font-extrabold">{race.a ? `P${race.a}` : "–"} · {race.b ? `P${race.b}` : "–"}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-2 text-sm text-[var(--color-text-muted)]">Die beiden sind diese Saison noch kein gemeinsames Rennen gefahren.</p>
              )}
              <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-text-muted)]">
                <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: colors.a }} />{data.a.name} vorne</span>
                <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: colors.b }} />{data.b.name} vorne</span>
              </p>
            </section>
          </>
        ) : null}
      </div>
    </AppLayout>
  );
}

function DriverSide({ driver, color }: { driver: H2HDriver; color: string }) {
  return (
    <Link href={`/drivers/${driver.id}`} className="flex min-w-0 flex-col items-center text-center">
      <span className="relative flex rounded-full p-1 shadow-[0_14px_36px_rgb(0_0_0/0.55)]" style={{ background: `conic-gradient(from 200deg, ${color}, #fff 25%, ${color} 50%, color-mix(in srgb, ${color} 40%, #000) 75%, ${color})` }}>
        <DriverAvatar imageUrl={driver.imageUrl} name={driver.name} size="profile" className="!size-24 !text-2xl border-2 !border-[#07070c] sm:!size-36 sm:!text-4xl lg:!size-44" />
        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-md px-2 py-0.5 text-xs font-black italic text-white shadow-[0_4px_12px_rgb(0_0_0/0.4)] sm:text-sm" style={{ background: color }}>#{driver.number}</span>
      </span>
      <span className="mt-3 w-full truncate text-base font-extrabold drop-shadow-[0_2px_8px_rgb(0_0_0/0.5)] sm:text-2xl">{driver.name}</span>
      <span className="w-full truncate text-[13px] font-semibold text-white/85 sm:text-sm">{driver.team?.name ?? "Ohne Team"}{driver.standing ? ` · P${driver.standing.position}` : ""}</span>
    </Link>
  );
}

function DuelScore({ label, a, b }: { label: string; a: number; b: number }) {
  return (
    <div className="rounded-xl border border-white/15 bg-black/35 px-3 py-2 text-center backdrop-blur-sm">
      <dt className="text-[11px] font-semibold text-white/70 sm:text-xs">{label}</dt>
      <dd className="m-0 text-lg font-black tabular-nums sm:text-xl">
        <span className={a > b ? "text-white" : "text-white/60"}>{a}</span>
        <span className="px-1.5 text-white/40">:</span>
        <span className={b > a ? "text-white" : "text-white/60"}>{b}</span>
      </dd>
    </div>
  );
}

function DriverSelect({ name, value, options }: { name: string; value: number | null; options: Awaited<ReturnType<typeof getH2HOptions>> }) {
  const leagues = [...new Set(options.map((option) => option.leagueCode ?? "Ohne Liga"))];
  return (
    <select name={name} defaultValue={value ?? undefined} className="form-control min-h-11 w-full text-base">
      {leagues.map((league) => (
        <optgroup key={league} label={league}>
          {options.filter((option) => (option.leagueCode ?? "Ohne Liga") === league).map((option) => (
            <option key={option.id} value={option.id}>#{option.number} {option.name}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
