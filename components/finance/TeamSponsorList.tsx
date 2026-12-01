import { Crown, Handshake } from "lucide-react";
import { describeSponsorCondition, type SponsorCondition } from "@/lib/finance/sponsors";

type Contract = {
  id: number;
  sponsorName: string;
  seasonName: string;
  tier: "MAIN" | "SECONDARY";
  conditions: SponsorCondition[];
  paidEuro: bigint;
};

const euro = (value: bigint) => `${new Intl.NumberFormat("de-DE").format(value)} €`;

/** Read-only list of a team's sponsors and what they pay for. */
export default function TeamSponsorList({ contracts, leagues }: { contracts: Contract[]; leagues: Array<{ id: number; code: string }> }) {
  if (contracts.length === 0) return null;
  const codes = new Map(leagues.map((league) => [league.id, league.code]));
  return (
    <section className="master-card min-w-0">
      <div className="mb-4 flex items-center gap-3"><Handshake className="text-sky-400" /><div><h2 className="text-lg font-bold text-white">Sponsoren</h2><p className="text-sm text-slate-400">Was eure Sponsoren zahlen und wofür.</p></div></div>
      <div className="grid gap-3 md:grid-cols-2">
        {contracts.map((contract) => (
          <article key={contract.id} className="rounded-2xl border border-slate-800 bg-slate-950/40 p-4">
            <p className="flex flex-wrap items-center gap-2 font-bold text-white">
              {contract.tier === "MAIN" ? <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-black uppercase text-amber-300"><Crown size={12} />Hauptsponsor</span> : <span className="rounded-md bg-slate-700/50 px-2 py-0.5 text-xs font-black uppercase text-slate-300">Nebensponsor</span>}
              {contract.sponsorName}
            </p>
            <ul className="mt-3 space-y-1 text-sm">
              {contract.conditions.map((condition) => (
                <li key={condition.id} className="flex justify-between gap-3"><span className="min-w-0 text-slate-300">{describeSponsorCondition(condition, codes)}</span><span className="shrink-0 font-bold tabular-nums text-emerald-300">{euro(condition.amountEuro)}</span></li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-500">{contract.seasonName} · bisher erhalten: <span className="font-bold text-slate-300">{euro(contract.paidEuro)}</span></p>
          </article>
        ))}
      </div>
    </section>
  );
}
