import Link from "next/link";
import { notFound } from "next/navigation";
import { Sparkles } from "lucide-react";
import SeasonWrappedStory from "@/components/wrapped/SeasonWrappedStory";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { canManageWrapped } from "@/lib/wrapped/access";
import { getArchiveSeasonFinance, parseArchiveWrappedKey } from "@/lib/wrapped/archive";
import { driverIdForUser, getDriverWrapped, getSeasonWrapped, getWrappedSeason } from "@/lib/wrapped/queries";

export const metadata = { title: "FRL Wrapped – Saison" };

type SeasonWrappedPageProps = { params: Promise<{ seasonId: string }> };

/** The whole season (all leagues) – visible to everyone once the season's Wrapped is published. */
export default async function SeasonWrappedPage({ params }: SeasonWrappedPageProps) {
  const user = await requireAuthenticatedUser();
  const seasonId = decodeURIComponent((await params).seasonId);
  if (!/^a?\d{1,9}$/.test(seasonId)) return notFound();
  const staff = canManageWrapped(user.roles);
  const season = await getWrappedSeason(seasonId);
  if (!season || (!season.publishedAt && !staff)) return notFound();

  const archiveNumber = parseArchiveWrappedKey(seasonId);
  const [data, finance, myDriverId] = await Promise.all([
    getSeasonWrapped(seasonId),
    archiveNumber !== null ? getArchiveSeasonFinance(archiveNumber) : Promise.resolve(null),
    driverIdForUser(user.id),
  ]);
  const closeHref = staff && !season.publishedAt ? `/admin/wrapped?season=${seasonId}` : "/wrapped";
  if (!data) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <Sparkles className="mx-auto text-[var(--color-primary)]" size={32} />
        <h1 className="mt-4 text-2xl font-black text-white">Noch keine Rennen in {season.name}</h1>
        <Link href={closeHref} className="wizard-secondary-button mt-6 inline-flex">Zurück</Link>
      </div>
    );
  }
  const mine = myDriverId ? await getDriverWrapped(seasonId, myDriverId) : null;
  return (
    <SeasonWrappedStory
      data={data}
      finance={finance}
      seasonName={season.name}
      preview={!season.publishedAt}
      closeHref={closeHref}
      driverHref={mine ? `/wrapped/${seasonId}` : null}
    />
  );
}
