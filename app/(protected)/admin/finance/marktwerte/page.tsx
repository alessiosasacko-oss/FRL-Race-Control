import { BadgeEuro } from "lucide-react";
import MarketValueEditor from "@/components/finance/MarketValueEditor";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getMarketValueData } from "@/lib/finance/market-value-server";

export default async function MarketValuePage() {
  await requirePermission(Permission.ManageFinance);
  const leagues = await getMarketValueData();
  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title="Marktwerte" subtitle="Pro Liga eine Spanne festlegen (z. B. 8–12 Mio. €) und jedem Fahrer seinen Marktwert geben. Beim Fahrerkauf wird der Marktwert automatisch übernommen." eyebrow="Finance control" icon={BadgeEuro} backHref="/admin/finance" backLabel="Zurück zum Finanzsystem" />
        {leagues.length > 0
          ? leagues.map((league) => <MarketValueEditor key={league.id} league={league} />)
          : <div className="master-card text-slate-400">Noch keine aktiven Ligen.</div>}
      </div>
    </AppLayout>
  );
}
