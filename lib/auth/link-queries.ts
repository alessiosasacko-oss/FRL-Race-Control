import "server-only";
import { getPrismaClient } from "@/lib/db/prisma";
import { hashLinkToken, isWellFormedToken, type TokenPurpose } from "./one-time-token";

/** Reads a mail link without using it up – the form on the page uses it. */
export async function peekLinkToken(token: unknown, purpose: TokenPurpose) {
  if (!isWellFormedToken(token)) return null;
  const record = await getPrismaClient().authToken.findUnique({
    where: { tokenHash: hashLinkToken(token) },
    select: { purpose: true, usedAt: true, expiresAt: true, newEmail: true, user: { select: { email: true } } },
  });
  if (!record || record.purpose !== purpose || record.usedAt || record.expiresAt < new Date()) return null;
  return { token, email: record.user.email, newEmail: record.newEmail };
}
