"use client";

import Image from "next/image";
import Link from "next/link";
import { Crown, LogOut, PanelLeftClose, PanelLeftOpen, Settings, Shield, User, CalendarCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { roleLabels } from "@/domain";
import { signOutCurrentUser } from "@/lib/auth/actions";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import type { AuthenticatedUser } from "@/lib/auth/session";
import type { NavigationSettings } from "@/lib/design/theme";
import { useState } from "react";
import { usePathname } from "next/navigation";
import ActiveNavLink from "./ActiveNavLink";
import {
  administrationNavigationItems,
  recorderNavigationItem,
  driverNavigationItems,
  leagueNavigationItems,
} from "./navigation";

type SidebarProps = {
  user: AuthenticatedUser;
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

export default function Sidebar({ user, settings, teamChannels = [] }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();
  const canManageAdministration = hasPermission(
    user.roles,
    Permission.ManageAdministration,
  );

  return (
    <aside data-collapsed={collapsed ? "true" : "false"} className="app-sidebar sticky top-0 hidden h-dvh w-[16rem] shrink-0 flex-col border-r transition-[width] lg:flex">
      <div className={collapsed ? "px-2 pb-3 pt-4" : "px-4 pb-4 pt-5"}>
        {/* Collapsed (76 px) the logo and the open button sit on top of each other, so the button stays visible. */}
        <div className={collapsed ? "flex flex-col items-center gap-2" : "flex items-center gap-3"}>
          <Image
            src="/images/frl-logo.png"
            alt="FRL"
            width={collapsed ? 34 : settings.logoSize === "SMALL" ? 34 : settings.logoSize === "LARGE" ? 50 : 42}
            height={collapsed ? 34 : settings.logoSize === "SMALL" ? 34 : settings.logoSize === "LARGE" ? 50 : 42}
            className="rounded-md"
          />
          <p className="sidebar-copy flex min-w-0 items-center gap-2 whitespace-nowrap text-[0.82rem] font-black uppercase leading-none tracking-[0.12em] text-white">
            <span aria-hidden="true" className="h-3 w-1 shrink-0 -skew-x-12 bg-[var(--color-primary)]" />
            Race Control
          </p>
          {settings.collapsible ? (
            <button type="button" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? "Sidebar ausklappen" : "Sidebar einklappen"} title={collapsed ? "Sidebar ausklappen" : "Sidebar einklappen"} className={`flex size-11 shrink-0 items-center justify-center rounded-md transition hover:bg-white/5 hover:text-[var(--color-text)] ${collapsed ? "border border-white/10 bg-white/[0.04] text-[var(--color-text)]" : "ml-auto text-[var(--color-text-muted)]"}`}>
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
          ) : null}
        </div>
      </div>

      <nav className="sidebar-nav flex-1 space-y-6 overflow-y-auto px-3 pb-5 pt-2">
        <SidebarGroup pathname={pathname} label="Rennbetrieb" items={driverNavigationItems.filter((item) => hasPermission(user.roles, item.permission))} />
        {teamChannels.length ? (
          <SidebarGroup
            pathname={pathname}
            label="Mein Team"
            items={teamChannels.flatMap((team) => [
              { name: team.name, href: `/teamchannel/${team.id}`, icon: CalendarCheck, permission: Permission.ViewRaceControl },
              ...(team.principal ? [{ name: `${team.name} · Teamchef`, href: `/teamchef/${team.id}`, icon: Shield, permission: Permission.ViewRaceControl }] : []),
            ])}
          />
        ) : null}
        <SidebarGroup pathname={pathname} label="Paddock" items={leagueNavigationItems.filter((item) => hasPermission(user.roles, item.permission))} />
        {canManageAdministration || hasPermission(user.roles, recorderNavigationItem.permission) ? (
          <SidebarGroup
            pathname={pathname}
            label="Race Control"
            items={canManageAdministration ? administrationNavigationItems.filter((item) => hasPermission(user.roles, item.permission)) : [recorderNavigationItem]}
            compact
            special
          />
        ) : null}
      </nav>

      <div className="sidebar-profile border-t border-white/[0.06] p-3">
        <div className="flex items-center gap-3 px-1 py-1.5">
          {user.avatarUrl ? (
            <Image
              src={user.avatarUrl}
              alt=""
              width={40}
              height={40}
              className="size-10 rounded-md object-cover"
            />
          ) : (
            <div className="flex size-10 items-center justify-center rounded-md bg-[var(--color-primary)] text-white">
              <User size={18} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-white">
              {user.displayName}
            </p>
            <p className="mt-0.5 truncate text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-slate-400">
              {user.roles.map((role) => roleLabels[role]).join(" · ")}
            </p>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1">
          <Link
            href="/profile"
            aria-label="Profil"
            title="Profil"
            className="flex min-h-11 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/5 hover:text-white"
          >
            <User size={17} />
          </Link>
          <Link
            href="/settings"
            aria-label="Einstellungen"
            title="Einstellungen"
            className="flex min-h-11 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/5 hover:text-white"
          >
            <Settings size={17} />
          </Link>
          <form action={signOutCurrentUser} className="contents">
            <button
              type="submit"
              aria-label="Abmelden"
              title="Abmelden"
              className="flex min-h-11 w-full items-center justify-center rounded-md text-slate-400 transition hover:bg-red-500/10 hover:text-red-300"
            >
              <LogOut size={17} />
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}

function SidebarGroup({
  pathname,
  label,
  items,
  compact = false,
  special = false,
}: {
  pathname: string;
  label: string;
  items: ReadonlyArray<NavigationItem>;
  compact?: boolean;
  special?: boolean;
}) {
  return (
    <section>
      <div className="sidebar-group-label mb-1.5 flex items-center gap-2 px-3">
        {special ? <Crown size={11} className="text-violet-400" /> : null}
        <p
          className={`text-[0.6rem] font-bold uppercase tracking-[0.2em] ${
            special ? "text-violet-300/80" : "text-slate-500"
          }`}
        >
          {label}
        </p>
      </div>
      <div className="space-y-0.5">
        {items.map((item) => (
          <ActiveNavLink
            key={item.href}
            {...item}
            active={item.href === "/dashboard" || item.href === "/admin" ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`)}
            compact={compact}
          />
        ))}
      </div>
    </section>
  );
}
