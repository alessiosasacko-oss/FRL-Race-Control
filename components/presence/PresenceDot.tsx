/** Green dot on an avatar when the driver is online right now. */
export function PresenceDot({ online, className = "" }: { online: boolean; className?: string }) {
  if (!online) return null;
  return (
    <span className={`pointer-events-none absolute bottom-0 right-0 flex size-4 ${className}`} aria-label="Online" role="img">
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:animate-none" />
      <span className="relative inline-flex size-4 rounded-full bg-emerald-400 ring-2 ring-slate-950" />
    </span>
  );
}
