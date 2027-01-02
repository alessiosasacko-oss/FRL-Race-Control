"use client";

import AppErrorScreen from "@/components/system/AppErrorScreen";

export default function ProtectedError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <AppErrorScreen {...props} />;
}
