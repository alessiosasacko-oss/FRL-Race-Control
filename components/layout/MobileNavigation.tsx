"use client";

import type { LucideIcon } from "lucide-react";
import { Menu, Settings, UserRound, X, Shield, CalendarCheck } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { roleLabels } from "@/domain";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import type { NavigationSettings } from "@/lib/design/theme";
import type { AuthenticatedUser } from "@/lib/auth/session";
import ActiveNavLink from "./ActiveNavLink";
import {
  administrationNavigationItems,
  recorderNavigationItem,
  driverNavigationItems,
  leagueNavigationItems,
} from "./navigation";

/** Short labels for the bottom bar so nothing gets cut off on small phones. */
const mobileLabels: Record<string, string> = {
  "/dashboard": "Start",
  "/championship": "WM",
  "/calendar": "Kalender",
  "/results": "Ergebnisse",
  "/notifications": "Meldungen",
};

type MobileNavigationProps = {
  user: AuthenticatedUser;
  canManageAdministration: boolean;
  settings: NavigationSettings;
  /** Teams the user leads – each one is its own channel, named after the team. */
  teamChannels?: ReadonlyArray<{ id: number; name: string; principal: boolean }>;
};

type NavigationItem = {
  name: string;
  href: string;
  icon: LucideIcon;
  permission: Permission;
};

function isCurrent(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function MobileNavigation({
  user,
  canManageAdministration,
  settings,
  teamChannels = [],
}: MobileNavigationProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // By address, not by position: new menu items must not shift the bottom bar.
  const byHref = (href: string) => [...driverNavigationItems, ...leagueNavigationItems].find((item) => item.href === href);
  const itemsById = {
    dashboard: byHref("/dashboard"),
    calendar: byHref("/calendar"),
    championship: byHref("/championship"),
    results: byHref("/results"),
    notifications: byHref("/notifications"),
    drivers: byHref("/drivers"),
    teams: byHref("/teams"),
  } as const;
  const configuredItems = settings.mobileItems
    .map((id) => id in itemsById ? itemsById[id as keyof typeof itemsById] : null)
    .filter(Boolean) as NavigationItem[];
  const visibleItems = configuredItems
    .filter((item) => hasPermission(user.roles, item.permission)).slice(0, 4);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, []);

  return (
    <>
      <nav
        aria-label="Mobile Hauptnavigation"
        className="app-mobile-nav fixed inset-x-0 bottom-0 z-50 grid border-t px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
        style={{ gridTemplateColumns: `repeat(${visibleItems.length + 1}, minmax(0, 1fr))` }}
      >
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = isCurrent(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`relative flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-[0.72rem] font-semibold transition ${
                  active ? "text-white" : "text-[var(--color-text-muted)]"
              }`}
            >
              {active ? (
                <span aria-hidden="true" className="absolute inset-x-3 top-0 h-[3px] bg-[var(--color-primary)]" />
              ) : null}
              <span className="flex h-7 min-w-10 items-center justify-center">
                <Icon size={19} className={active ? "text-[var(--color-primary)]" : undefined} />
              </span>
              <span className="max-w-full truncate">{mobileLabels[item.href] ?? item.name}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setOpen(true)}
          data-tour="more"
          aria-expanded={open}
          aria-controls="mobile-navigation-drawer"
          className="flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-[0.72rem] font-semibold text-[var(--color-text-muted)]"
        >
          <span className="flex h-7 min-w-10 items-center justify-center">
            <Menu size={20} />
          </span>
          Mehr
        </button>
      </nav>

      {open ? (
        <div
          className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-sm lg:hidden"
          role="presentation"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) setOpen(false);
          }}
        >
          <aside
            id="mobile-navigation-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Alle Bereiche"
            className="app-sidebar absolute inset-x-0 bottom-0 flex max-h-[min(88dvh,48rem)] flex-col rounded-t-2xl border-t shadow-2xl sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[min(90vw,23rem)] sm:rounded-none sm:border-l sm:border-t-0"
          >
            <header className="flex items-center justify-between border-b border-slate-800 p-5">
              <div className="flex items-center gap-3">
                <Image
                  src="/images/frl-logo.png"
                  alt=""
                  width={40}
                  height={40}
                  className="rounded-md"
                />
                <div>
                  <p className="font-black uppercase tracking-[0.04em] text-white">FRL Race Control</p>
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-slate-500">Alle Bereiche</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Navigation schließen"
                className="flex size-11 items-center justify-center rounded-md border border-slate-700 text-slate-300"
              >
                <X size={20} />
              </button>
            </header>

            <div className="flex-1 space-y-6 overflow-y-auto p-4">
              <NavigationGroup
                pathname={pathname}
                label="Rennbetrieb"
                items={driverNavigationItems.filter((item) => hasPermission(user.roles, item.permission))}
                onNavigate={() => setOpen(false)}
              />
              {teamChannels.length ? (
                <NavigationGroup
                  pathname={pathname}
                  label="Mein Team"
                  items={teamChannels.flatMap((team) => [
              { name: team.name, href: `/teamchannel/${team.id}`, icon: CalendarCheck, permission: Permission.ViewRaceControl },
              ...(team.principal ? [{ name: `${team.name} · Teamchef`, href: `/teamchef/${team.id}`, icon: Shield, permission: Permission.ViewRaceControl }] : []),
            ])}
                  onNavigate={() => setOpen(false)}
                />
              ) : null}
              <NavigationGroup
                pathname={pathname}
                label="Paddock"
                items={leagueNavigationItems.filter((item) => hasPermission(user.roles, item.permission))}
                onNavigate={() => setOpen(false)}
              />
              {canManageAdministration || hasPermission(user.roles, recorderNavigationItem.permission) ? (
                <NavigationGroup
                  pathname={pathname}
                  label="Race Control"
                  items={canManageAdministration ? administrationNavigationItems.filter((item) => hasPermission(user.roles, item.permission)) : [recorderNavigationItem]}
                  compact
                  onNavigate={() => setOpen(false)}
                />
              ) : null}
            </div>

            <div className="border-t border-slate-800 p-4">
              <Link
                href="/profile"
                onClick={() => setOpen(false)}
                className="flex min-h-14 items-center gap-3 rounded-md bg-white/[0.04] p-3"
              >
                {user.avatarUrl ? (
                  <Image
                    src={user.avatarUrl}
                    alt=""
                    width={40}
                    height={40}
                    className="size-10 rounded-md object-cover"
                  />
                ) : (
                  <span className="flex size-10 items-center justify-center rounded-md bg-[var(--color-primary)] text-white">
                    <UserRound size={19} />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-white">
                    {user.displayName}
                  </span>
                  <span className="block truncate text-xs text-slate-500">
                    {user.roles.map((role) => roleLabels[role]).join(" · ")}
                  </span>
                </span>
                <Settings size={17} className="text-slate-500" />
              </Link>
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}

function NavigationGroup({
  pathname,
  label,
  items,
  compact = false,
  onNavigate,
}: {
  pathname: string;
  label: string;
  items: ReadonlyArray<NavigationItem>;
  compact?: boolean;
  onNavigate: () => void;
}) {
  return (
    <section>
      <p className="mb-2 px-3 text-[0.6rem] font-bold uppercase tracking-[0.2em] text-slate-500">
        {label}
      </p>
      <div className="space-y-1">
        {items.map((item) => (
          <ActiveNavLink
            key={item.href}
            {...item}
            active={isCurrent(pathname, item.href)}
            compact={compact}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </section>
  );
}
