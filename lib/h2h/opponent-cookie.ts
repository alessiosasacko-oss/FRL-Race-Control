import "server-only";
import { cookies } from "next/headers";

export const H2H_COOKIE = "frl-h2h";

/** The rival picked last time on /vergleich (stored by the page in this browser). */
export async function savedOpponentId(ownDriverId: number): Promise<number | null> {
  const value = Number((await cookies()).get(H2H_COOKIE)?.value);
  return Number.isInteger(value) && value > 0 && value !== ownDriverId ? value : null;
}
