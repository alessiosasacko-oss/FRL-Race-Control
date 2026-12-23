import { CheckCircle2, CircleDashed, CircleX, Hand, TrendingDown, TrendingUp } from "lucide-react";
import { formatMarketValue } from "@/lib/finance/market-values";
import { targetStatusLabels, type TargetProgress, type TargetStatus } from "@/lib/finance/sponsor-targets";

export type TargetStatusView = {
  label: string;
  budgetEuro: string;
  penaltyEuro: string;
  progress: TargetProgress | null;
};

const chip: Record<TargetStatus, string> = {
  reached: "bg-emerald-500/15 text-emerald-300",
  "on-track": "bg-emerald-500/10 text-emerald-200",
  "off-track": "bg-amber-500/15 text-amber-300",
  open: "bg-slate-700/60 text-slate-200",
  missed: "bg-rose-500/15 text-rose-300",
  manual: "bg-sky-500/15 text-sky-300",
};

const bar: Record<TargetStatus, string> = {
  reached: "bg-emerald-500",
  "on-track": "bg-emerald-500",
  "off-track": "bg-amber-400",
  open: "bg-sky-500",
  missed: "bg-rose-500",
  manual: "bg-sky-500",
};

function StatusIcon({ status }: { status: TargetStatus }) {
  if (status === "reached" || status === "on-track") return <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-300" aria-hidden="true" />;
  if (status === "missed") return <CircleX size={17} className="mt-0.5 shrink-0 text-rose-300" aria-hidden="true" />;
  if (status === "manual") return <Hand size={17} className="mt-0.5 shrink-0 text-sky-300" aria-hidden="true" />;
  return <CircleDashed size={17} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />;
}

/** Season target with budget, loss and the live status ("was fehlt noch"). */
export default function SponsorTargetStatus({ target, assigned = true }: { target: TargetStatusView; assigned?: boolean }) {
  const progress = assigned ? target.progress : null;
  const status: TargetStatus = progress?.status ?? "open";
  return (
    <div className="min-w-0 rounded-xl border border-slate-800/80 bg-slate-950/50 px-3 py-2.5">
      <div className="flex items-start gap-2">
        <StatusIcon status={status} />
        <div className="min-w-0 flex-1">
          <p className="break-words font-black text-white">{target.label}</p>
          <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
            <span className="inline-flex items-center gap-1 whitespace-nowrap text-emerald-300"><TrendingUp size={12} aria-hidden="true" />Budget {formatMarketValue(target.budgetEuro)}</span>
            {BigInt(target.penaltyEuro) > BigInt(0) ? <span className="inline-flex items-center gap-1 whitespace-nowrap text-rose-300"><TrendingDown size={12} aria-hidden="true" />bei Verfehlen −{formatMarketValue(target.penaltyEuro)}</span> : null}
          </p>
        </div>
        {assigned ? <span className={`shrink-0 rounded-lg px-2 py-1 text-right text-xs font-black ${chip[status]}`}>{targetStatusLabels[status]}{progress?.estimated ? <span className="block text-[0.65rem] font-bold opacity-75">geschätzt</span> : null}</span> : null}
      </div>
      {progress ? <p className="ml-[25px] mt-1.5 text-xs text-slate-300">{progress.text}</p> : assigned ? null : <p className="ml-[25px] mt-1.5 text-xs text-slate-500">Status erscheint, sobald ein Team zugewiesen ist.</p>}
      {progress && progress.progress !== null ? (
        <span className="ml-[25px] mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-800">
          <span className={`block h-full rounded-full ${bar[status]}`} style={{ width: `${Math.round(Math.max(0, Math.min(1, progress.progress)) * 100)}%` }} />
        </span>
      ) : null}
    </div>
  );
}
