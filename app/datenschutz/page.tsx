import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import ThemeSurface from "@/components/design/ThemeSurface";
import PrivacyPolicyContent from "@/components/privacy/PrivacyPolicyContent";
import { getResolvedTheme } from "@/lib/design/queries";

export const metadata = { title: "Datenschutz" };
export const revalidate = 3600;

/** Public privacy policy – readable before signing in. */
export default async function DatenschutzPage() {
  const theme = await getResolvedTheme();
  return (
    <ThemeSurface config={theme.config} mode={theme.mode} scope="LOGIN">
      <main className="min-h-[100svh] px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6 text-white sm:px-8">
        <div className="mx-auto w-full max-w-2xl">
          <header className="flex items-center justify-between gap-4">
            <Link href="/" className="flex items-center gap-3">
              <Image src="/images/frl-logo.png" alt="" width={40} height={40} className="size-10 rounded-lg" />
              <span className="text-sm font-black italic">FRL Race Control</span>
            </Link>
            <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-300 hover:text-white">
              <ArrowLeft size={16} />
              Zurück
            </Link>
          </header>
          <h1 className="mt-10 text-[clamp(2.25rem,9vw,3.5rem)] font-black leading-none tracking-[-0.02em]">Datenschutz</h1>
          <p className="mt-4 text-lg leading-8 text-slate-300">
            Welche Daten die FRL Race Control aus deinem Discord-Konto nutzt, wofür und welche Rechte du hast.
          </p>
          <div className="mt-10">
            <PrivacyPolicyContent />
          </div>
        </div>
      </main>
    </ThemeSurface>
  );
}
