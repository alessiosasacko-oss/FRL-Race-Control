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

  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        {data && own?.id === data.a.id ? <SaveOpponent driverId={data.b.id} /> : null}
        <section className="neu-hero relative overflow-hidden rounded-[1.75rem] px-4 pb-6 pt-6 text-white sm:px-8 sm:pt-8">
          <p className="flex items-center gap-2 text-sm font-semibold text-white/80"><Swords size={16} aria-hidden="true" /> {data?.season?.name ?? "Saison"}</p>
          <h1 className="mt-1 text-[2.3rem] font-extrabold leading-none tracking-[-0.035em] sm:text-5xl">Head-to-Head</h1>
          {data ? (
            <div className="mt-6 grid grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)] items-start">
              <DriverSide driver={data.a} />
              <span className="pt-10 text-center text-sm font-black text-white/80 sm:pt-14">VS</span>
              <DriverSide driver={data.b} />
            </div>
          ) : (
            <p className="mt-4 max-w-md text-white/85">Wähle unten zwei Fahrer aus, um sie zu vergleichen.</p>
          )}
        </section>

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
              <H2HBars rows={h2hRows(data.a.stats, data.b.stats, data.race, data.quali)} colorB={data.b.team?.color ?? "#FFFFFF"} />
            </section>
            <section aria-labelledby="duels" className="rounded-[1.125rem] border border-[var(--color-border)] bg-[var(--color-card)] p-4 sm:p-6">
              <h2 id="duels" className="text-lg font-extrabold">Wer war vorne?</h2>
              {data.race.races.length ? (
                <ol className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {data.race.races.map((race) => (
                    <li
                      key={race.raceId}
                      className="rounded-xl border p-3 text-center"
                      style={{ borderColor: race.winner === "a" ? "#1460FF" : race.winner === "b" ? data.b.team?.color ?? "#fff" : "var(--color-border)", background: race.winner === "a" ? "rgb(20 96 255 / 0.14)" : "rgb(255 255 255 / 0.03)" }}
                    >
                      <p className="truncate text-xs text-[var(--color-text-muted)]">R{race.round} · {race.raceName}</p>
                      <p className="mt-1 text-sm font-extrabold">{race.a ? `P${race.a}` : "–"} · {race.b ? `P${race.b}` : "–"}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-2 text-sm text-[var(--color-text-muted)]">Die beiden sind diese Saison noch kein gemeinsames Rennen gefahren.</p>
              )}
              <p className="mt-3 text-xs text-[var(--color-text-muted)]">Rot: {data.a.name} vorne · Teamfarbe: {data.b.name} vorne</p>
            </section>
          </>
        ) : null}
      </div>
    </AppLayout>
  );
}

function DriverSide({ driver }: { driver: H2HDriver }) {
  return (
    <Link href={`/drivers/${driver.id}`} className="flex min-w-0 flex-col items-center text-center">
      <span className="flex rounded-full border-4 shadow-[0_10px_28px_rgb(0_0_0/0.45)]" style={{ borderColor: driver.team?.color ?? "#fff" }}>
        <DriverAvatar imageUrl={driver.imageUrl} name={driver.name} size="lg" className="!size-20 sm:!size-28" />
      </span>
      <span className="mt-2 w-full truncate text-base font-extrabold sm:text-xl">{driver.name}</span>
      <span className="w-full truncate text-[13px] text-white/80">#{driver.number}{driver.team ? ` · ${driver.team.name}` : ""}{driver.standing ? ` · P${driver.standing.position}` : ""}</span>
    </Link>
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
