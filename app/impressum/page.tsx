import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import ThemeSurface from "@/components/design/ThemeSurface";
import { IMPRINT } from "@/lib/legal/imprint";
import { getResolvedTheme } from "@/lib/design/queries";

export const metadata = { title: "Impressum" };
export const revalidate = 3600;

/** Public imprint – reachable without signing in (login page, settings). */
export default async function ImpressumPage() {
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
          <h1 className="mt-10 text-[clamp(2.25rem,9vw,3.5rem)] font-black leading-none tracking-[-0.02em]">Impressum</h1>

          <div className="mt-10 space-y-8 text-base leading-7 text-slate-300">
            <section>
              <h2 className="text-lg font-bold text-white">Angaben gemäß § 18 Abs. 1 MStV</h2>
              <address className="mt-3 not-italic">
                {IMPRINT.name}
                <br />
                {IMPRINT.street}
                <br />
                {IMPRINT.city}
                <br />
                {IMPRINT.country}
              </address>
            </section>

            <section>
              <h2 className="text-lg font-bold text-white">Kontakt</h2>
              <p className="mt-3">
                E-Mail:{" "}
                <a href={`mailto:${IMPRINT.email}`} className="break-all font-semibold text-white underline underline-offset-2">
                  {IMPRINT.email}
                </a>
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-white">Über dieses Angebot</h2>
              <p className="mt-3">
                FRL Race Control ist ein privates, nicht-kommerzielles Angebot für die Mitglieder der F1 Realistic League
                (FRL). Es werden keine Waren oder Dienstleistungen gegen Entgelt angeboten.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-white">Haftung für Links</h2>
              <p className="mt-3">
                Die App enthält Links zu externen Seiten (z. B. Discord oder Twitch). Für deren Inhalte sind ausschließlich
                die jeweiligen Anbieter verantwortlich. Werden uns Rechtsverletzungen bekannt, entfernen wir solche Links
                umgehend.
              </p>
            </section>

            <p>
              Wie wir mit deinen Daten umgehen, steht in der{" "}
              <Link href="/datenschutz" className="font-semibold text-white underline underline-offset-2">
                Datenschutzerklärung
              </Link>
              .
            </p>
          </div>
        </div>
      </main>
    </ThemeSurface>
  );
}
