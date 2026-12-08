import assert from "node:assert/strict";
import { test } from "node:test";
import { hashLinkToken, isSecureRequest, isWellFormedToken, newLinkToken, safeCallbackPath, sessionCookieName } from "./one-time-token";

test("link tokens", () => {
  const { token, tokenHash } = newLinkToken();
  assert.equal(isWellFormedToken(token), true);
  assert.equal(hashLinkToken(token), tokenHash);
  assert.equal(tokenHash.length, 64);
  assert.equal(isWellFormedToken("abc"), false);
  assert.equal(isWellFormedToken("../../etc/passwd" + "x".repeat(30)), false);
});

test("safeCallbackPath keeps users inside the app", () => {
  assert.equal(safeCallbackPath("/results/12"), "/results/12");
  assert.equal(safeCallbackPath("//evil.example"), "/dashboard");
  assert.equal(safeCallbackPath("/\\evil.example"), "/dashboard");
  assert.equal(safeCallbackPath("https://evil.example"), "/dashboard");
  assert.equal(safeCallbackPath("/login"), "/dashboard");
  assert.equal(safeCallbackPath(undefined), "/dashboard");
});

test("cookie name follows https like Auth.js", () => {
  assert.equal(sessionCookieName(true), "__Secure-authjs.session-token");
  assert.equal(sessionCookieName(false), "authjs.session-token");
  assert.equal(isSecureRequest(null, "localhost:3000", ""), false);
  assert.equal(isSecureRequest("https", "frl-race-control.vercel.app", ""), true);
  assert.equal(isSecureRequest(null, null, "https://frl-race-control.vercel.app"), true);
});
