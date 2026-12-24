/** One lamp comes on every 0.6 s, all five go out together ("lights out"), then again. */
const CYCLE_SECONDS = 4.2;
const ON_AT = [10, 24, 38, 52, 66];
const OUT_AT = 82;

const lamp = "radial-gradient(circle at 40% 36%,#ffd9cf 0%,#ff3b22 20%,#d40d06 56%,#5e0200 100%)";
const glow = "0 0 16px 3px rgba(255,40,20,.6),0 0 44px 10px rgba(255,20,0,.24)";

const css = `
.frl-lights{display:flex;gap:clamp(6px,2.2vw,14px);padding:clamp(8px,2.4vw,14px);background:#040404;border-radius:10px;box-shadow:0 0 0 1px #1d1d1d,0 24px 70px -24px #000}
.frl-lights .u{display:flex;flex-direction:column;gap:clamp(5px,1.6vw,9px);padding:clamp(5px,1.6vw,9px);background:linear-gradient(180deg,#151515,#090909);border-radius:8px;box-shadow:inset 0 1px 0 rgba(255,255,255,.06)}
.frl-lights .l{position:relative;width:clamp(22px,8vw,46px);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 38% 34%,#2b0e0b 0%,#150505 55%,#060101 100%);box-shadow:inset 0 2px 4px rgba(0,0,0,.9),0 0 0 2px #111}
.frl-lights .lit{position:absolute;inset:0;border-radius:50%;background:${lamp};box-shadow:${glow};opacity:0}
${ON_AT.map((at, index) => `@keyframes frl-lamp-${index}{0%,${at - 0.4}%{opacity:0}${at}%,${OUT_AT}%{opacity:1}${OUT_AT + 0.6}%,100%{opacity:0}}`).join("\n")}
@media (prefers-reduced-motion: reduce){.frl-lights .lit{animation:none!important;opacity:1}}
`;

/**
 * F1 start lights as the loading animation: five pairs of red lights come on
 * one after another, then all go out – and again, until the app is ready.
 */
export default function StartLights({ className = "" }: { className?: string }) {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <div className={`frl-lights ${className}`} role="img" aria-label="Startampel – wird geladen">
        {ON_AT.map((_, index) => (
          <div key={index} className="u">
            <span className="l" />
            <span className="l" />
            <span className="l"><span className="lit" style={{ animation: `frl-lamp-${index} ${CYCLE_SECONDS}s linear infinite` }} /></span>
            <span className="l"><span className="lit" style={{ animation: `frl-lamp-${index} ${CYCLE_SECONDS}s linear infinite` }} /></span>
          </div>
        ))}
      </div>
    </>
  );
}
