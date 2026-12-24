import { Globe2 } from "lucide-react";
import IntroPreview from "@/components/intro/IntroPreview";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getIntroPreviewRaces, getStartIntroData } from "@/lib/intro/start-intro";

export default async function IntroTestPage() {
  const user = await requirePermission(Permission.ManageAdministration);
  const [races, nextRace] = await Promise.all([getIntroPreviewRaces(user.id), getStartIntroData(user.id)]);
  return (
    <AppLayout>
      <div className="page-stack min-w-0">
        <PageHeader title="Start-Intro testen" subtitle="Die Erde dreht sich zum Land des Rennens und zoomt auf die Strecke. Hier testen, bevor es beim App-Start läuft." eyebrow="Design" icon={Globe2} backHref="/admin" backLabel="Zurück zur Administration" />
        <IntroPreview races={races} nextRace={nextRace} />
      </div>
    </AppLayout>
  );
}
