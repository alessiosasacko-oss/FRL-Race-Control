"use client";

import { useEffect } from "react";
import { pingPresenceAction } from "@/lib/presence/actions";

/** While the app is open and visible: tell the server once a minute that this user is online. */
export default function PresencePing() {
  useEffect(() => {
    const ping = () => {
      if (document.visibilityState === "visible") pingPresenceAction().catch(() => undefined);
    };
    ping();
    const timer = window.setInterval(ping, 60_000);
    document.addEventListener("visibilitychange", ping);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", ping);
    };
  }, []);
  return null;
}
