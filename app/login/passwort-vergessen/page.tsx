import AuthCardScreen from "@/components/auth/AuthCardScreen";
import ForgotPasswordForm from "@/components/auth/ForgotPasswordForm";

export const metadata = { title: "Passwort vergessen" };

export default function ForgotPasswordPage() {
  return (
    <AuthCardScreen
      title="Passwort vergessen"
      intro="Gib die E-Mail-Adresse deines Kontos ein. Wir schicken dir einen Link, mit dem du ein neues Passwort festlegst."
    >
      <ForgotPasswordForm />
    </AuthCardScreen>
  );
}
