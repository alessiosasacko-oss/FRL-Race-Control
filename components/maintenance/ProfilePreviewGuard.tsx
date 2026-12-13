"use client";

import Link from "next/link";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isProfilePreviewPath } from "@/lib/maintenance/content";

/**
 * The layout does not render again on in-app navigation, so links from the profile to other pages
 * are caught here: only /profile and /settings are shown, everything else goes back to the profile.
 */
export default function ProfilePreviewGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const allowed = isProfilePreviewPath(pathname);

  useEffect(() => {
    if (!allowed) router.replace("/profile");
  }, [allowed, router]);

  if (allowed) return children;
  return (
    <p className="surface-panel p-5 text-sm">
      Weiter zu deinem <Link href="/profile" className="font-bold text-[var(--color-primary)] underline">Profil</Link> …
    </p>
  );
}
