import Link from "next/link";
import { ArrowLeft, GitMerge } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import DriverPairMergeCard, { type PairDriver } from "@/components/drivers/DriverPairMergeCard";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { findDuplicatePairs } from "@/lib/drivers/duplicates";

export const metadata = { title: "Doppelte Fahrer" };

type Props = { searchParams: Promise<{ notice?: string }> };

/** Only the suspected duplicates, each with its own merge form. */
export default async function DuplicateDriversPage({ searchParams }: Props) {
  await requirePermission(Permission.ManageMasterData);
  const { notice } = await searchParams;
  const prisma = getPrismaClient();
  const drivers = await prisma.driver.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      number: true,
      userId: true,
      leagueId: true,
      active: true,
      imageUrl: true,
      league: { select: { code: true } },
      team: { select: { name: true } },
    },
  });
  const pairs = findDuplicatePairs(drivers);
  const ids = [...new Set(pairs.flatMap((pair) => [pair.keep.id, pair.remove.id]))];
  const [results, archive] = ids.length
    ? await Promise.all([
        prisma.raceResult.groupBy({ by: ["driverId"], where: { driverId: { in: ids } }, _count: { _all: true } }),
        prisma.archiveResult.groupBy({ by: ["driverId"], where: { driverId: { in: ids } }, _count: { _all: true } }),
      ])
    : [[], []];
  const resultCount = new Map(results.map((row) => [row.driverId, row._count._all]));
  const archiveCount = new Map(archive.map((row) => [row.driverId, row._count._all]));
  const view = (driver: (typeof drivers)[number]): PairDriver => ({
    id: driver.id,
    name: driver.name,
    number: driver.number,
    imageUrl: driver.imageUrl,
    detail: [driver.league?.code ?? "Ohne Liga", driver.team?.name ?? "Ohne Team", driver.userId ? "Discord verknüpft" : "ohne Discord", driver.active ? null : "inaktiv"].filter(Boolean).join(" · "),
    stats: `${resultCount.get(driver.id) ?? 0} Ergebnisse · ${archiveCount.get(driver.id) ?? 0} Archiv-Einträge`,
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <Link href="/admin/drivers" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-400 hover:text-white"><ArrowLeft size={16} aria-hidden="true" /> Fahrer verwalten</Link>
          <h1 className="mt-1 flex items-center gap-3 text-3xl font-bold text-white"><GitMerge size={26} aria-hidden="true" /> Doppelte Fahrer</h1>
          <p className="mt-2 max-w-3xl text-slate-400">
            Fahrer mit fast gleichem Namen. Vorausgewählt bleibt der Eintrag mit eigener Startnummer, Discord-Konto und Liga; Nummern ab 900 stammen meist aus dem Saison-Import. Beim Zusammenführen wandern Ergebnisse, Punkte, Zuordnungen, Strafen, Finanzen und Archiv zum bleibenden Eintrag, die Tabellen werden neu berechnet.
          </p>
        </div>
        {notice === "merged" ? (
          <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm font-semibold text-emerald-200">
            Zusammengeführt – der doppelte Eintrag ist gelöscht, die Tabellen sind neu berechnet.
          </p>
        ) : null}
        {pairs.length ? (
          <div className="space-y-4">
            <p className="text-sm font-semibold text-slate-300">{pairs.length} {pairs.length === 1 ? "mögliches Doppel" : "mögliche Doppel"}</p>
            {pairs.map((pair) => (
              <DriverPairMergeCard key={`${pair.keep.id}-${pair.remove.id}`} keep={view(pair.keep)} remove={view(pair.remove)} />
            ))}
          </div>
        ) : (
          <div className="master-card text-center text-slate-400">Keine doppelten Fahrer gefunden.</div>
        )}
      </div>
    </AppLayout>
  );
}
