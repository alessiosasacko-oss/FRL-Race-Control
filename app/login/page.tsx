import { redirect } from "next/navigation";
import LoginScreen from "@/components/auth/LoginScreen";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata = { title: "Anmelden" };

type LoginPageProps = { searchParams: Promise<{ callbackUrl?: string; error?: string; privacy?: string; passwort?: string }> };

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");
  const { callbackUrl, error, privacy, passwort } = await searchParams;
  return <LoginScreen callbackUrl={callbackUrl} error={error} privacyDeclined={privacy === "declined"} passwordChanged={passwort === "neu"} />;
}
