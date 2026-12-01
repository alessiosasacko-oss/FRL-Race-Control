import Link from "next/link";
import type { CSSProperties } from "react";
import { redirect } from "next/navigation";
import { ArrowRight, Shield } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import EmptyState from "@/components/ui/EmptyState";
import PageHeader from "@/components/ui/PageHeader";
import TeamLogo from "@/components/teams/TeamLogo";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getAccessibleTeams } from "@/lib/teams/setup-queries";
import { teamAccessLabels } from "@/lib/teams/team-access";

type AccentStyle = CSSProperties & Record<`--${string}`, string>;

export default async function TeamAreaIndexPage() {
  const user = await requireAuthenticatedUser();
  const teams = await getAccessibleTeams(user);
  const ownTeams = teams.filter((team) => team.reason !== "ADMIN");
  if (ownTeams.length === 1 && teams.length === 1) redirect(`/team/${ownTeams[0].id}`);

  return (
    <AppLayout>
      <div className="page-stack">
        <PageHeader
          title={teams.some((team) => team.reason === "ADMIN") ? "Team-Channels" : "Mein Team"}
          eyebrow="Team-Bereich"
          subtitle="Jedes Team hat seinen eigenen Channel mit Setups, Screenshots und Videos. Fahrer und Teamchefs sehen nur ihr eigenes Team, Inhaber sehen alle."
          icon={Shield}
        />
        {teams.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {teams.map((team) => (
              <Link
                key={team.id}
                href={`/team/${team.id}`}
                className="surface-panel group relative flex min-h-20 items-center gap-4 overflow-hidden p-4 transition hover:border-slate-500"
                style={{ "--team-color": team.color } as AccentStyle}
              >
                <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-[var(--team-color)]" />
                <TeamLogo logoUrl={team.logoUrl} teamName={team.name} shortName={team.shortName} primaryColor={team.color} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-black uppercase text-white">{team.name}</span>
                  <span className="text-xs font-semibold uppercase tracking-[0.1em] text-slate-500">{teamAccessLabels[team.reason]}</span>
                </span>
                <ArrowRight size={18} className="text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-white" />
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Shield size={22} />}
            title="Kein Team zugeordnet"
            description="Sobald du in der App einem Team zugeordnet bist oder auf Discord die Team-Rolle hast, erscheint hier dein Team-Bereich."
          />
        )}
      </div>
    </AppLayout>
  );
}
