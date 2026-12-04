import Link from "next/link";
import { redirect } from "next/navigation";
import { Sparkles } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { canManageWrapped } from "@/lib/wrapped/access";
import { listMyPublishedWrapped } from "@/lib/wrapped/queries";

export const metadata = { title: "FRL Wrapped" };

export default async function WrappedOverviewPage() {
  const user = await requireAuthenticatedUser();
  const mine = await listMyPublishedWrapped(user.id);
  if (mine.length === 1) redirect(`/wrapped/${mine[0].seasonId}`);

  return (
    <div className="space-y-6">
      <PageHeader
        title="FRL Wrapped"
        icon={Sparkles}
        subtitle="Deine Saison in Zahlen – jeweils zum Saisonende."
      >
        {canManageWrapped(user.roles) ? (
          <Link href="/admin/wrapped" className="wizard-secondary-button">
            Verwalten
          </Link>
        ) : null}
      </PageHeader>
      {mine.length === 0 ? (
        <p className="master-card text-slate-400">
          Noch kein FRL Wrapped für dich. Es kommt, sobald die Saison abgeschlossen ist.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {mine.map((item) => (
            <li key={item.seasonId}>
              <Link
                href={`/wrapped/${item.seasonId}`}
                className="flex min-h-20 items-center justify-between rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)] px-5 py-4 transition hover:border-[var(--color-primary)]"
              >
                <span className="text-xl font-black italic text-white">{item.seasonName}</span>
                <Sparkles className="text-[var(--color-primary)]" size={22} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
