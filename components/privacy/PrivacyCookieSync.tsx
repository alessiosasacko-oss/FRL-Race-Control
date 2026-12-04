"use client";

import { useEffect } from "react";

/** Remembers an already stored consent on this device, so later page loads skip the DB check. */
export default function PrivacyCookieSync({ name, value }: { name: string; value: string }) {
  useEffect(() => {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${name}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  }, [name, value]);
  return null;
}
