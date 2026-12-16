import AppLayout from "@/components/layout/AppLayout";

const bar = "animate-pulse rounded-lg bg-[color-mix(in_srgb,var(--color-text-muted)_18%,transparent)]";

/**
 * Placeholder for pages with tables (statistics, archive, comparisons …): shows right away
 * while the server loads the data, in the same shape as the page, so nothing jumps when it arrives.
 */
export default function TableLoading({ label = "Tabelle wird geladen", chips = 5, rows = 8, hero = true }: { label?: string; chips?: number; rows?: number; hero?: boolean }) {
  return (
    <AppLayout>
      <div className="page-stack min-w-0" aria-busy="true" aria-label={label}>
        <div className="surface-panel min-w-0 p-5">
          <div className={`h-3 w-28 ${bar}`} />
          <div className={`mt-4 h-8 w-64 max-w-full ${bar}`} />
          <div className={`mt-3 h-4 w-full max-w-xl ${bar}`} />
        </div>

        <div className="flex gap-2 overflow-hidden" aria-hidden="true">
          {Array.from({ length: chips }, (_, index) => (
            <div key={index} className={`h-11 w-20 shrink-0 ${bar}`} />
          ))}
        </div>

        {hero ? <div className={`h-40 w-full rounded-3xl ${bar}`} aria-hidden="true" /> : null}

        <div className="surface-panel min-w-0 divide-y divide-[var(--color-border)] overflow-hidden" aria-hidden="true">
          {Array.from({ length: rows }, (_, index) => (
            <div key={index} className="flex min-h-14 items-center gap-3 px-3 py-2">
              <div className={`size-7 shrink-0 rounded-full ${bar}`} />
              <div className={`size-8 shrink-0 rounded-full ${bar}`} />
              <div className="min-w-0 flex-1">
                <div className={`h-4 ${bar}`} style={{ width: `${70 - ((index * 13) % 35)}%` }} />
                <div className={`mt-1.5 h-3 w-24 ${bar}`} />
              </div>
              <div className={`h-5 w-12 shrink-0 ${bar}`} />
            </div>
          ))}
        </div>
        <span className="sr-only">{label} …</span>
      </div>
    </AppLayout>
  );
}
