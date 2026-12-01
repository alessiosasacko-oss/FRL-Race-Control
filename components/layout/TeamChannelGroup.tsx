"use client";

import Link from "next/link";
import { Hash, Shield } from "lucide-react";
import ActiveNavLink from "./ActiveNavLink";

export type TeamChannelList = {
  /** Owners/admins see every team, members only their own. */
  seeAll: boolean;
  channels: ReadonlyArray<{ id: number; name: string; shortName: string; color: string }>;
};

/**
 * One navigation entry per team ("channel"). A Cadillac driver only sees Cadillac,
 * owners see all teams.
 */
export default function TeamChannelGroup({
  pathname,
  teamChannels,
  compact = false,
  onNavigate,
}: {
  pathname: string;
  teamChannels: TeamChannelList;
  compact?: boolean;
  onNavigate?: () => void;
}) {
  const { seeAll, channels } = teamChannels;
  const label = seeAll ? "Team-Channels" : channels.length > 1 ? "Meine Teams" : "Mein Team";

  return (
    <section>
      <div className="sidebar-group-label mb-1.5 flex items-center gap-2 px-3">
        <p className="text-[0.6rem] font-bold uppercase tracking-[0.2em] text-slate-500">{label}</p>
      </div>
      <div className="space-y-0.5">
        {channels.length === 0 ? (
          <ActiveNavLink href="/team" name="Mein Team" icon={Shield} active={pathname === "/team" || pathname.startsWith("/team/")} compact={compact} onNavigate={onNavigate} />
        ) : (
          channels.map((team) => {
            const href = `/team/${team.id}`;
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={team.id}
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                title={team.name}
                className={`group relative flex min-h-11 items-center gap-3 px-3 transition ${compact || seeAll ? "py-1.5 text-[0.8rem]" : "py-2 text-[0.86rem]"} ${active ? "nav-link-active font-bold" : "nav-link-idle font-semibold"}`}
              >
                <span className="absolute inset-y-1.5 left-0 w-[3px]" style={{ backgroundColor: active ? team.color : "transparent" }} />
                <span className="flex size-7 shrink-0 items-center justify-center">
                  {seeAll
                    ? <Hash size={15} aria-hidden="true" style={{ color: team.color }} />
                    : <span aria-hidden="true" className="size-3 rounded-full" style={{ backgroundColor: team.color }} />}
                </span>
                <span className="truncate">{team.name}</span>
              </Link>
            );
          })
        )}
      </div>
    </section>
  );
}
