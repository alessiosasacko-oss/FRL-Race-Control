import Link from "next/link";
import { Archive, BarChart3, Landmark } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import ArchiveImporter from "@/components/archive/ArchiveImporter";
import ArchiveManager from "@/components/archive/ArchiveManager";
import FinanceArchiveImporter from "@/components/archive/FinanceArchiveImporter";
import RltArchiveImport from "@/components/archive/RltArchiveImport";
import PageHeader from "@/components/ui/PageHeader";
import { getArchiveOverview } from "@/lib/archive/archive";
import { listFinanceArchiveSeasons } from "@/lib/archive/finance";
import { visionConfigured } from "@/lib/archive/vision";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";

export const metadata = { title: "Archiv" };

export default async function ArchivePage() {
  const user = await requirePermission(Permission.ManageResults);
  const canManageFinance = hasPermission(user.roles, Permission.ManageFinance);
  const [overview, financeSeasons] = await Promise.all([getArchiveOverview(), canManageFinance ? listFinanceArchiveSeasons().catch(() => []) : Promise.resolve([])]);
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
          {canManageFinance ? <Link href="/finance/archiv" className="wizard-secondary-button"><Landmark size={17} />Finanzarchiv ansehen</Link> : null}
        </PageHeader>
        <RltArchiveImport />
        <div data-tour="archive-import">
          <ArchiveImporter visionReady={visionConfigured()} />
        </div>
        <ArchiveManager overview={overview} />
        {canManageFinance ? <FinanceArchiveImporter seasons={financeSeasons.map(({ season, records }) => ({ season, records }))} /> : null}
      </div>
    </AppLayout>
  );
}
