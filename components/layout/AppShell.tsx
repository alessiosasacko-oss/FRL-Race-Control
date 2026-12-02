import ThemeSurface from "@/components/design/ThemeSurface";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import type { AuthenticatedUser } from "@/lib/auth/session";
import { getResolvedThemeForPreference } from "@/lib/design/queries";
import { getMaintenanceSettings } from "@/lib/maintenance/maintenance";
import { getTeamChannels } from "@/lib/teams/setup-queries";
import { Construction } from "lucide-react";
import MobileNavigation from "./MobileNavigation";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";

type AppShellProps = {
  children: React.ReactNode;
  user: AuthenticatedUser;
};

export default async function AppShell({ children, user }: AppShellProps) {
  const [theme, teamChannels, maintenance] = await Promise.all([
    getResolvedThemeForPreference(user.themePreference),
    // Never let the team list break the whole app shell.
    getTeamChannels(user).catch(() => ({ seeAll: false, channels: [] })),
    getMaintenanceSettings(),
  ]);
  const canManageAdministration = hasPermission(
    user.roles,
    Permission.ManageAdministration,
  );

  return (
    <ThemeSurface config={theme.config} mode={theme.mode}>
      <div className="app-shell flex min-h-screen">
        <Sidebar user={user} settings={theme.config.navigationSettings} teamChannels={teamChannels} />
        <div className="min-w-0 flex-1">
          <Topbar user={user} unreadNotifications={user.unreadNotificationCount} teamChannels={teamChannels.channels} maintenanceEnabled={maintenance.enabled} />
          {maintenance.enabled ? (
            <p role="status" className="flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/15 px-4 py-2 text-center text-xs font-bold text-amber-100 sm:text-sm">
              <Construction size={16} className="shrink-0" />
              Wartungsmodus aktiv – nur Inhaber, Co-Inhaber und Race-Control Staff sehen die App. Alle anderen sehen die Update-Seite.
            </p>
          ) : null}
          <main className="app-content mobile-safe-bottom min-h-[calc(100vh-4rem)] px-4 py-5 sm:px-6 sm:py-7 lg:px-8 lg:py-9">
            <div className="page-container">{children}</div>
          </main>
        </div>
        <MobileNavigation
          user={user}
          canManageAdministration={canManageAdministration}
          settings={theme.config.navigationSettings}
          teamChannels={teamChannels}
        />
      </div>
    </ThemeSurface>
  );
}
