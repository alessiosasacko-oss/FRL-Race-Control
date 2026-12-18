import { ExternalLink, ImageIcon, ShieldCheck } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import RltThemeUpload from "@/components/admin/RltThemeUpload";
import PageHeader from "@/components/ui/PageHeader";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getActiveThemeMeta } from "@/lib/rlt/frl/theme-store";

export const dynamic = "force-dynamic";

const PREVIEWS = [
  { label: "Testergebnis F2", href: "/api/admin/results/rlt?demo=1&league=F2" },
  { label: "Fahrer-WM F2", href: "/api/admin/results/rlt?type=drivers&league=F2" },
  { label: "Team-WM F2", href: "/api/admin/results/rlt?type=teams&league=F2" },
];

const BUNDLED = { name: "F1 2024 Theme", author: "Dark373", version: "1.5.1", credit: "Grafik-Theme „F1 2024 Theme“ von Dark373 (GPL-3.0)." };

export default async function GraphicThemePage() {
  await requirePermission(Permission.ManageResults);
  const uploaded = await getActiveThemeMeta();
  const active = uploaded ?? BUNDLED;
  const date = uploaded ? new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }).format(new Date(uploaded.uploadedAt)) : null;
  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title="Grafik-Theme" subtitle="Racing-League-Tools-Theme, mit dem die App Ergebnis- und WM-Grafiken zeichnet." eyebrow="Administration" icon={ImageIcon} backHref="/admin" backLabel="Zurück zur Administration" />
        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          <section className="master-card min-w-0">
            <h2 className="text-lg font-black text-white">Aktives Theme</h2>
            <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              <dt className="text-slate-500">Name</dt><dd className="min-w-0 break-words font-bold text-white">{active.name}</dd>
              <dt className="text-slate-500">Autor</dt><dd className="min-w-0 break-words text-slate-200">{active.author || "–"}</dd>
              <dt className="text-slate-500">Version</dt><dd className="text-slate-200">{active.version || "–"}</dd>
              <dt className="text-slate-500">Quelle</dt><dd className="min-w-0 break-words text-slate-200">{uploaded ? `hochgeladen von ${uploaded.uploadedBy}, ${date}` : "in der App enthalten"}</dd>
            </dl>
            <p className="mt-4 flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/40 p-3 text-sm text-slate-300">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-emerald-300" />
              <span className="min-w-0">{active.credit} Dieser Hinweis steht in der App neben den Grafiken.</span>
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {PREVIEWS.map((preview) => (
                <a key={preview.href} href={preview.href} target="_blank" rel="noreferrer"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 text-center font-bold text-slate-200 hover:bg-slate-800">
                  <ExternalLink size={18} className="shrink-0" /> {preview.label}
                </a>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Quali, Pole und die schnellsten drei eines Rennens: <code className="break-all">/api/admin/results/rlt?raceId=…&amp;league=F2&amp;type=qualifying</code> (oder <code>pole</code>, <code>top3</code>).
            </p>
          </section>
          <section className="master-card min-w-0">
            <h2 className="text-lg font-black text-white">Theme hochladen</h2>
            <p className="mt-1 text-sm text-slate-400">
              Zip aus Racing League Tools (Ordner <code className="break-all">user/themes</code>), höchstens 50 MB. Die Datei liegt danach in einem privaten
              Speicher, nur der Server kann sie lesen – sie wird nicht veröffentlicht und nicht weitergegeben. Original-Schriften aus dem Theme werden nicht
              verwendet; die App zeichnet mit freien Ersatzschriften gleicher Maße.
            </p>
            <div className="mt-4"><RltThemeUpload hasUploadedTheme={Boolean(uploaded)} /></div>
          </section>
        </div>
      </div>
    </AppLayout>
  );
}
