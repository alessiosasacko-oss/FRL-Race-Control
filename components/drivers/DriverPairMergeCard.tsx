"use client";

import { useActionState } from "react";
import { GitMerge, Loader2 } from "lucide-react";
import DriverAvatar from "@/components/drivers/DriverAvatar";
import { mergeDriverPairAction, type DriverMergeState } from "@/lib/drivers/merge-actions";

export type PairDriver = {
  id: number;
  name: string;
  number: number;
  imageUrl: string | null;
  detail: string;
  stats: string;
};

const initial: DriverMergeState = { status: "idle", message: "" };

/** One suspected duplicate: both entries side by side, pick which one stays, merge. */
export default function DriverPairMergeCard({ keep, remove }: { keep: PairDriver; remove: PairDriver }) {
  const [state, action, pending] = useActionState(mergeDriverPairAction, initial);
  return (
    <form action={action} className="master-card space-y-4">
      <input type="hidden" name="a" value={keep.id} />
      <input type="hidden" name="b" value={remove.id} />
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-slate-300">Welcher Eintrag bleibt?</legend>
        {[keep, remove].map((driver, index) => (
          <label key={driver.id} className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border border-slate-700 p-3 transition has-[:checked]:border-[#1460FF] has-[:checked]:bg-[#1460FF]/10">
            <input type="radio" name="keep" value={driver.id} defaultChecked={index === 0} className="size-5 shrink-0 accent-[#1460FF]" />
            <DriverAvatar imageUrl={driver.imageUrl} name={driver.name} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold text-white">#{driver.number} {driver.name}</span>
              <span className="block truncate text-xs text-slate-400">{driver.detail}</span>
              <span className="block truncate text-xs text-slate-500">{driver.stats}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-3 border-t border-slate-800 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <label className="flex min-h-11 items-start gap-3 text-sm text-slate-300">
          <input type="checkbox" name="confirm" required className="mt-0.5 size-5 shrink-0 accent-[#1460FF]" />
          <span>Dieselbe Person – der andere Eintrag wird danach gelöscht.</span>
        </label>
        <button type="submit" disabled={pending} className="wizard-primary-button min-h-11 w-full shrink-0 sm:w-auto">
          {pending ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <GitMerge size={17} aria-hidden="true" />}
          {pending ? "Wird zusammengeführt …" : "Zusammenführen"}
        </button>
      </div>
      {state.status === "error" ? <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm font-semibold text-red-200">{state.message}</p> : null}
    </form>
  );
}
