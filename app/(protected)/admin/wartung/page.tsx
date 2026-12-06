import { Construction } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import MaintenanceSettingsForm from "@/components/maintenance/MaintenanceSettingsForm";
import PageHeader from "@/components/ui/PageHeader";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getMaintenanceSettings } from "@/lib/maintenance/maintenance";

export default async function MaintenancePage() {
  await requirePermission(Permission.ManageMaintenance);
  const settings = await getMaintenanceSettings();
  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title="Wartungsmodus" subtitle="Update-Seite für alle Spieler einschalten, während ihr testet. Inhaber, Co-Inhaber und Head of FRL Race Control sehen die App weiter ganz normal." eyebrow="Inhaber · Co-Inhaber · Head of FRL Race Control" icon={Construction} backHref="/admin" backLabel="Zurück zur Administration" />
        <MaintenanceSettingsForm settings={settings} />
      </div>
    </AppLayout>
  );
}
