import StartRedirect from "@/components/pwa/StartRedirect";

// Static splash: served instantly from the CDN while the dashboard (and, after a pause, the server) starts.
export const dynamic = "force-static";

export const metadata = { title: "FRL Race Control" };

export default function StartPage() {
  return <StartRedirect />;
}
