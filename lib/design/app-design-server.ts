import "server-only";
import { cookies } from "next/headers";
import { APP_DESIGN_COOKIE, parseAppDesign, type AppDesign } from "./app-design";

export async function getAppDesign(): Promise<AppDesign> {
  return parseAppDesign((await cookies()).get(APP_DESIGN_COOKIE)?.value);
}
