/* eslint-disable @next/next/no-img-element -- uploaded SVG/PNG layouts, drawn as a white glowing line */

/** The circuit outline from Strecken-Verwaltung, recoloured white with a glow like a broadcast graphic. */
export default function TrackLayout({ url, className = "" }: { url: string; className?: string }) {
  return <img src={url} alt="" aria-hidden="true" loading="lazy" className={`remake-track pointer-events-none select-none object-contain ${className}`} />;
}
