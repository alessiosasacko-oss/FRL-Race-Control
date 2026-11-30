import { ReactNode } from "react";

type DashboardCardProps = {
  title: string;
  subtitle?: string;
  icon: ReactNode;
  children?: ReactNode;
};

export default function DashboardCard({
  title,
  subtitle,
  icon,
  children,
}: DashboardCardProps) {
  return (
    <div className="surface-panel dashboard-card p-5 transition-colors sm:p-6">
      <div className="mb-5 flex items-center gap-4">
        <div className="flex size-11 items-center justify-center rounded-md bg-[color-mix(in_srgb,var(--color-primary)_16%,transparent)] text-[var(--color-primary)]">
          {icon}
        </div>
        <div>
          <h2 className="text-base font-black uppercase tracking-[0.04em] text-white">
            {title}
          </h2>
          {subtitle && <p className="text-sm text-slate-400">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}
