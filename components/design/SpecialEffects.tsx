import type { CSSProperties } from "react";
import type { AppSpecial } from "@/lib/design/app-look";

type Kind = "fall" | "twinkle" | "rise";
const look: Record<Exclude<AppSpecial, "NONE">, { kind: Kind; colors: string[]; count: number; round: boolean }> = {
  WEIHNACHTEN: { kind: "fall", colors: ["#FFFFFF", "#EAF2FF"], count: 28, round: true },
  SILVESTER: { kind: "twinkle", colors: ["#FFE08A", "#FFFFFF", "#F5C542"], count: 26, round: true },
  OSTERN: { kind: "fall", colors: ["#FFD6E8", "#FFF3B0", "#C9F2D8", "#E2D4FF"], count: 18, round: false },
  HALLOWEEN: { kind: "rise", colors: ["#FF8A1F", "#FFB347"], count: 18, round: true },
  SOMMER: { kind: "rise", colors: ["#FFFFFF", "#9FF3F3"], count: 14, round: true },
};

// Same "random" spread on server and client (no hydration mismatch).
const spread = (i: number, salt: number) => ((i * 9301 + salt * 49297) % 233280) / 233280;

/** Light seasonal layer over the app: snow, sparkles, petals … Off for "reduce motion"; never catches taps. */
export default function SpecialEffects({ special }: { special: Exclude<AppSpecial, "NONE"> }) {
  const config = look[special];
  return (
    <div aria-hidden="true" className="special-effects pointer-events-none fixed inset-0 z-30 overflow-hidden" data-kind={config.kind}>
      {Array.from({ length: config.count }, (_, i) => {
        const size = 3 + Math.round(spread(i, 1) * 5);
        const style: CSSProperties & Record<`--${string}`, string> = {
          left: `${Math.round(spread(i, 2) * 100)}%`,
          top: config.kind === "twinkle" ? `${Math.round(spread(i, 3) * 100)}%` : undefined,
          width: `${size}px`,
          height: `${config.round ? size : Math.round(size * 1.6)}px`,
          background: config.colors[i % config.colors.length],
          borderRadius: config.round ? "9999px" : "60% 0 60% 0",
          "--fx-duration": `${(config.kind === "twinkle" ? 2.2 : 9) + spread(i, 4) * (config.kind === "twinkle" ? 2.5 : 9)}s`,
          "--fx-delay": `-${(spread(i, 5) * 18).toFixed(2)}s`,
          "--fx-drift": `${Math.round((spread(i, 6) - 0.5) * 80)}px`,
        };
        return <span key={i} className="special-particle" style={style} />;
      })}
    </div>
  );
}
