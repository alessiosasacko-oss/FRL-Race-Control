import { redirect } from "next/navigation";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The finance archive now lives under Finanzen → Archiv. Old links keep working. */
export default async function FinanceArchiveRedirect({ searchParams }: Props) {
  const raw = (await searchParams).saison;
  const season = Number(Array.isArray(raw) ? raw[0] : raw);
  redirect(Number.isInteger(season) && season > 0 ? `/finance/archiv?saison=${season}` : "/finance/archiv");
}
