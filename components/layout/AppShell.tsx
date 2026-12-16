import ThemeSurface from "@/components/design/ThemeSurface";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import type { AuthenticatedUser } from "@/lib/auth/session";
import { getResolvedThemeForPreference } from "@/lib/design/queries";
import { getActiveSpecial, getAppDesign, getColorMode } from "@/lib/design/app-design-server";
import { colorModeToThemeMode } from "@/lib/design/app-design";
import { getMaintenanceSettings } from "@/lib/maintenance/maintenance";
import { Construction } from "lucide-react";
import WelcomeTour from "@/components/onboarding/WelcomeTour";
import { buildGuide } from "@/lib/onboarding/guide";
import SignupPrompt from "@/components/attendance/SignupPrompt";
import { getMemberTeams, getOpenSignupPrompt } from "@/lib/attendance/queries";
import MobileNavigation from "./MobileNavigation";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";

type AppShellProps = {
  children: React.ReactNode;
  user: AuthenticatedUser;
};

export default async function AppShell({ children, user }: AppShellProps) {
  const [theme, maintenance, design, special, colorMode, teamChannels, signupPrompt] = await Promise.all([
    getResolvedThemeForPreference(user.themePreference),
    getMaintenanceSettings(),
    getAppDesign(),
    getActiveSpecial(),
    getColorMode(),
    getMemberTeams(user.id),
    // From Wednesday 15:00 until answered: "bist du dabei?" pops up on every page.
    getOpenSignupPrompt(user.id).catch(() => null),
  ]);
  const canManageAdministration = hasPermission(
    user.roles,
    Permission.ManageAdministration,
  );

  return (
    <ThemeSurface config={theme.config} mode={design === "remake" ? colorModeToThemeMode(colorMode) : theme.mode} design={design} special={special}>
      <div className="app-shell flex min-h-screen">
        <Sidebar user={user} settings={theme.config.navigationSettings} teamChannels={teamChannels} />
        <div className="min-w-0 flex-1">
          <Topbar user={user} unreadNotifications={user.unreadNotificationCount} maintenanceEnabled={maintenance.enabled} />
          {maintenance.enabled ? (
            <p role="status" className="flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/15 px-4 py-2 text-center text-xs font-bold text-amber-100 sm:text-sm">
              <Construction size={16} className="shrink-0" />
              Wartungsmodus aktiv – nur Inhaber, Co-Inhaber und Head of FRL Race Control sehen die App. Alle anderen sehen die Update-Seite.
            </p>
          ) : null}
          {/* Only top padding here: the bottom space comes from mobile-safe-bottom (room for the phone menu bar). */}
          <main className="app-content mobile-safe-bottom min-h-[calc(100vh-4rem)] px-4 pt-5 sm:px-6 sm:pt-7 lg:px-8 lg:pb-9 lg:pt-9">
            <div className="page-container">{children}</div>
          </main>
        </div>
        <MobileNavigation
          user={user}
          canManageAdministration={canManageAdministration}
          settings={theme.config.navigationSettings}
          teamChannels={teamChannels}
        />
        {signupPrompt ? <SignupPrompt key={signupPrompt.scheduleId} prompt={signupPrompt} /> : null}
        <WelcomeTour
          firstName={user.displayName.trim().split(/\s+/)[0] ?? ""}
          steps={buildGuide(user.roles)}
        />
      </div>
    </ThemeSurface>
  );
}
