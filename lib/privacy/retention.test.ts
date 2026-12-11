import assert from "node:assert/strict";
import test from "node:test";
import { AUDIT_RETENTION_YEARS, auditRetentionCutoff } from "./retention";

test("change logs are kept for the documented number of years", () => {
  assert.equal(AUDIT_RETENTION_YEARS, 2);
  assert.equal(auditRetentionCutoff(new Date("2026-12-11T20:00:00Z")).toISOString(), "2024-12-11T20:00:00.000Z");
  // 29 February rolls over to 1 March two years earlier.
  assert.equal(auditRetentionCutoff(new Date("2028-02-29T00:00:00Z")).toISOString(), "2026-03-01T00:00:00.000Z");
});
