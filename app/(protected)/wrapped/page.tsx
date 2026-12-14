import Link from "next/link";
import { Sparkles, Trophy, UserRound } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { canManageWrapped } from "@/lib/wrapped/access";
import { listMyPublishedWrapped, listWrappedSeasons } from "@/lib/wrapped/queries";

export const metadata = { title: "FRL Wrapped" };

export default async function WrappedOverviewPage() {
  const user = await requireAuthenticatedUser();
  const [mine, seasons] = await Promise.all([listMyPublishedWrapped(user.id), listWrappedSeasons()]);
  const published = seasons.filter((season) => season.publishedAt);
  const myKeys = new Set(mine.map((item) => item.seasonId));

  return (
    <div className="space-y-6">
      <PageHeader title="FRL Wrapped" icon={Sparkles} subtitle="Deine Saison und die ganze Saison in Zahlen – jeweils zum Saisonende.">
        {canManageWrapped(user.roles) ? (
          <Link href="/admin/wrapped" className="wizard-secondary-button">
            Verwalten
          </Link>
        ) : null}
      </PageHeader>
      {published.length === 0 ? (
        <p className="master-card text-slate-400">Noch kein FRL Wrapped veröffentlicht. Es kommt, sobald die Saison abgeschlossen ist.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {published.map((season) => (
            <li key={season.id} className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)] p-4">
              <p className="flex items-center gap-2 text-xl font-black italic text-white">
                <Sparkles className="shrink-0 text-[var(--color-primary)]" size={20} aria-hidden="true" />
                {season.name}
              </p>
              <p className="mt-1 text-xs text-slate-400">{season.leagues.join(" · ")}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <Link href={`/wrapped/${season.id}/saison`} className="wizard-secondary-button min-h-11 justify-center">
                  <Trophy size={17} />
                  Die Saison
                </Link>
                {myKeys.has(season.id) ? (
                  <Link href={`/wrapped/${season.id}`} className="wizard-primary-button min-h-11 justify-center">
                    <UserRound size={17} />
                    Mein Wrapped
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
