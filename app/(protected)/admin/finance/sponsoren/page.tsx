import { redirect } from "next/navigation";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Sponsoren sind jetzt ein eigener Bereich: /admin/sponsoren */
export default async function LegacySponsorRedirect({ searchParams }: Props) {
  const raw = await searchParams;
  const seasonId = Array.isArray(raw.seasonId) ? raw.seasonId[0] : raw.seasonId;
  redirect(seasonId && /^\d+$/.test(seasonId) ? `/admin/sponsoren?seasonId=${seasonId}` : "/admin/sponsoren");
}
