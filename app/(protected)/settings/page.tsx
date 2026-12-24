import Link from "next/link";
import { FileText, RefreshCw, ShieldCheck } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import SettingsForms from "@/components/settings/SettingsForms";
import LoginSecurityPanel from "@/components/settings/LoginSecurityPanel";
import DesignSwitchPanel from "@/components/settings/DesignSwitchPanel";
import { getAppDesign, getColorMode } from "@/lib/design/app-design-server";
import { getAppLook } from "@/lib/design/app-look-server";
import { activeSpecial, appSpecialInfo } from "@/lib/design/app-look";
import { getPrismaClient } from "@/lib/db/prisma";
import { emailConfigured } from "@/lib/email/send-now";
import { twitchSignInConfigured } from "@/lib/twitch/account-link";
import PwaInstallPanel from "@/components/pwa/PwaInstallPanel";
import GlobeStartPanel from "@/components/settings/GlobeStartPanel";
import PushPanel from "@/components/push/PushPanel";
import { roleLabels } from "@/domain";
import { reconnectDiscordAccount } from "@/lib/auth/actions";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getSettingsPageData } from "@/lib/settings/queries";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ twitch?: string }> }) {
  const user = await requireAuthenticatedUser();
  const { twitch: twitchParam } = await searchParams;
  const [data, login, design, look, colorMode] = await Promise.all([
    getSettingsPageData(user.id),
    getPrismaClient().user.findUnique({
      where: { id: user.id },
      select: {
        email: true,
        passwordHash: true,
        passwordUpdatedAt: true,
        accounts: { where: { provider: "twitch" }, select: { id: true }, take: 1 },
        driver: { select: { twitchLogin: true } },
      },
    }),
    getAppDesign(),
    getAppLook(),
    getColorMode(),
  ]);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-white">
            Einstellungen
          </h1>
          <p className="mt-2 text-slate-400">
            Profil, Benachrichtigungen, Darstellung und Sicherheit.
          </p>
        </div>
        <PushPanel publicKey={process.env.VAPID_PUBLIC_KEY?.trim() || null} />
        <SettingsForms data={data} />
        <DesignSwitchPanel current={design} colorMode={colorMode} locked={look.lockDesign} special={(() => { const live = activeSpecial(look); return live ? appSpecialInfo[live].label : null; })()} />
        <GlobeStartPanel />
        <PwaInstallPanel />
        <LoginSecurityPanel
          email={login?.email ?? null}
          hasPassword={Boolean(login?.passwordHash)}
          passwordUpdatedAt={login?.passwordUpdatedAt?.toISOString() ?? null}
          mailReady={emailConfigured()}
          twitch={{
            available: twitchSignInConfigured(),
            linked: Boolean(login?.accounts.length),
            channel: login?.driver?.twitchLogin ?? null,
            justLinked: twitchParam === "verbunden",
          }}
        />
        <section className="master-card">
          <div className="flex items-start gap-3">
            <span className="rounded-xl bg-green-500/15 p-3 text-green-400">
              <ShieldCheck size={22} />
            </span>
            <div>
              <h2 className="text-xl font-semibold text-white">
                Sicherheit
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Authentifizierung und aktuelle Berechtigungen
              </p>
            </div>
          </div>
          <dl className="mt-6 grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/30 p-4">
              <dt className="text-xs uppercase tracking-widest text-slate-500">
                Discord
              </dt>
              <dd className="mt-2 text-white">
                {data.user.discordVerifiedAt
                  ? `Verifiziert · ${data.user.discordGlobalName ?? data.user.discordUsername ?? data.user.discordId}`
                  : "Nicht verbunden"}
              </dd>
              {data.user.discordGuildNickname ? (
                <p className="mt-1 text-xs text-slate-500">
                  Servername: {data.user.discordGuildNickname}
                </p>
              ) : null}
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/30 p-4">
              <dt className="text-xs uppercase tracking-widest text-slate-500">
                E-Mail
              </dt>
              <dd className="mt-2 break-all text-white">
                {data.user.email ?? "Nicht hinterlegt"}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/30 p-4">
              <dt className="text-xs uppercase tracking-widest text-slate-500">
                Rollen
              </dt>
              <dd className="mt-2 text-white">
                {data.user.roles.map((role) => roleLabels[role]).join(", ")}
              </dd>
            </div>
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <form action={reconnectDiscordAccount}>
              <button className="wizard-secondary-button">
                <RefreshCw size={17} />
                Discord-Verbindung erneut bestätigen
              </button>
            </form>
            <Link href="/datenschutz" className="wizard-secondary-button">
              <ShieldCheck size={17} />
              Datenschutzerklärung
            </Link>
            <Link href="/impressum" className="wizard-secondary-button">
              <FileText size={17} />
              Impressum
            </Link>
          </div>
        </section>
      </div>
    </AppLayout>
  );
}
