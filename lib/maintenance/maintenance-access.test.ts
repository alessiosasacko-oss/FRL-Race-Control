import assert from "node:assert/strict";
import test from "node:test";
import { Role } from "@/domain/enums";
import { hasPermission, Permission } from "@/lib/auth/permissions";

const allRoles = Object.values(Role);

test("only Inhaber, Co-Inhaber and Race-Control Staff can switch maintenance on or off", () => {
  const allowed = allRoles.filter((role) => hasPermission([role], Permission.ManageMaintenance)).sort();
  assert.deepEqual(allowed, [Role.Admin, Role.CoOwner, Role.SuperAdmin].sort());
});

test("during maintenance only Inhaber, Co-Inhaber and Race-Control Staff still see the app", () => {
  // The protected layout lets exactly these roles through (bypassesMaintenance).
  const through = allRoles.filter((role) => hasPermission([role], Permission.ManageAdministration)).sort();
  assert.deepEqual(through, [Role.Admin, Role.CoOwner, Role.SuperAdmin].sort());
});

test("maintenance background only accepts https images, text is trimmed and limited", async () => {
  const { safeBackgroundUrl, cleanMaintenanceText } = await import("./content");
  assert.equal(safeBackgroundUrl("https://x.supabase.co/storage/v1/object/public/frl-branding/maintenance/draft/a.png"), "https://x.supabase.co/storage/v1/object/public/frl-branding/maintenance/draft/a.png");
  assert.equal(safeBackgroundUrl("http://example.com/a.png"), null);
  assert.equal(safeBackgroundUrl("javascript:alert(1)"), null);
  assert.equal(safeBackgroundUrl(""), null);
  assert.equal(cleanMaintenanceText("  Neu: Sponsoren \r\n ", 120), "Neu: Sponsoren");
  assert.equal(cleanMaintenanceText("   ", 120), null);
  assert.equal(cleanMaintenanceText("x".repeat(200), 120)?.length, 120);
});

test("profile preview only opens the own profile and the settings", async () => {
  const { isProfilePreviewPath } = await import("./content");
  for (const path of ["/profile", "/settings", "/settings/notifications"]) assert.equal(isProfilePreviewPath(path), true, path);
  for (const path of ["/dashboard", "/drivers/12", "/admin", "/profiles", "/settingsx", "/", "", null, undefined]) assert.equal(isProfilePreviewPath(path), false, String(path));
});
