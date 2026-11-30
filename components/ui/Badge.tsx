type BadgeProps = {
  color?:
    | "blue"
    | "green"
    | "red"
    | "yellow"
    | "orange"
    | "purple"
    | "cyan"
    | "gray";
  children: React.ReactNode;
};

const colors = {
  blue: "border-blue-500/35 bg-blue-500/12 text-blue-200",
  green: "border-emerald-500/35 bg-emerald-500/12 text-emerald-300",
  red: "border-red-500/35 bg-red-500/12 text-red-300",
  yellow: "border-amber-500/35 bg-amber-500/12 text-amber-300",
  orange: "border-orange-500/35 bg-orange-500/12 text-orange-300",
  purple: "border-violet-500/35 bg-violet-500/12 text-violet-300",
  cyan: "border-cyan-500/35 bg-cyan-500/12 text-cyan-300",
  gray: "border-slate-700 bg-slate-800/70 text-slate-300",
};

export default function Badge({
  color = "gray",
  children,
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[0.68rem] font-bold uppercase tracking-[0.08em] ${colors[color]}`}
    >
      {children}
    </span>
  );
}
