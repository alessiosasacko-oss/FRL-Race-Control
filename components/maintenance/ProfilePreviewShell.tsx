import Image from "next/image";
import { LogOut, Settings, UserRound } from "lucide-react";
import { signOutCurrentUser } from "@/lib/auth/actions";
import { endPreviewTestAction } from "@/lib/maintenance/actions";
import ProfilePreviewGuard from "./ProfilePreviewGuard";

/**
 * Wartungsmodus mit Profil-Vorschau: drivers only see their own profile and the settings,
 * without the app navigation. Same pages on every screen size; touch targets ≥ 44 px.
 */
export default function ProfilePreviewShell({ children, pathname, displayName, testMode = false, blocked = false }: { children: React.ReactNode; pathname: string | null; displayName: string; testMode?: boolean; blocked?: boolean }) {
  const tabs = [
    { href: "/profile", label: "Mein Profil", icon: UserRound },
    { href: "/settings", label: "Einstellungen", icon: Settings },
  ];

  return (
    <div className="app-shell min-h-dvh overflow-x-hidden">
      <header className="app-topbar sticky top-0 z-30 border-b">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2 sm:gap-3 sm:px-6">
          <Image src="/images/frl-logo.png" alt="FRL" width={36} height={36} className="size-9 shrink-0 rounded-lg" priority />
          <nav aria-label="Vorschau" className="flex min-w-0 flex-1 gap-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = pathname === tab.href || pathname?.startsWith(`${tab.href}/`);
              return (
                // eslint-disable-next-line @next/next/no-html-link-for-pages -- full page load, so the layout decides again for the new page

                <a
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold transition ${active ? "bg-[var(--color-primary)] text-white" : "text-[var(--color-text-muted)] hover:bg-white/5 hover:text-[var(--color-text)]"}`}
                >
                  <Icon size={18} className="shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </a>
              );
            })}
          </nav>
          <form action={signOutCurrentUser}>
            <button aria-label="Abmelden" title="Abmelden" className="inline-flex size-11 items-center justify-center rounded-xl text-slate-400 transition hover:bg-white/5 hover:text-white">
              <LogOut size={18} />
            </button>
          </form>
        </div>
      </header>

      {testMode ? (
        <form action={endPreviewTestAction} className="flex flex-wrap items-center justify-center gap-2 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-100 sm:text-sm">
          <span>Test: So sehen Fahrer die Profil-Vorschau.</span>
          <button className="inline-flex min-h-11 items-center rounded-xl bg-amber-500/25 px-3 font-black text-amber-50 hover:bg-amber-500/40">Test beenden</button>
        </form>
      ) : null}
      <p role="status" className="border-b border-blue-500/30 bg-blue-500/10 px-4 py-2.5 text-center text-xs font-semibold text-blue-100 sm:text-sm">
        Hey {displayName}! Die App wird gerade fertig gemacht. Prüfe schon mal dein Profil – stimmen Rennen, Siege und Podien? –
        und verbinde in den Einstellungen deinen Twitch-Account.
      </p>

      <main className="app-content px-4 pb-8 pt-5 sm:px-6 sm:pt-7 lg:px-8 lg:pb-9 lg:pt-9"><div className="page-container"><ProfilePreviewGuard serverBlocked={blocked}>{children}</ProfilePreviewGuard></div></main>
    </div>
  );
}
