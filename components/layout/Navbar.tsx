import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export default function Navbar() {
  return (
    <nav className="sticky top-0 z-50 border-b border-white/10 bg-[var(--color-header)]/95 backdrop-blur">
      <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:min-h-18 lg:px-8">
        <Link href="/" className="flex min-h-11 min-w-0 items-center gap-3" aria-label="FRL Race Control Startseite">
          <Image src="/images/frl-logo.png" alt="" width={44} height={44} className="size-10 shrink-0 rounded-md" priority />
          <span className="min-w-0"><span className="block truncate text-sm font-black uppercase tracking-[0.04em] text-white sm:text-base">FRL Race Control</span><span className="flex items-center gap-1.5 text-[0.58rem] font-bold uppercase tracking-[0.22em] text-slate-400"><span aria-hidden="true" className="h-2 w-3 -skew-x-12 bg-[var(--color-primary)]" />F1 Realistic League</span></span>
        </Link>
        <Link href="/login" className="wizard-primary-button !px-4">
          Anmelden <ArrowRight size={16} />
        </Link>
      </div>
    </nav>
  );
}
