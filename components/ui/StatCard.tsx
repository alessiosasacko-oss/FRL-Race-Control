import type { ReactNode } from "react";

type StatCardProps = {
  title: string;
  value: string | number;
  icon: ReactNode;
};

export default function StatCard({
  title,
  value,
  icon,
}: StatCardProps) {
  return (
    <div className="metric-block rounded-[var(--radius-card)] border py-4 pl-5 pr-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[0.64rem] font-bold uppercase tracking-[0.18em] text-slate-400">
            {title}
          </p>
          <p className="mt-1 text-3xl font-black tabular-nums text-white">{value}</p>
        </div>
        <div className="flex size-11 items-center justify-center rounded-md bg-[color-mix(in_srgb,var(--page-accent,var(--color-primary))_16%,transparent)] text-[var(--page-accent,var(--color-primary))]">
          {icon}
        </div>
      </div>
    </div>
  );
}
