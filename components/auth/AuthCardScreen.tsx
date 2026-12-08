import Image from "next/image";
import Link from "next/link";
import ThemeSurface from "@/components/design/ThemeSurface";
import { getResolvedTheme } from "@/lib/design/queries";

/** Smaller sibling of the login screen for the links from account mails. */
export default async function AuthCardScreen({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  const theme = await getResolvedTheme();
  return (
    <ThemeSurface config={theme.config} mode={theme.mode} scope="LOGIN">
      <main className="login-screen relative isolate flex min-h-[100svh] flex-col overflow-hidden px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 text-white sm:px-8">
        <div aria-hidden="true" className="login-track pointer-events-none absolute inset-0 -z-10" />
        <header className="mx-auto flex w-full max-w-5xl items-center gap-3">
          <Link href="/login" className="flex min-h-11 items-center gap-3">
            <Image src="/images/frl-logo.png" alt="" width={44} height={44} className="size-11 rounded-lg" priority />
            <span className="leading-tight">
              <span className="block text-base font-black italic tracking-[-0.01em]">FRL Race Control</span>
              <span className="block text-xs text-slate-400">F1 Realistic League</span>
            </span>
          </Link>
        </header>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="text-3xl font-black italic leading-tight tracking-[-0.02em] sm:text-4xl">{title}</h1>
          <p className="mt-3 text-base leading-relaxed text-slate-300">{intro}</p>
          <div className="login-cta mt-6 rounded-3xl border border-white/10 bg-[#0c0e14]/85 p-5 sm:p-6">{children}</div>
          <Link href="/login" className="mt-4 inline-flex min-h-11 items-center justify-center text-sm text-slate-400 underline-offset-2 hover:text-white hover:underline">
            Zurück zur Anmeldung
          </Link>
        </div>
      </main>
    </ThemeSurface>
  );
}
