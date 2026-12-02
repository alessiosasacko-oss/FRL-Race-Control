"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import MaintenanceView from "./MaintenanceView";

/**
 * Shown to everyone except Inhaber, Co-Inhaber and Race-Control Staff while maintenance is on.
 * Checks every 30 seconds and shows the app again as soon as the update is finished.
 */
export default function MaintenanceScreen(props: { title: string; message: string; backgroundUrl: string | null; displayName: string }) {
  const router = useRouter();

  useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), 30_000);
    return () => window.clearInterval(timer);
  }, [router]);

  return <main><MaintenanceView {...props} /></main>;
}
