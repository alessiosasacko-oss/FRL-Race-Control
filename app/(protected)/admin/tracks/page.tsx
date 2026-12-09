import { Map } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import TrackForm from "@/components/tracks/TrackForm";
import PageHeader from "@/components/ui/PageHeader";
import CountryFlag from "@/components/ui/CountryFlag";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getTrackAdminData } from "@/lib/tracks/queries";
import TrackCatalogPanel, { type CatalogPreviewRow } from "@/components/tracks/TrackCatalogPanel";
import { halfDistanceLaps, planTrackCatalog } from "@/lib/tracks/catalog";

export default async function TracksAdminPage() {
  await requirePermission(Permission.ManageBranding);
  const tracks = await getTrackAdminData();
  const plan = planTrackCatalog(tracks.map((track) => ({ id: track.id, name: track.name, countryCode: track.countryCode, lengthKm: track.lengthKm, lapCount: track.lapCount, smStraightModeZones: track.smStraightModeZones, longestStraightM: track.longestStraightM, poleSide: track.poleSide, pitLaneLossSeconds: track.pitLaneLossSeconds, notes: track.notes, visual: track.visual ? { primaryColor: track.visual.primaryColor, secondaryColor: track.visual.secondaryColor } : null })));
  const catalogRows: CatalogPreviewRow[] = plan.map((item) => ({
    name: item.catalog.name, countryCode: item.catalog.countryCode, lengthKm: item.catalog.lengthKm, lapCount: halfDistanceLaps(item.catalog), smZones: item.catalog.smZones, corners: item.catalog.corners,
    primaryColor: item.catalog.primaryColor, secondaryColor: item.catalog.secondaryColor,
    status: item.kind === "create" ? "neu" : item.kind === "update" ? "ergänzen" : "fertig",
    detail: item.kind === "update" ? [item.rename ? `aus „${item.existing.name}“` : null, item.fill.length ? `+ ${item.fill.join(", ")}` : null].filter(Boolean).join(" ") : "",
  }));
  return (
    <AppLayout>
      <div className="page-stack page-accent-race">
        <PageHeader title="Streckenverwaltung" eyebrow="Design & Branding" subtitle="Fachliche Streckendaten, Layouts und responsive Race-Weekend-Visuals zentral pflegen." icon={Map} />
        <TrackCatalogPanel rows={catalogRows} />
        <details className="master-card" open={tracks.length === 0}>
          <summary className="cursor-pointer text-lg font-black">Neue Strecke anlegen</summary>
          <div className="mt-5 border-t border-[var(--color-border)] pt-5"><TrackForm /></div>
        </details>
        <section className="space-y-4">
          {tracks.map((track) => (
            <details key={track.id} className="master-card">
              <summary className="cursor-pointer list-none">
                <div className="flex items-center justify-between gap-4"><div><p className="eyebrow inline-flex items-center gap-2"><CountryFlag countryCode={track.countryCode} size="sm" />{track._count.races} Rennen</p><h2 className="mt-1 text-xl font-black">{track.name}</h2></div><span className={`rounded-full px-3 py-1 text-xs font-bold ${track.active ? "bg-emerald-500/10 text-emerald-300" : "bg-slate-500/10 text-slate-400"}`}>{track.active ? "Aktiv" : "Inaktiv"}</span></div>
              </summary>
              <div className="mt-5 border-t border-[var(--color-border)] pt-5"><TrackForm track={track} /></div>
            </details>
          ))}
        </section>
      </div>
    </AppLayout>
  );
}
