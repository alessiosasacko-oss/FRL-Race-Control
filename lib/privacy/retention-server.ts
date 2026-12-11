import "server-only";

import { getPrismaClient } from "@/lib/db/prisma";
import { auditRetentionCutoff } from "./retention";

/** Deletes change logs older than the retention period. Returns how many rows were removed. */
export async function pruneExpiredAuditLogs(now: Date = new Date()): Promise<number> {
  const prisma = getPrismaClient();
  const where = { createdAt: { lt: auditRetentionCutoff(now) } };
  const results = await prisma.$transaction([
    prisma.systemAuditLog.deleteMany({ where }),
    prisma.championshipAudit.deleteMany({ where }),
    prisma.attendanceAudit.deleteMany({ where }),
    prisma.driverCareerStatsAudit.deleteMany({ where }),
    prisma.fiaTicketAuditLog.deleteMany({ where }),
  ]);
  return results.reduce((sum, result) => sum + result.count, 0);
}
