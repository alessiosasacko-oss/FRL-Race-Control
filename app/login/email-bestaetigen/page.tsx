import Link from "next/link";
import AuthCardScreen from "@/components/auth/AuthCardScreen";
import ConfirmEmailForm from "@/components/auth/ConfirmEmailForm";
import { peekLinkToken } from "@/lib/auth/link-queries";
import { TOKEN_PURPOSE } from "@/lib/auth/one-time-token";

export const metadata = { title: "E-Mail bestätigen" };
export const dynamic = "force-dynamic";

export default async function ConfirmEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const link = await peekLinkToken((await searchParams).token, TOKEN_PURPOSE.emailChange);
  if (!link?.newEmail) {
    return (
      <AuthCardScreen title="Link abgelaufen" intro="Dieser Link ist ungültig, abgelaufen oder wurde schon benutzt. Ändere die E-Mail-Adresse bitte noch einmal in den Einstellungen.">
        <Link href="/settings#anmeldung" className="flex min-h-12 w-full items-center justify-center rounded-xl bg-white px-5 text-base font-bold text-[#0c0e14] hover:bg-slate-200">
          Zu den Einstellungen
        </Link>
      </AuthCardScreen>
    );
  }
  return (
    <AuthCardScreen title="E-Mail bestätigen" intro="Bestätige, dass das deine neue E-Mail-Adresse für FRL Race Control ist.">
      <ConfirmEmailForm token={link.token} newEmail={link.newEmail} />
    </AuthCardScreen>
  );
}
