import { cookies, headers } from "next/headers";
import { after } from "next/server";
import ThemeSurface from "@/components/design/ThemeSurface";
import MaintenanceScreen from "@/components/maintenance/MaintenanceScreen";
import ProfilePreviewShell from "@/components/maintenance/ProfilePreviewShell";
import { getActiveSpecial, getAppDesign, getColorMode } from "@/lib/design/app-design-server";
import { colorModeToThemeMode } from "@/lib/design/app-design";
import { isProfilePreviewPath, PATHNAME_HEADER, PREVIEW_TEST_COOKIE } from "@/lib/maintenance/content";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getResolvedThemeForPreference } from "@/lib/design/queries";
import { maybeRunAutomationJobs } from "@/lib/automation/runner";
import { maybeRunMemberSync } from "@/lib/discord/member-sync";
import { bypassesMaintenance, getMaintenanceSettings } from "@/lib/maintenance/maintenance";
import DeferredAppAutoRefresh from "@/components/live/DeferredAppAutoRefresh";
import AppShell from "@/components/layout/AppShell";
import StartIntro from "@/components/intro/StartIntro";
import { getStartIntroData } from "@/lib/intro/start-intro";
import { GLOBE_START_COOKIE, GLOBE_START_OFF } from "@/lib/intro/globe-start";
import NavigationFeedback from "@/components/layout/NavigationFeedback";
import PrivacyConsentScreen from "@/components/privacy/PrivacyConsentScreen";
import PrivacyCookieSync from "@/components/privacy/PrivacyCookieSync";
import { hasAcceptedPrivacy } from "@/lib/privacy/consent";
import { PRIVACY_COOKIE, privacyCookieValue } from "@/lib/privacy/policy";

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

  // Start animation (earth → next race): loaded alongside the rest, shown once per app session.
  const introData = getStartIntroData(user.id);

  const staff = bypassesMaintenance(user.roles);
  const inMaintenance = maintenance.enabled && !staff;
  // Profil-Vorschau (works on its own, with or without Wartungsmodus): everyone except staff may only
  // check their own profile and the settings – no early access to the rest of the app.
  const previewTest = staff && (await cookies()).get(PREVIEW_TEST_COOKIE)?.value === "1";
  const profilePreview = (!staff && maintenance.profilePreview) || previewTest;
  const pathname = profilePreview ? (await headers()).get(PATHNAME_HEADER) : null;
  // No redirect() here: a redirect thrown from the layout during a client-side navigation (the installed
  // app opens /start → /dashboard that way) left a black screen. The page is swapped for a short notice
  // instead and ProfilePreviewGuard moves on to /profile in the browser.
  const previewBlocked = profilePreview && (!pathname || !isProfilePreviewPath(pathname));

  // Wartungsmodus: everyone except Inhaber, Co-Inhaber and Race-Control Staff only sees the update page.
  if (inMaintenance && !profilePreview) {
    const theme = await getResolvedThemeForPreference(user.themePreference);
    return (
      <ThemeSurface config={theme.config} mode={theme.mode}>
        <MaintenanceScreen title={maintenance.title} message={maintenance.message} backgroundUrl={maintenance.backgroundUrl} displayName={user.displayName} />
      </ThemeSurface>
    );
  }

  // Datenschutz: once per user (and again after each policy update) before the app opens.
  const consentCookie = privacyCookieValue(user.id);
  const cookieAccepted = (await cookies()).get(PRIVACY_COOKIE)?.value === consentCookie;
  if (!cookieAccepted && !(await hasAcceptedPrivacy(user.id))) {
    const theme = await getResolvedThemeForPreference(user.themePreference);
    return (
      <ThemeSurface config={theme.config} mode={theme.mode}>
        <PrivacyConsentScreen displayName={user.displayName} />
      </ThemeSurface>
    );
  }

  if (profilePreview) {
    // Same look as the normal app (AppShell), so the profile and settings pages render exactly as usual.
    const [theme, design, special, colorMode] = await Promise.all([
      getResolvedThemeForPreference(user.themePreference),
      getAppDesign(),
      getActiveSpecial(),
      getColorMode(),
    ]);
    return (
      <ThemeSurface config={theme.config} mode={design === "remake" ? colorModeToThemeMode(colorMode) : theme.mode} design={design} special={special}>
        {cookieAccepted ? null : <PrivacyCookieSync name={PRIVACY_COOKIE} value={consentCookie} />}
        <ProfilePreviewShell pathname={pathname} displayName={user.displayName} testMode={previewTest} blocked={previewBlocked}>
          {!previewBlocked ? children : (
            <p className="surface-panel p-5 text-sm text-slate-300">
              Während der Vorschau kannst du nur dein <a href="/profile" className="font-bold text-blue-300 underline">Profil</a> und die <a href="/settings" className="font-bold text-blue-300 underline">Einstellungen</a> öffnen.
            </p>
          )}
        </ProfilePreviewShell>
        <NavigationFeedback />
      </ThemeSurface>
    );
  }

  // Switched off in the settings (per device): no intro.
  const intro = (await cookies()).get(GLOBE_START_COOKIE)?.value === GLOBE_START_OFF ? null : await introData;
  return (
    <AppShell user={user}>
      {intro ? <StartIntro data={intro} /> : null}
      {cookieAccepted ? null : <PrivacyCookieSync name={PRIVACY_COOKIE} value={consentCookie} />}
      {children}
      <NavigationFeedback />
      <DeferredAppAutoRefresh />
    </AppShell>
  );
}
