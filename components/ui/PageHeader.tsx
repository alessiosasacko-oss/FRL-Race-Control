import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type PageHeaderProps = {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  backHref?: string;
  backLabel?: string;
  icon?: LucideIcon;
  children?: ReactNode;
};

/**
 * Broadcast page title ("lower third"): accent stripe on the left, diagonal
 * graphics on the right, big uppercase title and the page actions.
 */
export default function PageHeader({
  title,
  subtitle,
  eyebrow,
  backHref,
  backLabel = "Zurück",
  icon: Icon,
  children,
}: PageHeaderProps) {
  return (
    <header className="page-header relative isolate overflow-hidden border border-[color-mix(in_srgb,var(--color-border)_88%,transparent)] bg-[var(--color-card)] shadow-[var(--shadow-card)]">
      <div aria-hidden="true" className="hero-grid absolute inset-0 -z-10" />
      <div className="flex flex-col gap-5 py-5 pl-6 pr-5 sm:py-6 sm:pl-7 sm:pr-6 lg:flex-row lg:flex-wrap lg:items-end lg:justify-between lg:gap-x-8 lg:gap-y-5">
        <div className="min-w-0 lg:flex-[1_1_36rem]">
          {backHref ? (
            <Link
              href={backHref}
              className="mb-3 inline-flex min-h-11 items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-slate-400 transition hover:text-white"
            >
              <ArrowLeft size={15} />
              {backLabel}
            </Link>
          ) : null}
          {eyebrow ? <p className="eyebrow mb-2.5">{eyebrow}</p> : null}
          <div className="flex items-center gap-3">
            {Icon ? (
              <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-[color-mix(in_srgb,var(--page-accent,var(--color-primary))_16%,transparent)] text-[var(--page-accent,var(--color-primary))]">
                <Icon size={21} />
              </span>
            ) : null}
            <h1 className="min-w-0 break-words hyphens-auto text-[clamp(1.35rem,6.4vw,1.9rem)] font-black uppercase leading-[0.95] tracking-[-0.01em] text-white sm:text-4xl lg:text-[2.6rem]">
              {title}
            </h1>
          </div>
          {subtitle ? (
            <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400 sm:text-[0.95rem]">
              {subtitle}
            </p>
          ) : null}
        </div>
        {children ? (
          <div className="grid w-full shrink-0 gap-2 sm:grid-cols-2 lg:flex lg:w-auto lg:flex-wrap lg:items-center">
            {children}
          </div>
        ) : null}
      </div>
    </header>
  );
}
