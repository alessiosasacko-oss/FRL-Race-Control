import Image from "next/image";
import { Wrench } from "lucide-react";

/** The update page itself – used full screen for players and small as live preview for Race-Control Staff. */
export default function MaintenanceView({ title, message, backgroundUrl, displayName, preview = false }: {
  title: string;
  message: string;
  backgroundUrl: string | null;
  displayName?: string;
  preview?: boolean;
}) {
  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden bg-slate-950 bg-cover bg-center ${preview ? "min-h-[26rem] rounded-2xl border border-slate-800 px-4 py-8" : "min-h-dvh px-5 py-12"}`}
      style={backgroundUrl ? { backgroundImage: `url("${backgroundUrl.replace(/"/g, "%22")}")` } : undefined}
    >
      {/* Darkening so the text stays readable on any background. */}
      <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${backgroundUrl ? "bg-black/60" : ""}`} />
      {!backgroundUrl ? <div aria-hidden="true" className="pointer-events-none absolute -top-40 left-1/2 size-[36rem] -translate-x-1/2 rounded-full bg-[var(--color-primary)] opacity-20 blur-3xl" /> : null}
      <section className={`relative w-full max-w-xl rounded-3xl border border-white/10 bg-slate-950/75 text-center shadow-2xl backdrop-blur-md ${preview ? "p-6" : "p-7 sm:p-10"}`}>
        <Image src="/images/frl-logo.png" alt="FRL" width={preview ? 56 : 72} height={preview ? 56 : 72} className="mx-auto rounded-xl" priority={!preview} />
        <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-500/10 px-4 py-1.5 text-xs font-black uppercase tracking-[0.18em] text-amber-200">
          <Wrench size={14} className="animate-pulse" />Update läuft
        </p>
        <h1 className={`mt-5 font-black uppercase tracking-tight text-white ${preview ? "text-2xl" : "text-3xl sm:text-4xl"}`}>{title}</h1>
        {displayName ? <p className="mt-4 text-sm font-semibold text-slate-400">Hey {displayName}!</p> : null}
        <p className={`${displayName ? "mt-2" : "mt-4"} whitespace-pre-line text-base text-slate-200`}>{message}</p>
        <div className="mx-auto mt-8 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-slate-800">
          <div className="h-full w-1/3 animate-[maintenance-bar_1.6s_ease-in-out_infinite] rounded-full bg-[var(--color-primary)]" />
        </div>
        <p className="mt-6 text-xs uppercase tracking-[0.2em] text-slate-500">F1 Realistic League · Race Control</p>
      </section>
    </div>
  );
}
