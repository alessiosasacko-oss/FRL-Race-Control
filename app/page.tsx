import LoginScreen from "@/components/auth/LoginScreen";

// Signed-in visitors never see this page (the proxy sends them to the dashboard).
export const revalidate = 300;

/** Start page = sign-in: one tap on "Mit Discord anmelden", no extra step. */
export default function Home() {
  return <LoginScreen />;
}
