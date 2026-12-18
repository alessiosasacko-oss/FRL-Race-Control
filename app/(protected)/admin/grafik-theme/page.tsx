import { ImageIcon, ShieldCheck } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import RltPreviewTests from "@/components/admin/RltPreviewTests";
import RltThemeUpload from "@/components/admin/RltThemeUpload";
import PageHeader from "@/components/ui/PageHeader";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { getActiveThemeMeta } from "@/lib/rlt/frl/theme-store";

export const dynamic = "force-dynamic";

const BUNDLED = { name: "F1 2024 Theme", author: "Dark373", version: "1.5.1", credit: "Grafik-Theme „F1 2024 Theme“ von Dark373 (GPL-3.0)." };

export default async function GraphicThemePage() {
  await requirePermission(Permission.ManageResults);
  const [uploaded, leagues] = await Promise.all([
    getActiveThemeMeta(),
    getPrismaClient().league.findMany({ where: { active: true }, orderBy: [{ displayOrder: "asc" }, { code: "asc" }], select: { id: true, code: true, name: true } }),
  ]);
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
          </section>
          <section className="master-card min-w-0">
            <h2 className="text-lg font-black text-white">Theme hochladen</h2>
            <p className="mt-1 text-sm text-slate-400">
              Zip aus Racing League Tools (Ordner <code className="break-all">user/themes</code>), höchstens 50 MB. Die Datei liegt danach in einem privaten
              Speicher, nur der Server kann sie lesen – sie wird nicht veröffentlicht und nicht weitergegeben. Die Schriften aus dem Theme werden
              verwendet, wenn sie im Paket liegen; fehlt eine, nimmt die App eine freie Ersatzschrift gleicher Maße.
            </p>
            <div className="mt-4"><RltThemeUpload hasUploadedTheme={Boolean(uploaded)} /></div>
          </section>
          <section className="master-card min-w-0 lg:col-span-2">
            <h2 className="text-lg font-black text-white">Grafiken testen</h2>
            <p className="mt-1 text-sm text-slate-400">Liga wählen und eine Grafik antippen – sie wird mit dem aktiven Theme gezeichnet und hier angezeigt.</p>
            <div className="mt-4"><RltPreviewTests leagues={leagues} /></div>
          </section>
        </div>
      </div>
    </AppLayout>
  );
}
