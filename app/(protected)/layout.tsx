import { after } from "next/server";
import ThemeSurface from "@/components/design/ThemeSurface";
import MaintenanceScreen from "@/components/maintenance/MaintenanceScreen";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getResolvedThemeForPreference } from "@/lib/design/queries";
import { maybeRunAutomationJobs } from "@/lib/automation/runner";
import { maybeRunMemberSync } from "@/lib/discord/member-sync";
import { bypassesMaintenance, getMaintenanceSettings } from "@/lib/maintenance/maintenance";
import DeferredAppAutoRefresh from "@/components/live/DeferredAppAutoRefresh";
import AppShell from "@/components/layout/AppShell";
import NavigationFeedback from "@/components/layout/NavigationFeedback";

type ProtectedLayoutProps = {
  children: React.ReactNode;
};

export default async function ProtectedLayout({
  children,
}: ProtectedLayoutProps) {
  const [user, maintenance] = await Promise.all([requireAuthenticatedUser(), getMaintenanceSettings()]);
  // Discord → app sync (roles, names) runs in the background at most every few minutes.
  after(maybeRunMemberSync);
  // Reminders, e-mails, pushes and Discord posts: due jobs run in the background while the app is used.
  after(maybeRunAutomationJobs);

  // Wartungsmodus: everyone except Inhaber, Co-Inhaber and Race-Control Staff only sees the update page.
  if (maintenance.enabled && !bypassesMaintenance(user.roles)) {
    const theme = await getResolvedThemeForPreference(user.themePreference);
    return (
      <ThemeSurface config={theme.config} mode={theme.mode}>
        <MaintenanceScreen title={maintenance.title} message={maintenance.message} backgroundUrl={maintenance.backgroundUrl} displayName={user.displayName} />
      </ThemeSurface>
    );
  }

  return (
    <AppShell user={user}>
      {children}
      <NavigationFeedback />
      <DeferredAppAutoRefresh />
    </AppShell>
  );
}
