import type { LucideIcon } from "lucide-react";

type SectionHeaderProps = {
  title: string;
  description?: string;
  eyebrow?: string;
  icon?: LucideIcon;
  action?: React.ReactNode;
};

export default function SectionHeader({
  title,
  description,
  eyebrow,
  icon: Icon,
  action,
}: SectionHeaderProps) {
  return (
    <header className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? <p className="eyebrow mb-1.5">{eyebrow}</p> : null}
        <div className="flex items-center gap-2.5">
          {Icon ? (
            <Icon className="text-[var(--page-accent,var(--color-primary))]" size={19} />
          ) : (
            <span
              aria-hidden="true"
              className="h-5 w-1.5 shrink-0 -skew-x-12 bg-[var(--page-accent,var(--color-primary))]"
            />
          )}
          <h2 className="text-lg font-black uppercase tracking-[0.02em] text-white sm:text-xl">
            {title}
          </h2>
        </div>
        {description ? (
          <p className="mt-1.5 max-w-3xl text-sm leading-6 text-slate-400">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}
