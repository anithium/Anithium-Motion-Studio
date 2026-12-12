import assert from "node:assert/strict";
import test from "node:test";
import {
  buildClearedWorkspaceSessionCookie,
  buildWorkspaceSessionCookie,
  hashWorkspaceSessionToken,
  readCookieValue,
  verifyWorkspacePassword,
  WORKSPACE_SESSION_COOKIE,
} from "./auth-security.js";

test("compares workspace passwords using fixed-length digests", () => {
  assert.equal(verifyWorkspacePassword("correct horse", "correct horse"), true);
  assert.equal(verifyWorkspacePassword("wrong password", "correct horse"), false);
});

test("stores session tokens as application-keyed hashes", () => {
  const first = hashWorkspaceSessionToken("session-token", "a-long-application-secret");
  const second = hashWorkspaceSessionToken("session-token", "a-different-long-secret");
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, second);
  assert.notEqual(first, "session-token");
});

test("reads named cookies and safely decodes their values", () => {
  assert.equal(readCookieValue("other=1; ams_session=abc%2Fdef; theme=dark", WORKSPACE_SESSION_COOKIE), "abc/def");
  assert.equal(readCookieValue("other=1", WORKSPACE_SESSION_COOKIE), undefined);
  assert.equal(readCookieValue("ams_session=%E0%A4%A", WORKSPACE_SESSION_COOKIE), undefined);
});

test("builds an HttpOnly session cookie with explicit security attributes", () => {
  const cookie = buildWorkspaceSessionCookie("token-value", 3600, "none", true);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=None/);
  assert.match(cookie, /Max-Age=3600/);
});

test("clears the workspace session cookie", () => {
  const cookie = buildClearedWorkspaceSessionCookie("lax", false);
  assert.match(cookie, /Max-Age=0/);
  assert.match(cookie, /Expires=Thu, 01 Jan 1970/);
});
