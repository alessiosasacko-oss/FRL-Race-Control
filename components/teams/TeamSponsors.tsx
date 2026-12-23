import { Crown, Handshake, Star } from "lucide-react";
import SponsorLogo from "@/components/finance/SponsorLogo";
import SponsorTargetStatus from "@/components/finance/SponsorTargetStatus";
import type { SponsorTargetView } from "@/lib/finance/sponsor-server";

export type TeamSponsorCard = {
  id: number;
  sponsorName: string;
  logoUrl: string | null;
  tier: "MAIN" | "SECONDARY";
  seasonName: string;
  target: SponsorTargetView | null;
};

/** The team's sponsors with their pictures and how far each season target is. */
export default function TeamSponsors({ sponsors }: { sponsors: TeamSponsorCard[] }) {
  if (sponsors.length === 0) return null;
  const ordered = [...sponsors].sort((left, right) => Number(right.tier === "MAIN") - Number(left.tier === "MAIN") || left.sponsorName.localeCompare(right.sponsorName, "de"));
  return (
    <section className="min-w-0" aria-labelledby="team-sponsoren">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="team-sponsoren" className="flex items-center gap-2 text-2xl font-black text-white"><Handshake size={21} className="text-sky-300" aria-hidden="true" />Sponsoren</h2>
        <span className="text-sm text-slate-400">{ordered[0].seasonName}</span>
      </div>
      <div className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {ordered.map((sponsor) => {
          const main = sponsor.tier === "MAIN";
          return (
            <article key={sponsor.id} className={`surface-panel flex min-w-0 flex-col gap-3 p-4 ${main ? "border-amber-500/40" : ""}`}>
              <div className="flex min-w-0 items-center gap-3">
                <SponsorLogo logoUrl={sponsor.logoUrl} name={sponsor.sponsorName} size="lg" className="max-sm:h-16 max-sm:w-32" />
                <div className="min-w-0">
                  <p className={`flex items-center gap-1 text-xs font-black ${main ? "text-amber-300" : "text-slate-400"}`}>{main ? <Crown size={12} aria-hidden="true" /> : <Star size={12} aria-hidden="true" />}{main ? "Hauptsponsor" : "Nebensponsor"}</p>
                  <p className="break-words text-lg font-black text-white">{sponsor.sponsorName}</p>
                </div>
              </div>
              {sponsor.target ? <SponsorTargetStatus target={sponsor.target} /> : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
