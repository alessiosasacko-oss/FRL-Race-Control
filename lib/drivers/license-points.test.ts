import assert from "node:assert/strict";
import test from "node:test";
import {
  crossedLicenseThreshold,
  licenseNotificationText,
  licenseStatus,
} from "./license-points";

test("license status follows the 6 / 10 point limits with warnings two points before", () => {
  assert.equal(licenseStatus(0), "CLEAR");
  assert.equal(licenseStatus(3), "CLEAR");
  assert.equal(licenseStatus(4), "WARNING_QUALIFYING");
  assert.equal(licenseStatus(5), "WARNING_QUALIFYING");
  assert.equal(licenseStatus(6), "QUALIFYING_BAN");
  assert.equal(licenseStatus(7), "QUALIFYING_BAN");
  assert.equal(licenseStatus(8), "WARNING_RACE");
  assert.equal(licenseStatus(9), "WARNING_RACE");
  assert.equal(licenseStatus(10), "RACE_BAN");
  assert.equal(licenseStatus(14), "RACE_BAN");
});

test("only newly reached thresholds trigger a notification, the most severe wins", () => {
  assert.equal(crossedLicenseThreshold(0, 3), null);
  assert.equal(crossedLicenseThreshold(3, 4), 4);
  assert.equal(crossedLicenseThreshold(5, 6), 6);
  assert.equal(crossedLicenseThreshold(3, 10), 10);
  assert.equal(crossedLicenseThreshold(6, 7), null);
  assert.equal(crossedLicenseThreshold(7, 9), 8);
  // Points removed again (correction) never notify.
  assert.equal(crossedLicenseThreshold(8, 5), null);
});

test("driver and team principal get their own wording", () => {
  const driver = licenseNotificationText({ threshold: 6, points: 6, driverName: "Max", audience: "DRIVER" });
  const principal = licenseNotificationText({ threshold: 6, points: 6, driverName: "Max", audience: "PRINCIPAL" });
  assert.match(driver.message, /^Du hast 6 Strafpunkte/);
  assert.match(principal.title, /Quali-Sperre für Max/);
  assert.equal(principal.severe, true);
  const warning = licenseNotificationText({ threshold: 8, points: 9, driverName: "Max", audience: "DRIVER" });
  assert.equal(warning.severe, false);
  assert.match(warning.message, /noch 1 Punkt/);
});
