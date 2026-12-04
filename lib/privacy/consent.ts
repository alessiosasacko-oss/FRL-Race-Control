import "server-only";
import { getPrismaClient } from "@/lib/db/prisma";
import { logger } from "@/lib/observability/logger";
import { isCurrentPrivacyVersion } from "./policy";

/**
 * Whether the user accepted the current privacy policy. Fails open if the
 * database can't answer (e.g. the column is not migrated yet) so nobody gets
 * locked out of the app by an infrastructure problem.
 */
export async function hasAcceptedPrivacy(userId: number): Promise<boolean> {
  try {
    const user = await getPrismaClient().user.findUnique({
      where: { id: userId },
      select: { privacyVersion: true },
    });
    return isCurrentPrivacyVersion(user?.privacyVersion);
  } catch (error: unknown) {
    logger.warn("Privacy consent check failed", {
      userId,
      error: error instanceof Error ? error.message : String(error),
    });
    return true;
  }
}
