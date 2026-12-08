import Link from "next/link";
import AuthCardScreen from "@/components/auth/AuthCardScreen";
import ResetPasswordForm from "@/components/auth/ResetPasswordForm";
import { peekLinkToken } from "@/lib/auth/link-queries";
import { TOKEN_PURPOSE } from "@/lib/auth/one-time-token";

export const metadata = { title: "Neues Passwort" };
export const dynamic = "force-dynamic";

export default async function NewPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const link = await peekLinkToken((await searchParams).token, TOKEN_PURPOSE.passwordReset);
  if (!link) {
    return (
      <AuthCardScreen title="Link abgelaufen" intro="Dieser Link ist ungültig, abgelaufen oder wurde schon benutzt.">
        <Link href="/login/passwort-vergessen" className="flex min-h-12 w-full items-center justify-center rounded-xl bg-white px-5 text-base font-bold text-[#0c0e14] hover:bg-slate-200">
          Neuen Link anfordern
        </Link>
      </AuthCardScreen>
    );
  }
  return (
    <AuthCardScreen title="Neues Passwort" intro={`Leg ein neues Passwort für ${link.email ?? "dein Konto"} fest. Danach wirst du überall abgemeldet und meldest dich neu an.`}>
      <ResetPasswordForm token={link.token} email={link.email} />
    </AuthCardScreen>
  );
}
