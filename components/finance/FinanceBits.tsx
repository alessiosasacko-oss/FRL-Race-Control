import { formatEuroFull, formatEuroShort } from "@/lib/archive/finance-view";
import { chartPoints } from "@/lib/finance/team-view";

export function TeamDot({ color, size = "size-2.5" }: { color?: string | null; size?: string }) {
  return <span aria-hidden="true" className={`inline-block ${size} shrink-0 rounded-full`} style={{ background: color ?? "var(--color-border)" }} />;
}

export function tone(value: number): string {
  return value > 0 ? "text-emerald-300" : value < 0 ? "text-rose-300" : "text-[var(--color-text-muted)]";
}

export function Money({ value, signed = false, className = "" }: { value: number; signed?: boolean; className?: string }) {
  return (
    <span className={`tabular-nums ${className}`} title={formatEuroFull(value, signed)}>
      {formatEuroShort(value, signed)}
    </span>
  );
}

const dateFormat = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" });
export function shortDate(iso: string | null): string {
  return iso ? dateFormat.format(new Date(iso)) : "";
}

/** Balance over time; the zero line shows when a team goes into the red. */
export function BalanceCurve({ points, color, label }: { points: Array<{ label: string; value: number }>; color: string; label: string }) {
  if (points.length < 2) return null;
  const width = 320;
  const height = 140;
  const coords = chartPoints(points.map((point) => point.value), width, height, 12);
  const zero = chartPoints([0, ...points.map((point) => point.value)], width, height, 12)[0].y;
  const line = coords.map((point) => `${point.x},${point.y}`).join(" ");
  const area = `${coords[0].x},${zero} ${line} ${coords.at(-1)!.x},${zero}`;
  const last = points.at(-1)!;
  return (
    <figure className="min-w-0">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={`${label}: von ${formatEuroShort(points[0].value)} auf ${formatEuroShort(last.value)}`}>
        <line x1="0" x2={width} y1={zero} y2={zero} stroke="rgba(255,255,255,0.18)" strokeDasharray="3 5" />
        <polygon points={area} fill={color} opacity="0.16" />
        <polyline points={line} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {coords.map((point, index) => (
          <circle key={index} cx={point.x} cy={point.y} r={index === coords.length - 1 ? 5 : 3} fill={points[index].value < 0 ? "#fb7185" : "white"}>
            <title>{`${points[index].label}: ${formatEuroShort(points[index].value)}`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="mt-1 flex justify-between gap-3 text-xs text-[var(--color-text-muted)]">
        <span className="min-w-0 truncate">{points[0].label}</span>
        <span className="min-w-0 truncate text-right">{last.label}</span>
      </figcaption>
    </figure>
  );
}
