type CardProps = {
  title: string;
  children: React.ReactNode;
  className?: string;
};

export default function Card({ title, children, className = "" }: CardProps) {
  return (
    <section className={`surface-panel p-5 sm:p-6 ${className}`}>
      <h2 className="mb-4 flex items-center gap-2.5 text-base font-black uppercase tracking-[0.04em] text-[var(--color-text)]">
        <span
          aria-hidden="true"
          className="h-4 w-1.5 shrink-0 -skew-x-12 bg-[var(--page-accent,var(--color-primary))]"
        />
        {title}
      </h2>
      {children}
    </section>
  );
}
