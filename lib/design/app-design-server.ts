import "server-only";
import { cookies } from "next/headers";
import { APP_DESIGN_COOKIE, COLOR_MODE_COOKIE, parseColorMode, type AppDesign, type ColorMode } from "./app-design";
import { activeSpecial, resolveAppDesign, type AppSpecial } from "./app-look";
import { getAppLook } from "./app-look-server";

/** The design this member sees: own choice, unless the league published one for everyone. */
export async function getAppDesign(): Promise<AppDesign> {
  const [store, look] = await Promise.all([cookies(), getAppLook()]);
  return resolveAppDesign(store.get(APP_DESIGN_COOKIE)?.value, look);
}

/** The special design (Christmas …) that is on right now, or null. */
export async function getActiveSpecial(): Promise<Exclude<AppSpecial, "NONE"> | null> {
  return activeSpecial(await getAppLook());
}

/** Remake brightness for this device (default: like the device). */
export async function getColorMode(): Promise<ColorMode> {
  return parseColorMode((await cookies()).get(COLOR_MODE_COOKIE)?.value);
}
