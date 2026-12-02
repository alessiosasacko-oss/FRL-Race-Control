import Image from "next/image";
import Link from "next/link";
import { Bell, ClipboardPen } from "lucide-react";
import GlobalSearch from "@/components/search/GlobalSearch";
import { roleLabels } from "@/domain";
import { hasPermission, Permission } from "@/lib/auth/permissions";
import type { AuthenticatedUser } from "@/lib/auth/session";
import MaintenanceToggle from "@/components/maintenance/MaintenanceToggle";
import DiscordRefreshButton from "./DiscordRefreshButton";
import RouteContext from "./RouteContext";

type TopbarProps = {
  user: AuthenticatedUser;
  unreadNotifications: number;
  teamChannels?: ReadonlyArray<{ id: number; name: string }>;
  maintenanceEnabled?: boolean;
};

export default function Topbar({
  user,
  unreadNotifications,
  teamChannels = [],
  maintenanceEnabled = false,
}: TopbarProps) {
  const canEnterResults = hasPermission(user.roles, Permission.ManageResults);
  const canRefreshDiscord = hasPermission(user.roles, Permission.ManageAdministration);
  const canToggleMaintenance = hasPermission(user.roles, Permission.ManageMaintenance);

  return (
    <header className="app-topbar sticky top-0 z-40 flex min-h-16 min-w-0 items-center justify-between gap-2 border-b px-3 py-2 sm:gap-3 sm:px-6 lg:px-8">
      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
        <Image
          src="/images/frl-logo.png"
          alt=""
          width={34}
          height={34}
          className="rounded-md lg:hidden"
        />
        <RouteContext teamChannels={teamChannels} />
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        {canEnterResults ? (
          <Link
            href="/admin/results"
            className="wizard-primary-button hidden !min-h-10 !px-4 md:inline-flex"
          >
            <ClipboardPen size={16} />
            Ergebnis eintragen
          </Link>
        ) : null}
        <GlobalSearch />
        {canToggleMaintenance ? <MaintenanceToggle enabled={maintenanceEnabled} /> : null}
        {canRefreshDiscord ? <DiscordRefreshButton /> : null}
        <Link
          href="/notifications"
          aria-label="Benachrichtigungen öffnen"
          className="topbar-action relative flex size-11 items-center justify-center rounded-md border transition"
        >
          <Bell size={18} />
          {unreadNotifications > 0 ? (
            <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-sm bg-[var(--color-primary)] px-1 text-[10px] font-black text-white">
              {unreadNotifications > 99 ? "99+" : unreadNotifications}
            </span>
          ) : null}
        </Link>
        <Link
          href="/profile"
          aria-label="Profil öffnen"
          className="topbar-action flex size-11 shrink-0 items-center justify-center gap-3 rounded-md border p-1.5 transition lg:min-h-11 lg:w-auto lg:px-2.5 lg:py-1.5"
        >
          {user.avatarUrl ? (
            <Image
              src={user.avatarUrl}
              alt=""
              width={32}
              height={32}
              className="size-8 rounded object-cover"
            />
          ) : (
            <span className="flex size-8 items-center justify-center rounded bg-[var(--color-primary)] text-xs font-black text-white">
              {user.displayName.slice(0, 1).toUpperCase()}
            </span>
          )}
          <span className="hidden min-w-0 lg:block">
            <span className="block max-w-36 truncate text-xs font-bold text-white">
              {user.displayName}
            </span>
            <span className="block max-w-36 truncate text-[0.62rem] font-semibold uppercase tracking-[0.08em] text-slate-400">
              {roleLabels[user.roles[0]]}
            </span>
          </span>
        </Link>
      </div>
    </header>
  );
}
