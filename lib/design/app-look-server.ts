import "server-only";
import { cache } from "react";
import { getPrismaClient } from "@/lib/db/prisma";
import { parseAppDesign } from "./app-design";
import { DEFAULT_APP_LOOK, parseAppSpecial, type AppLook } from "./app-look";

let memo: { at: number; value: AppLook } | null = null;
const MEMO_MS = 20_000;

/** The published look for everyone. Falls back to the defaults if the table is missing or the database is slow. */
export const getAppLook = cache(async (): Promise<AppLook> => {
  if (memo && Date.now() - memo.at < MEMO_MS) return memo.value;
  try {
    const row = await getPrismaClient().appLook.findUnique({ where: { id: 1 } });
    const value: AppLook = row
      ? { defaultDesign: parseAppDesign(row.defaultDesign), lockDesign: row.lockDesign, special: parseAppSpecial(row.special), specialFrom: row.specialFrom, specialUntil: row.specialUntil }
      : DEFAULT_APP_LOOK;
    memo = { at: Date.now(), value };
    return value;
  } catch {
    return memo?.value ?? DEFAULT_APP_LOOK;
  }
});

/** Drops the short in-process memo after publishing. */
export function forgetAppLook(): void {
  memo = null;
}
