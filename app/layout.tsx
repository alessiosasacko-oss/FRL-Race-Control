import type { Metadata, Viewport } from "next";
import { Inter, Inter_Tight } from "next/font/google";
import PwaLifecycle from "@/components/pwa/PwaLifecycle";
import StaleBuildRecovery from "@/components/pwa/StaleBuildRecovery";
import "./globals.css";

// App typeface (self-hosted by next/font at build time).
const inter = Inter({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  variable: "--font-inter",
});

// Display face of the "neu" design (Einstellungen → Design).
const interTight = Inter_Tight({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  weight: ["500", "600", "700", "800", "900"],
  variable: "--font-inter-tight",
});

export const metadata: Metadata = {
  applicationName: "FRL Race Control",
  title: {
    default: "FRL Race Control",
    template: "%s | FRL Race Control",
  },
  description: "Die offizielle Verwaltungsplattform der F1 Realistic League.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "FRL",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icons/frl-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/frl-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#070709",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de" className={`${inter.variable} ${interTight.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        {children}
        <PwaLifecycle />
        <StaleBuildRecovery />
      </body>
    </html>
  );
}
