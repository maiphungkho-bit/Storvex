import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import handler from "../api/index.js";
import { securityFixture } from "./security-fixture.mjs";
import { totp } from "../api/security.js";
const vars = ["STORVEX_MODE", "GAS_URL", "GAS_SECRET", "SESSION_SECRET", "ADMIN_PASSWORD"];
async function sandbox(fn) {
  const old = Object.fromEntries(vars.map((k) => [k, process.env[k]])), original = global.fetch;
  const f = securityFixture();
  f.c.setupSecurityV16();
  Object.assign(process.env, { STORVEX_MODE: "live", GAS_URL: "https://script.google.com/macros/s/test/exec", GAS_SECRET: "a".repeat(64), SESSION_SECRET: "b".repeat(64), ADMIN_PASSWORD: "password-with-high-entropy-test" });
  global.fetch = async (url, options) => {
    const { payload, sig } = JSON.parse(options.body);
    assert.equal(sig, createHmac("sha256", process.env.GAS_SECRET).update(payload).digest("hex"));
    return new Response(f.c.doPost({ postData: { contents: JSON.stringify({ payload, sig }) } }));
  };
  try {
    await fn(f);
  } finally {
    global.fetch = original;
    for (const k of vars) if (old[k] === void 0) delete process.env[k];
    else process.env[k] = old[k];
  }
}
async function call(action, { method = "POST", body = {}, cookie, origin, csrf, ip = "127.0.0.1" } = {}) {
  let status = 200, data, headers = {};
  await handler({ method, url: "/api/index?action=" + action, query: { action }, body, headers: { host: "localhost", "content-type": "application/json", cookie, origin, "x-storvex-csrf": csrf, "x-forwarded-for": ip } }, { setHeader: (k, v) => headers[k] = v, status(n) {
    status = n;
    return this;
  }, json(v) {
    data = v;
  } });
  return { status, data, headers };
}
const auth = (r) => ({ cookie: r.headers["Set-Cookie"].split(";")[0], csrf: r.data.csrf });
async function rootLogin() {
  const a = await call("login", { body: { username: "admin", password: process.env.ADMIN_PASSWORD } });
  assert.equal(a.status, 200, JSON.stringify(a.data));
  return a;
}
async function changeInitial() {
  const a = auth(await rootLogin());
  assert.equal((await call("password", { ...a, body: { currentPassword: process.env.ADMIN_PASSWORD, newPassword: "changed-password-123456" } })).status, 200);
  const b = await call("login", { body: { username: "admin", password: "changed-password-123456" } });
  assert.equal(b.status, 200);
  return auth(b);
}
test("V1.6 API integration: bootstrap, mandatory change, random sessions, CSRF, logout and network error", () => sandbox(async (f) => {
  assert.equal((await call("execute", { body: { command: "document.post" } })).status, 401);
  assert.equal((await call("login", { body: { username: "admin", password: "wrong" } })).status, 401);
  assert.equal((await call("login", { body: { password: process.env.ADMIN_PASSWORD }, origin: "https://evil.example" })).status, 403);
  const login = await rootLogin(), a = auth(login);
  assert.match(login.headers["Set-Cookie"], /HttpOnly/);
  assert.equal(login.data.user.mustChange, true);
  assert.equal((await call("list", a)).status, 422);
  assert.equal((await call("password", { ...a, body: { currentPassword: process.env.ADMIN_PASSWORD, newPassword: "changed-password-123456" } })).status, 200);
  assert.equal((await call("status", { ...a, method: "GET" })).data.authenticated, false);
  const next = await call("login", { body: { username: "admin", password: "changed-password-123456" } }), b = auth(next);
  assert.notEqual(b.cookie, a.cookie);
  assert.equal((await call("list", { cookie: b.cookie })).status, 403);
  assert.equal((await call("list", b)).status, 200);
  assert.equal((await call("execute", { ...b, body: { command: "auth.material" } })).status, 400);
  assert.equal((await call("execute", { ...b, body: { command: "security.overview" } })).status, 200);
  assert.equal((await call("logout", b)).status, 200);
  assert.equal((await call("list", b)).status, 401);
  const c = auth(await call("login", { body: { username: "admin", password: "changed-password-123456" } }));
  global.fetch = async () => {
    throw Error("network");
  };
  assert.equal((await call("list", c)).status, 502);
}));
test("MFA enrollment, login counter replay prevention and single-use recovery codes", () => sandbox(async (f) => {
  const a = await changeInitial(), start = await call("mfa.start", { ...a, body: { password: "changed-password-123456" } });
  assert.equal(start.status, 200, JSON.stringify(start.data));
  assert.ok(start.data.uri.startsWith("otpauth://"));
  const counter = Math.floor(Date.now() / 3e4), code = totp(start.data.secret, counter);
  const confirm = await call("mfa.confirm", { ...a, body: { code } });
  assert.equal(confirm.status, 200);
  assert.equal(confirm.data.recoveryCodes.length, 10);
  assert.equal((await call("list", a)).status, 401);
  assert.equal((await call("login", { body: { username: "admin", password: "changed-password-123456", code } })).status, 401);
  const recoveryCode = confirm.data.recoveryCodes[0], b = await call("login", { body: { username: "admin", password: "changed-password-123456", recoveryCode } });
  assert.equal(b.status, 200);
  assert.equal((await call("login", { body: { username: "admin", password: "changed-password-123456", recoveryCode } })).status, 401);
  assert.equal((await call("status", { ...auth(b), method: "GET" })).data.authenticated, true);
}));
test("user UI payload cannot set hashes, security writes deduplicate across randomized password hashes", () => sandbox(async (f) => {
  const a = await changeInitial(), requestId = randomUUID(), body = { command: "security.user.save", requestId, data: { username: "staff", name: "Staff", password: "staff-password-123", passwordHash: "malicious", roleIds: ["viewer"], warehouseIds: [], groupIds: [], active: true } };
  const first = await call("execute", { ...a, body });
  assert.equal(first.status, 200, JSON.stringify(first.data));
  const second = await call("execute", { ...a, body });
  assert.equal(second.status, 200, JSON.stringify(second.data));
  assert.equal(second.data.duplicate, true);
  assert.equal(f.c.secRows_(f.ss, "users").length, 2);
  assert.match(f.c.secRows_(f.ss, "users").find((x) => x.username === "staff").passwordHash, /^scrypt:/);
  const altered = await call("execute", { ...a, body: { ...body, data: { ...body.data, name: "Different" } } });
  assert.equal(altered.status, 422);
}));
test("50 concurrent authenticated API reads preserve identity separation (VM transport only)", () => sandbox(async (f) => {
  const { digest, mac } = await import("../api/security.js");
  const sessions = [];
  for (let n = 0; n < 50; n++) {
    const user = { id: "reader-" + n, username: "reader-" + n, name: "Reader " + n, active: true, roleIds: ["viewer"], warehouseIds: [], groupIds: [], departmentId: "", mustChange: false, epoch: 1, version: 1 };
    f.c.secWrite_(f.ss, "users", user);
    const raw = String(n).padStart(64, "0"), csrf = "csrf-" + n;
    f.c.secWrite_(f.ss, "sessions", { id: digest(raw), userId: user.id, epoch: 1, csrf, expires: new Date(Date.now() + 36e5).toISOString() });
    sessions.push({ cookie: "storvex_session=" + raw + "." + mac(process.env.SESSION_SECRET, raw), csrf });
  }
  const start = performance.now(), results = await Promise.all(sessions.map((a) => call("list", a)));
  results.forEach((r, n) => {
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.data.access.user.id, "reader-" + n);
  });
  console.log(JSON.stringify({ fixture: true, concurrentReads: 50, totalMs: performance.now() - start, notGoogleSheetsBenchmark: true }));
}));
