import Link from "next/link";
import { notFound } from "next/navigation";
import { Sparkles } from "lucide-react";
import WrappedStory from "@/components/wrapped/WrappedStory";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { canManageWrapped } from "@/lib/wrapped/access";
import { driverIdForUser, getDriverWrapped, getWrappedSeason } from "@/lib/wrapped/queries";

export const metadata = { title: "FRL Wrapped" };

type WrappedPageProps = {
  params: Promise<{ seasonId: string }>;
  searchParams: Promise<{ driver?: string }>;
};

function Message({ title, text, href, label }: { title: string; text: string; href: string; label: string }) {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <Sparkles className="mx-auto text-[var(--color-primary)]" size={32} />
      <h1 className="mt-4 text-2xl font-black text-white">{title}</h1>
      <p className="mt-2 text-slate-400">{text}</p>
      <Link href={href} className="wizard-secondary-button mt-6 inline-flex">
        {label}
      </Link>
    </div>
  );
}

export default async function WrappedPage({ params, searchParams }: WrappedPageProps) {
  const user = await requireAuthenticatedUser();
  const seasonId = decodeURIComponent((await params).seasonId);
  const { driver } = await searchParams;
  if (!/^a?\d{1,9}$/.test(seasonId)) return notFound();

  const staff = canManageWrapped(user.roles);
  const season = await getWrappedSeason(seasonId);
  // Before publishing, only the team can see anything – everyone else gets a plain 404.
  if (!season || (!season.publishedAt && !staff)) return notFound();

  // Staff preview: any driver of the season (archived names without app account have negative ids).
  const previewDriverId = staff && driver && /^-?\d+$/.test(driver) ? Number(driver) : null;
  const driverId = previewDriverId ?? (await driverIdForUser(user.id));
  const closeHref = previewDriverId ? `/admin/wrapped?season=${seasonId}` : "/profile";

  if (!driverId) {
    return (
      <Message
        title="Kein Fahrerprofil"
        text="FRL Wrapped gibt es für Fahrer. Mit deinem Konto ist noch kein Fahrer verbunden."
        href={closeHref}
        label="Zurück"
      />
    );
  }

  const data = await getDriverWrapped(seasonId, driverId);
  if (!data) {
    return (
      <Message
        title={`Kein Wrapped für ${season.name}`}
        text="In dieser Saison gibt es keine gewerteten Rennen von dir."
        href={closeHref}
        label="Zurück"
      />
    );
  }

  return <WrappedStory data={data} seasonName={season.name} preview={!season.publishedAt} closeHref={closeHref} />;
}
