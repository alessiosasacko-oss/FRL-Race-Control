import type { CSSProperties } from "react";
import { EARTH_TEXTURE } from "@/lib/intro/globe-start";

const css = `
.frl-spin-globe{position:relative;border-radius:50%;background-image:url(${EARTH_TEXTURE});background-size:200% 100%;background-repeat:repeat-x;animation:frl-spin-globe 14s linear infinite;box-shadow:inset -26px -14px 46px rgba(0,0,0,.92),inset 8px 6px 22px rgba(255,255,255,.08),0 0 34px 6px rgba(120,190,255,.28),0 0 90px 10px rgba(80,150,255,.12)}
.frl-spin-globe::after{content:"";position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle at 34% 30%,rgba(255,255,255,.12),rgba(255,255,255,0) 42%),radial-gradient(circle at 50% 50%,rgba(0,0,0,0) 58%,rgba(0,0,0,.55) 100%)}
@keyframes frl-spin-globe{from{background-position:0 0}to{background-position:-200% 0}}
@media (prefers-reduced-motion: reduce){.frl-spin-globe{animation:none}}
`;

/**
 * Light-weight rotating earth (CSS only, NASA Blue Marble texture): shown while
 * the app or the 3D intro loads, so there is never a black screen.
 */
export default function SpinningGlobe({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <div className={`frl-spin-globe ${className}`} style={style} aria-hidden="true" />
    </>
  );
}
