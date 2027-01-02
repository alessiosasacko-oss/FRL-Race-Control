"use client";

import AppErrorScreen from "@/components/system/AppErrorScreen";

export default function RootError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <AppErrorScreen {...props} />;
}
