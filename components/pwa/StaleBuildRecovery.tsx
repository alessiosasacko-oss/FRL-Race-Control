"use client";

import { useEffect } from "react";
import { isStaleBuildError, reloadForNewBuild } from "@/lib/pwa/stale-build";

/** Catches update errors that happen outside a page (e.g. while loading the next page's code). */
export default function StaleBuildRecovery() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      if (isStaleBuildError(event.error ?? event.message)) reloadForNewBuild();
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      if (isStaleBuildError(event.reason)) reloadForNewBuild();
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
