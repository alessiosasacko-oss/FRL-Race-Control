import Link from "next/link";
import { Archive, BarChart3 } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import ArchiveImporter from "@/components/archive/ArchiveImporter";
import ArchiveManager from "@/components/archive/ArchiveManager";
import DiscordArchiveImport from "@/components/archive/DiscordArchiveImport";
import RltArchiveImport from "@/components/archive/RltArchiveImport";
import PageHeader from "@/components/ui/PageHeader";
import { getArchiveOverview } from "@/lib/archive/archive";
import { visionConfigured } from "@/lib/archive/vision";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";

export const metadata = { title: "Archiv" };

export default async function ArchivePage() {
  await requirePermission(Permission.ManageResults);
  const overview = await getArchiveOverview();
  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader
          title="Archiv"
          eyebrow="Alte Saisons"
          subtitle="Ergebnisse vergangener Saisons für die Statistiken. Hier gespeicherte Rennen lösen keine Finanzen, WM-Tabellen oder Discord-Posts aus."
          icon={Archive}
          backHref="/admin"
          backLabel="Zurück zur Administration"
        >
          <Link href="/statistiken" className="wizard-secondary-button"><BarChart3 size={17} />Statistiken ansehen</Link>
        </PageHeader>
        <RltArchiveImport />
        <DiscordArchiveImport visionReady={visionConfigured()} />
        <div data-tour="archive-import">
          <ArchiveImporter visionReady={visionConfigured()} />
        </div>
        <ArchiveManager overview={overview} />
      </div>
    </AppLayout>
  );
}
