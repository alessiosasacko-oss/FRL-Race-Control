"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Shown right away when a signed-in user opens the app. Loads the dashboard in the background
 * and switches over as soon as it is ready – no blank screen while the server wakes up.
 */
export default function StartRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/dashboard");
    // Safety net if the client navigation hangs (e.g. very slow network): full page load.
    const fallback = window.setTimeout(() => window.location.replace("/dashboard"), 12_000);
    return () => window.clearTimeout(fallback);
  }, [router]);

  return (
    <main className="grid min-h-svh place-items-center bg-[#05080e] px-6 text-white">
      <div className="flex flex-col items-center text-center">
        <Image src="/icons/frl-192.png" alt="FRL" width={88} height={88} unoptimized priority className="size-22 rounded-3xl shadow-[0_0_60px_-10px_var(--color-primary)]" />
        <p className="mt-6 text-sm font-black uppercase tracking-[0.3em] text-white">Race Control</p>
        <div className="mt-6 h-1 w-40 overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-1/3 animate-[maintenance-bar_1.2s_ease-in-out_infinite] rounded-full bg-[var(--color-primary)]" />
        </div>
        <p className="mt-4 text-xs text-slate-500">Wird geladen …</p>
      </div>
    </main>
  );
}
