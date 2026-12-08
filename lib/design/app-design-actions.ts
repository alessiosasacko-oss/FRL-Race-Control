"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthenticatedUser } from "@/lib/auth/session";
import { APP_DESIGN_COOKIE, parseAppDesign } from "./app-design";

/** Switches the look for this browser. Nothing else changes; switching back restores the old design. */
export async function setAppDesignAction(formData: FormData): Promise<void> {
  await requireAuthenticatedUser();
  const design = parseAppDesign(String(formData.get("design") ?? ""));
  (await cookies()).set(APP_DESIGN_COOKIE, design, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365, httpOnly: false });
  revalidatePath("/", "layout");
  const back = String(formData.get("back") ?? "/settings");
  redirect(back.startsWith("/") && !back.startsWith("//") ? back : "/settings");
}
