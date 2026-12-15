import type { ReactNode } from "react";
import { BookOpen, TrendingDown, TrendingUp } from "lucide-react";
import type { FinanceRules } from "@/lib/finance/rules";

type Props = {
  rules: FinanceRules;
  leagueCode: string | null;
  seasonName: string | null;
  version: number;
  open?: boolean;
  /** One finance for the whole FRL: hide the league in the title. */
  showLeague?: boolean;
};

const euro = (value: bigint) => `${new Intl.NumberFormat("de-DE").format(value)} €`;

function Row({ label, value, tone }: { label: string; value: string; tone: "plus" | "minus" }) {
  return (
    <li className="flex items-baseline justify-between gap-3 border-b border-slate-800/70 py-2 last:border-0">
      <span className="min-w-0 text-slate-300">{label}</span>
      <span className={`shrink-0 font-black tabular-nums ${tone === "plus" ? "text-emerald-300" : "text-rose-300"}`}>{value}</span>
    </li>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-slate-800 bg-slate-950/40 p-4">
      <h4 className="mb-1 text-xs font-black uppercase tracking-wider text-slate-400">{title}</h4>
      <ul className="text-sm">{children}</ul>
    </div>
  );
}

/** Lesbare Übersicht des aktiven Finanz-Regelwerks („So verdient / verliert ihr Geld“). */
export default function FinanceRulesOverview({ rules, leagueCode, seasonName, version, open = false, showLeague = true }: Props) {
  const positions = [...rules.positionRewards].sort((left, right) => left.position - right.position);
  const teamRewards = [...rules.teamChampionshipRewards].sort((left, right) => left.position - right.position);
  const feePercent = (rules.participationFeeBps / 100).toLocaleString("de-DE", { maximumFractionDigits: 2 });
  return (
    <details className="master-card min-w-0" open={open}>
      <summary className="flex min-h-11 cursor-pointer items-center gap-3 font-bold text-white">
        <BookOpen className="text-violet-400" />
        <span>Finanzregeln <span className="font-normal text-slate-400">· {showLeague ? (leagueCode ? `FRL ${leagueCode}` : "Standard") : (seasonName ?? "Standard")}{showLeague && seasonName ? ` · ${seasonName}` : ""}{version ? ` · Version ${version}` : ""}</span></span>
      </summary>
      <div className="mt-5 grid gap-6 border-t border-slate-800 pt-5 lg:grid-cols-2">
        <section className="min-w-0 space-y-3">
          <h3 className="flex items-center gap-2 font-black uppercase tracking-wider text-emerald-300"><TrendingUp size={18} />Einnahmen · so verdient ihr Geld</h3>
          <Group title="Qualifying & Rennen">
            <Row label="Pole Position im Qualifying" value={euro(rules.poleRewardEuro)} tone="plus" />
            <Row label={rules.fastestLapMaxPosition > 0 ? `Schnellste Rennrunde (Top ${rules.fastestLapMaxPosition})` : "Schnellste Rennrunde"} value={euro(rules.fastestLapRewardEuro)} tone="plus" />
          </Group>
          <Group title="Rennplatzierung">
            {positions.map((rule) => <Row key={rule.position} label={`P${rule.position}`} value={euro(rule.amountEuro)} tone="plus" />)}
          </Group>
          <Group title="Teamchef-WM Platzierungen">
            {teamRewards.map((rule) => <Row key={rule.position} label={`P${rule.position}`} value={euro(rule.amountEuro)} tone="plus" />)}
          </Group>
        </section>
        <section className="min-w-0 space-y-3">
          <h3 className="flex items-center gap-2 font-black uppercase tracking-wider text-rose-300"><TrendingDown size={18} />Ausgaben · so verliert ihr Geld</h3>
          <Group title="Laufende Kosten">
            <Row label="Fahrerkauf" value="Marktwert" tone="minus" />
            <Row label="Teilnahmegebühr pro Fahrer" value={`${feePercent} % vom Konto`} tone="minus" />
            <Row label="Superlizenz pro erzieltem Punkt" value={euro(rules.superLicensePerPointEuro)} tone="minus" />
          </Group>
          <Group title="Erhaltene Schäden">
            <Row label="DNF" value={euro(rules.dnfFeeEuro)} tone="minus" />
            <Row label="Unterboden" value={euro(rules.underfloorDamageFeeEuro)} tone="minus" />
            <Row label="Seitenkasten" value={euro(rules.sidepodDamageFeeEuro)} tone="minus" />
            <Row label="Heckflügel" value={euro(rules.rearWingDamageFeeEuro)} tone="minus" />
            <Row label="Frontflügel" value={euro(rules.frontWingDamageFeeEuro)} tone="minus" />
            <Row label="DSQ" value={euro(rules.dsqFeeEuro)} tone="minus" />
            <Row label="Box aufgeben" value={euro(rules.pitRetirementFeeEuro)} tone="minus" />
          </Group>
          <Group title="Bußgelder durch Penalty Points">
            {rules.penaltyPointThresholds.length > 0
              ? rules.penaltyPointThresholds.map((rule) => <Row key={rule.points} label={`${rule.points} PP`} value={`-${euro(rule.amountEuro)}`} tone="minus" />)
              : <li className="py-2 text-slate-500">Keine</li>}
          </Group>
          <Group title="Bußgelder durch Regelverstöße · FIA-Regelwerk">
            {rules.ruleViolationFines.length > 0
              ? rules.ruleViolationFines.map((rule, index) => <Row key={index} label={rule.label} value={euro(rule.amountEuro)} tone="minus" />)
              : <li className="py-2 text-slate-500">Laut FIA-Regelwerk</li>}
          </Group>
        </section>
      </div>
    </details>
  );
}
