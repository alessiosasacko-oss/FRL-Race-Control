import { Palette } from "lucide-react";
import DesignBrandingEditor from "@/components/design/DesignBrandingEditor";
import AppLayout from "@/components/layout/AppLayout";
import PageHeader from "@/components/ui/PageHeader";
import { Permission } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getDesignAdminData } from "@/lib/design/queries";
import AppLookPanel from "@/components/design/AppLookPanel";
import { getAppLook } from "@/lib/design/app-look-server";
import { activeSpecial, appSpecialInfo, dateToBerlinLocal } from "@/lib/design/app-look";

export default async function DesignBrandingPage() {
  await requirePermission(Permission.ManageBranding);
  const [data, look] = await Promise.all([getDesignAdminData(), getAppLook()]);
  const live = activeSpecial(look);

  return (
    <AppLayout>
      <div className="page-stack page-accent-admin">
        <PageHeader
          eyebrow="Administration"
          title="Design & Branding"
          subtitle="Zentrale Markensteuerung mit sicheren Tokens, Live-Vorschau und versionierter Veröffentlichung."
          icon={Palette}
        />
        <AppLookPanel
          current={{
            defaultDesign: look.defaultDesign,
            lockDesign: look.lockDesign,
            special: look.special,
            specialFrom: dateToBerlinLocal(look.specialFrom),
            specialUntil: dateToBerlinLocal(look.specialUntil),
            activeNow: live ? appSpecialInfo[live].label : null,
          }}
        />
        <DesignBrandingEditor data={data} />
      </div>
    </AppLayout>
  );
}
