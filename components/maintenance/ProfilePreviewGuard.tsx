"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isProfilePreviewPath } from "@/lib/maintenance/content";

const RELOAD_KEY = "frl-preview-reload";

/**
 * Profil-Vorschau: only /profile and /settings are shown. The layout is not rendered again on in-app
 * navigation (the installed app opens "/" → "/dashboard" that way), so every change of page here is a
 * full page load: the server then decides again with the right address – no stale "blocked" notice,
 * no redirect() from the layout (which left a black screen in the installed app).
 */
export default function ProfilePreviewGuard({ children, serverBlocked }: { children: React.ReactNode; serverBlocked: boolean }) {
  const pathname = usePathname();
  const allowed = isProfilePreviewPath(pathname);

  useEffect(() => {
    if (!allowed) {
      window.location.replace("/profile");
      return;
    }
    if (!serverBlocked) return;
    // Allowed page but the layout still shows the notice from an earlier page: load it once more.
    try {
      const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0);
      if (Date.now() - last < 8000) return; // never loop
      window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    } catch {
      // No storage: reload anyway, the server answer is correct on a full page load.
    }
    window.location.replace(pathname);
  }, [allowed, serverBlocked, pathname]);

  if (allowed && !serverBlocked) return children;
  return (
    <p className="surface-panel p-5 text-sm">
      Weiter zu deinem <a href="/profile" className="font-bold text-[var(--color-primary)] underline">Profil</a> …
    </p>
  );
}
