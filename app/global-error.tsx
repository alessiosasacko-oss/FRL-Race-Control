"use client";

import AppErrorScreen from "@/components/system/AppErrorScreen";

/** Last safety net (root layout crashed): never leave a white screen. */
export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="de">
      <body style={{ margin: 0, background: "#070709", fontFamily: "system-ui, sans-serif" }}>
        <AppErrorScreen {...props} />
      </body>
    </html>
  );
}
