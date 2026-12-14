import Link from "next/link";
import { Sparkles } from "lucide-react";
import CareerWrappedStory from "@/components/wrapped/CareerWrappedStory";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";
import { canManageWrapped } from "@/lib/wrapped/access";
import { getCareerWrapped } from "@/lib/wrapped/career-queries";
import { driverIdForUser, listDriverWrappedReleases, listWrappedSeasons } from "@/lib/wrapped/queries";

export const metadata = { title: "FRL Wrapped – Karriere" };

type CareerPageProps = { searchParams: Promise<{ driver?: string }> };

function Message({ title, text, href }: { title: string; text: string; href: string }) {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <Sparkles className="mx-auto text-[var(--color-primary)]" size={32} />
      <h1 className="mt-4 text-2xl font-black text-white">{title}</h1>
      <p className="mt-2 text-slate-400">{text}</p>
      <Link href={href} className="wizard-secondary-button mt-6 inline-flex">Zurück</Link>
    </div>
  );
}

/** The whole career of the signed-in driver (staff: any driver via ?driver=). */
export default async function CareerWrappedPage({ searchParams }: CareerPageProps) {
  const user = await requireAuthenticatedUser();
  const staff = canManageWrapped(user.roles);
  const { driver } = await searchParams;
  // Drivers get their career recap once a Wrapped has been released; the team can always preview.
  const previewId = staff && driver && /^\d+$/.test(driver) ? Number(driver) : null;
  const closeHref = previewId ? "/admin/wrapped" : "/wrapped";
  const driverId = previewId ?? (await driverIdForUser(user.id));
  const released =
    (await listWrappedSeasons()).some((season) => season.publishedAt) || (driverId !== null && (await listDriverWrappedReleases(driverId)).length > 0);
  if (!released && !staff) return <Message title="Noch nicht freigegeben" text="Dein Karriere-Rückblick kommt mit dem nächsten FRL Wrapped." href="/profile" />;

  if (!driverId) return <Message title="Kein Fahrerprofil" text="Mit deinem Konto ist noch kein Fahrer verbunden." href={closeHref} />;

  const [data, team] = await Promise.all([
    getCareerWrapped(driverId),
    getPrismaClient().driver.findUnique({ where: { id: driverId }, select: { team: { select: { color: true } } } }),
  ]);
  if (!data) return <Message title="Noch keine Rennen" text="Für diesen Fahrer gibt es noch keine gewerteten Rennen." href={closeHref} />;
  return <CareerWrappedStory data={data} color={team?.team?.color ?? null} preview={!released} closeHref={closeHref} />;
}
