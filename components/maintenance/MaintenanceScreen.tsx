"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import MaintenanceView from "./MaintenanceView";

/**
 * Shown to everyone except Inhaber, Co-Inhaber and Race-Control Staff while maintenance is on.
 * Checks every 3 minutes (and when the app comes back to the front) and shows the app again
 * as soon as the update is finished. Not more often: every check renders the page on the server.
 */
export default function MaintenanceScreen(props: { title: string; message: string; backgroundUrl: string | null; displayName: string }) {
  const router = useRouter();

  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(check, 180_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);

  return <main><MaintenanceView {...props} /></main>;
}
