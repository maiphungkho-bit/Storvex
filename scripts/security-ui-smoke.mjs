import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import handler from "../api/index.js";
import { securityFixture } from "../tests-v1/security-fixture.mjs";
import { hashPassword } from "../api/security.js";
const originalFetch = global.fetch, oldEnv = { ...process.env };
const f = securityFixture();
f.c.setupSecurityV16();
let d = f.c.StorvexAnalytics.migrate(f.c.StorvexWarehouse.migrate(f.c.StorvexCore.blank()));
f.c.snapshot_(f.ss, d, randomUUID());
f.session({ id: "user-root", username: "admin", name: "Quản trị", passwordHash: await hashPassword("test-password-1234") });
Object.assign(process.env, { STORVEX_MODE: "live", GAS_URL: "https://script.google.com/macros/s/test/exec", GAS_SECRET: "a".repeat(64), SESSION_SECRET: "b".repeat(64) });
delete process.env.ADMIN_PASSWORD;
global.fetch = async (url, options) => new Response(f.c.doPost({ postData: { contents: options.body } }));
const dom = new JSDOM(readFileSync("public/index.html", "utf8"), { url: "http://localhost:3000", runScripts: "dangerously", pretendToBeVisual: true }), w = dom.window;
let cookie = "";
w.crypto.randomUUID = randomUUID;
w.scrollTo = () => {
};
w.matchMedia = () => ({ matches: false });
w.structuredClone = structuredClone;
w.confirm = () => true;
w.HTMLDialogElement.prototype.showModal = function() {
  this.open = true;
};
w.HTMLDialogElement.prototype.close = function() {
  this.open = false;
};
w.fetch = async (input, options = {}) => {
  const u = new URL(input, "http://localhost:3000"), headers = Object.fromEntries(new Headers(options.headers));
  let result, status = 200, responseHeaders = {};
  await handler({ method: options.method || "GET", url: u.pathname + u.search, query: Object.fromEntries(u.searchParams), body: options.body || {}, headers: { ...headers, host: "localhost", cookie, "user-agent": "JSDOM Live" } }, { setHeader(k, v) {
    responseHeaders[k] = v;
  }, status(n) {
    status = n;
    return this;
  }, json(v) {
    result = v;
  } });
  if (responseHeaders["Set-Cookie"]) cookie = responseHeaders["Set-Cookie"].split(";")[0];
  return new Response(JSON.stringify(result), { status, headers: { "Content-Type": "application/json" } });
};
const $ = (s) => w.document.querySelector(s), click = (s) => {
  const x = $(s);
  assert.ok(x, "Missing " + s);
  x.click();
}, until = async (predicate) => {
  const end = Date.now() + 5e3;
  while (!predicate()) {
    if (Date.now() > end) throw Error("Timeout: " + w.document.body.textContent.slice(-1500));
    await new Promise((r) => setTimeout(r, 10));
  }
}, submit = (s) => $(s).dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
try {
  w.eval(readFileSync("public/security-transport.js", "utf8"));
  w.eval(readFileSync("public/bundle.js", "utf8"));
  await until(() => $("#login"));
  $("#login [name=username]").value = "admin";
  $("#login [name=password]").value = "test-password-1234";
  submit("#login");
  await until(() => $(".shell"));
  click("[data-act=account-open]");
  await until(() => $("#security-dialog [data-sec=tab][data-id=users]"));
  click("#security-dialog [data-sec=tab][data-id=users]");
  await until(() => $("#security-dialog [data-sec=edit-user]"));
  click("#security-dialog [data-sec=edit-user]");
  const form = $("[data-sec-form=user]");
  form.elements.username.value = "warehouse-staff";
  form.elements.name.value = "Nhân viên kiểm thử";
  form.elements.password.value = "staff-password-123";
  form.querySelector("[name=warehouseIds][value=warehouse-default]").checked = true;
  submit("[data-sec-form=user]");
  await until(() => $("#security-dialog [data-sec-list]")?.textContent.includes("Nhân viên kiểm thử"));
  assert.equal(f.c.secRows_(f.ss, "users").some((x) => x.username === "warehouse-staff"), true);
  click("#security-dialog [data-sec=tab][data-id=roles]");
  await until(() => $("#security-dialog [data-sec=edit-roles]"));
  click("#security-dialog [data-sec=edit-roles]");
  const role = $("[data-sec-form=roles]");
  role.elements.name.value = "Vai trò kiểm thử";
  role.querySelector("[name=grant-inventory][value=read]").checked = true;
  submit("[data-sec-form=roles]");
  await until(() => $("#security-dialog").textContent.includes("Vai trò kiểm thử") && !$("[data-sec-form]"));
  click("#security-dialog [data-sec=tab][data-id=sessions]");
  await until(() => $("#security-dialog [data-sec=revoke]"));
  assert.ok($("#security-dialog").textContent.includes("Phiên hiện tại"));
  click("#security-dialog [data-sec=tab][data-id=profile]");
  await until(() => $("#security-dialog [data-sec=password]"));
  click("#security-dialog [data-sec=password]");
  const order = [...$("#security-dialog .dialog-footer").children].map((x) => x.textContent);
  assert.deepEqual(order, ["Hủy", "Lưu"]);
  click("#security-dialog [data-sec=cancel-edit]");
  await until(() => $("#security-dialog [data-sec=profile-edit]"));
  click("#security-dialog [data-sec=profile-edit]");
  $("[data-sec-form=profile] [name=name]").value = "Quản trị cập nhật";
  submit("[data-sec-form=profile]");
  await until(() => $("#security-dialog").textContent.includes("Quản trị cập nhật") && !$("[data-sec-form]"));
  click("#security-dialog [data-sec=close]");
  click("[data-act=logout]");
  await until(() => $("#login"));
  $("#login [name=username]").value = "warehouse-staff";
  $("#login [name=password]").value = "staff-password-123";
  submit("#login");
  await until(() => w.document.body.textContent.includes("Đổi mật khẩu tạm"));
  assert.equal($(".shell"), null);
  console.log("Live DOM smoke PASS: login+CSRF, users, role matrix, sessions, profile, Cancel/Save order, logout, temporary-password gate");
} finally {
  w.StorvexIdentity = null;
  await new Promise((r) => setTimeout(r, 0));
  dom.window.close();
  global.fetch = originalFetch;
  for (const k of Object.keys(process.env)) if (!(k in oldEnv)) delete process.env[k];
  Object.assign(process.env, oldEnv);
}
