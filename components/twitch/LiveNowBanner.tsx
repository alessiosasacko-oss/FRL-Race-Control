import Link from "next/link";
import { Radio } from "lucide-react";
import { getLiveOverview } from "@/lib/twitch/live-queries";

/** Dashboard hint "Jetzt live: …". Renders nothing while nobody streams or Twitch is not set up. */
export default async function LiveNowBanner({ leagueCode }: { leagueCode: string | null }) {
  const overview = await getLiveOverview().catch(() => null);
  if (!overview?.configured || overview.liveCount === 0) return null;
  const own = leagueCode ? overview.groups.find((group) => group.code === leagueCode) : undefined;
  const others = overview.groups.filter((group) => group !== own);
  const headline = own
    ? `Jetzt live in ${own.code}: ${own.drivers.slice(0, 3).map((driver) => driver.name).join(", ")}${own.drivers.length > 3 ? ` +${own.drivers.length - 3}` : ""}`
    : `Jetzt live: ${overview.liveCount} Fahrer`;
  const rest = others.map((group) => `${group.code} (${group.drivers.length})`).join(", ");
  return (
    <Link
      href="/live"
      className="flex min-h-12 items-center gap-3 rounded-xl border border-violet-400/40 bg-violet-500/10 px-4 py-3 text-sm text-white transition hover:border-violet-300/70 hover:bg-violet-500/15"
    >
      <span className="relative grid size-8 shrink-0 place-items-center rounded-full bg-red-600">
        <Radio size={16} aria-hidden="true" />
        <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-red-500/40 motion-reduce:hidden" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{headline}</span>
        {rest ? <span className="block truncate text-slate-300">{own ? "Außerdem: " : ""}{rest}</span> : null}
      </span>
      <span className="shrink-0 font-semibold text-violet-200">Onboards ansehen</span>
    </Link>
  );
}
