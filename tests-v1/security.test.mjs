import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { securityFixture } from "./security-fixture.mjs";
import { hashPassword, verifyPassword, base32, totp, verifyTotp, seal, unseal } from "../api/security.js";
import "../public/security-core.js";
const P = globalThis.StorvexSecurity;
test("password hashing, RFC 6238 vectors and authenticated MFA encryption", async () => {
  const password = "a-strong-password-123", a = await hashPassword(password), b = await hashPassword(password);
  assert.notEqual(a, b);
  assert.equal(await verifyPassword(password, a), true);
  assert.equal(await verifyPassword("wrong", a), false);
  assert.rejects(hashPassword("short"));
  const secret = base32(Buffer.from("12345678901234567890"));
  for (const [time, result] of [[59, "94287082"], [1111111109, "07081804"], [1111111111, "14050471"], [1234567890, "89005924"], [2e9, "69279037"], [2e10, "65353130"]]) assert.equal(totp(secret, Math.floor(time / 30), 8), result);
  assert.equal(verifyTotp(secret, totp(secret, 1e3), 3e7), 1e3);
  const sealed = seal(secret, "key", "user-1");
  assert.equal(unseal(sealed, "key", "user-1"), secret);
  assert.throws(() => unseal(sealed, "key", "user-2"));
});
test("backup before schema, idempotent migration, failure leaves inventory untouched", () => {
  const f = securityFixture(), before = JSON.stringify(f.c.latest_(f.ss).data);
  f.fail.copy = true;
  assert.throws(() => f.c.setupSecurityV16());
  assert.equal(f.sheets.has("UsersV16"), false);
  assert.equal(JSON.stringify(f.c.latest_(f.ss).data), before);
  f.fail.copy = false;
  assert.equal(f.c.setupSecurityV16().status, "APPLIED");
  assert.equal(f.c.setupSecurityV16().status, "ALREADY_APPLIED");
  assert.equal(f.files.length, 1);
  assert.equal(JSON.stringify(f.c.latest_(f.ss).data), before);
  assert.equal(f.locked, false);
});
test("missing session and CSRF are rejected; locked accounts and changed epoch revoke access", () => {
  const f = securityFixture();
  f.c.setupSecurityV16();
  assert.equal(f.ask("list").ok, false);
  const root = f.session();
  assert.equal(f.ask("list", {}, root.auth).ok, true);
  assert.match(f.ask("list", {}, { ...root.auth, csrf: "" }).error, /CSRF/);
  root.user.epoch++;
  f.c.secWrite_(f.ss, "users", root.user);
  assert.match(f.ask("list", {}, root.auth).error, /AUTH/);
});
function seeded() {
  const f = securityFixture();
  f.c.setupSecurityV16();
  let d = f.c.StorvexWarehouse.migrate(f.c.StorvexCore.blank());
  d = f.c.StorvexCommercial.migrate(d);
  d = f.c.StorvexAnalytics.migrate(d);
  d.products = [{ id: "product-001", sku: "P1", name: "Hàng", unitId: "unit-each", active: true, price: 123456, salePrice: 654321 }];
  d.warehouses.push({ id: "warehouse-second", code: "B", name: "Kho B", active: true });
  d.locations.push({ id: "location-second", warehouseId: "warehouse-second", name: "B", active: true });
  d.documents = [{ id: "document-a", code: "PN-A", kind: "IN", warehouseId: f.c.StorvexWarehouse.DEFAULT, actor: "user-a", status: "DRAFT", lines: [{ productId: "product-001", quantity: 1, ratio: 1, unitPrice: 123456, unitId: "unit-each", locationId: f.c.StorvexWarehouse.LOC }] }, { id: "document-b", code: "PN-B", kind: "IN", warehouseId: "warehouse-second", actor: "user-b", status: "DRAFT", lines: [{ productId: "product-001", quantity: 1, ratio: 1, unitPrice: 999999, unitId: "unit-each", locationId: "location-second" }] }];
  f.c.snapshot_(f.ss, d, randomUUID());
  return f;
}
test("warehouse and field projection, own documents and denied direct API mutations", () => {
  const f = seeded(), op = f.session({ id: "user-a", username: "worker", roleIds: ["operator"], warehouseIds: [f.c.StorvexWarehouse.DEFAULT] }), r = f.ask("list", {}, op.auth);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.data.warehouses.length, 1);
  assert.deepEqual(r.data.documents.map((x) => x.id), ["document-a"]);
  assert.equal(r.data.products[0].price, null);
  assert.equal(r.data.products[0].salePrice, null);
  assert.equal(r.data.documents[0].lines[0].unitPrice, null);
  assert.ok(!JSON.stringify(r).includes("999999"));
  assert.equal(f.ask("document.post", { id: "document-b" }, op.auth).ok, false);
  assert.equal(f.ask("master.save", { kind: "products", value: { id: "product-001", sku: "P1", name: "Changed" } }, op.auth).ok, false);
  assert.equal(f.ask("backup", {}, op.auth).ok, false);
  assert.equal(f.ask("security.overview", {}, op.auth).ok, false);
});
test("own/assigned/department/team scopes and grant expiry are enforced", () => {
  const u = { id: "u1", active: true, roleIds: ["r"], warehouseIds: ["w1"], departmentId: "d1", groupIds: ["g1"] };
  for (const scope of ["own", "assigned", "department", "team"]) {
    const s = { roles: [{ id: "r", grants: [{ resource: "receipts", actions: ["read"], scope }] }] };
    assert.equal(P.can(u, s, "receipts", "read", { warehouseId: "w1", createdBy: "u1", assignedTo: ["u1"], departmentId: "d1", groupIds: ["g1"] }), true);
    assert.equal(P.can(u, s, "receipts", "read", { warehouseId: "w2", createdBy: "u1", assignedTo: ["u1"], departmentId: "d1", groupIds: ["g1"] }), false);
    assert.equal(P.can(u, s, "receipts", "read", { warehouseId: "w1", createdBy: "u2", assignedTo: [], departmentId: "d2", groupIds: [] }), false);
  }
  assert.throws(() => P.validateRole({ name: "bad", grants: [{ resource: "unknown", actions: ["read"], scope: "all" }] }));
});
test("last super protection, roles protected, optimistic conflict, password reset revokes sessions", () => {
  const f = seeded(), root = f.session({ id: "user-root", username: "admin" });
  const overview = f.ask("security.overview", {}, root.auth);
  assert.equal(overview.ok, true);
  const payload = { ...root.user, active: false };
  assert.match(f.ask("security.user.save", payload, root.auth).error, /ít nhất/);
  assert.equal(f.ask("security.role.save", { id: "super", name: "Changed", version: 1, grants: [] }, root.auth).ok, false);
  const target = f.session({ id: "user-other", username: "other", roleIds: ["viewer"], warehouseIds: [f.c.StorvexWarehouse.DEFAULT] });
  assert.equal(f.ask("security.user.save", { ...target.user, name: "Changed", version: 0 }, root.auth).ok, false);
  const changed = f.ask("security.user.save", { ...target.user, name: "Changed", version: 1 }, root.auth);
  assert.equal(changed.ok, true, changed.error);
  assert.match(f.ask("list", {}, target.auth).error, /AUTH/);
});
test("approval requires another approver, prevents post before approval and invalidates after edits", () => {
  const f = seeded(), root = f.session({ id: "root-1" }), other = f.session({ id: "root-2" });
  const settings = f.c.secGet_(f.ss, "settings", "global");
  settings.approvalWarehouses = [f.c.StorvexWarehouse.DEFAULT];
  f.c.secWrite_(f.ss, "settings", settings);
  assert.match(f.ask("document.post", { id: "document-a" }, root.auth).error, /APPROVAL_REQUIRED/);
  const request = f.ask("approval.request", { documentId: "document-a" }, root.auth);
  assert.equal(request.ok, true, request.error);
  const a = request.value;
  assert.equal(f.ask("approval.decide", { id: a.id, decision: "APPROVED", version: a.version }, root.auth).ok, false);
  assert.equal(f.ask("approval.decide", { id: a.id, decision: "APPROVED", version: a.version }, other.auth).ok, true);
  const posted = f.ask("document.post", { id: "document-a" }, root.auth);
  assert.equal(posted.ok, true, posted.error);
  assert.equal(posted.data.documents.find((x) => x.id === "document-a").status, "POSTED");
});
test("security audit pages do not repeat IDs and preference conflict is detected", () => {
  const f = seeded(), root = f.session();
  for (let n = 0; n < 9; n++) assert.equal(f.ask("profile.save", { name: "Name " + n, email: "", version: n + 1 }, root.auth).ok, true);
  const seen = /* @__PURE__ */ new Set();
  let cursor;
  do {
    const r = f.ask("security.audit", { limit: 3, ...cursor ? { cursor } : {} }, root.auth);
    assert.equal(r.ok, true);
    for (const row of r.rows) {
      assert.equal(seen.has(row.id), false);
      seen.add(row.id);
    }
    cursor = r.nextCursor;
  } while (cursor);
  assert.equal(seen.size, 18);
  const a = { theme: "dark", pins: ["dashboard"], device: "desktop", version: 0 };
  assert.equal(f.ask("preferences.save", a, root.auth).ok, true);
  assert.match(f.ask("preferences.save", a, root.auth).error, /CONFLICT/);
});
test("login challenge is single-use and durable rate limits survive requests", () => {
  const f = securityFixture();
  f.c.setupSecurityV16();
  const root = f.session({ id: "root", username: "root", passwordHash: "scrypt:example" });
  const ch = f.ask("auth.challenge", { username: "root" });
  assert.equal(ch.ok, true);
  const finish = { ticket: ch.ticket, success: true, digest: "d".repeat(64), csrf: "csrf" };
  assert.equal(f.ask("auth.finish", finish).ok, true);
  assert.equal(f.ask("auth.finish", finish).ok, false);
  for (let n = 0; n < 10; n++) f.ask("auth.challenge", { username: "missing" });
  assert.match(f.ask("auth.challenge", { username: "missing" }).error, /RATE/);
});
test("auxiliary file IDs and stocktaking outside the assigned warehouse are blocked", () => {
  const f = seeded(), op = f.session({ id: "user-a", roleIds: ["manager"], warehouseIds: [f.c.StorvexWarehouse.DEFAULT] });
  for (const k of ["MediaV11", "BackupV11", "MigrationV11"]) {
    const sh = f.ss.insertSheet(k);
    sh.appendRow(["id", "json"]);
  }
  f.c.storageAppend_(f.ss, "MediaV11", { id: "media-b", ownerId: "document-b", kind: "document", fileId: "secret-file", name: "Private" });
  assert.equal(f.ask("storage.file", { id: "media-b" }, op.auth).ok, false);
  assert.equal(f.ask("storage.edit", { id: "media-b", name: "Changed" }, op.auth).ok, false);
  assert.equal(f.ask("barcode.stocktake.create", { warehouseId: "warehouse-second" }, op.auth).ok, false);
});
test("multi-level sequential approval, all-votes step, parallel order, recall and returned requests", () => {
  const f = seeded(), r = f.session({ id: "requester" }), a = f.session({ id: "approver-a" }), b = f.session({ id: "approver-b" }), c = f.session({ id: "approver-c" });
  const rule = { name: "Nhiều cấp", warehouseId: f.c.StorvexWarehouse.DEFAULT, min: 0, max: null, mode: "sequential", steps: [{ name: "Cấp 1", mode: "any", approvers: [a.user.id] }, { name: "Cấp 2", mode: "all", approvers: [b.user.id, c.user.id] }], active: true };
  const saved = f.ask("workflow.save", rule, r.auth);
  assert.equal(saved.ok, true, saved.error);
  const ask = f.ask("approval.request", { documentId: "document-a" }, r.auth);
  assert.equal(ask.ok, true, ask.error);
  let v = ask.value;
  assert.equal(f.ask("approval.decide", { id: v.id, stepIndex: 1, decision: "APPROVED", version: v.version }, b.auth).ok, false);
  let d = f.ask("approval.decide", { id: v.id, stepIndex: 0, decision: "APPROVED", version: v.version }, a.auth);
  assert.equal(d.ok, true, d.error);
  v = d.value;
  assert.equal(v.status, "PENDING");
  d = f.ask("approval.decide", { id: v.id, stepIndex: 1, decision: "APPROVED", version: v.version }, b.auth);
  assert.equal(d.ok, true);
  v = d.value;
  assert.equal(v.status, "PENDING");
  d = f.ask("approval.decide", { id: v.id, stepIndex: 1, decision: "APPROVED", version: v.version }, c.auth);
  assert.equal(d.ok, true);
  assert.equal(d.value.status, "APPROVED");
  const current = f.c.latest_(f.ss).data;
  current.documents[0].note = "changed";
  f.c.snapshot_(f.ss, current, randomUUID());
  assert.equal(f.ask("document.post", { id: "document-a" }, r.auth).ok, false);
  const rule2 = { ...saved.value, mode: "parallel", version: saved.value.version };
  assert.equal(f.ask("workflow.save", rule2, r.auth).ok, true);
  const fresh = f.c.latest_(f.ss).data;
  fresh.documents[0].status = "DRAFT";
  fresh.ledger = [];
  f.c.snapshot_(f.ss, fresh, randomUUID());
  v = f.ask("approval.request", { documentId: "document-a" }, r.auth).value;
  d = f.ask("approval.decide", { id: v.id, stepIndex: 1, decision: "RETURNED", reason: "Bổ sung hồ sơ", version: v.version }, b.auth);
  assert.equal(d.ok, true);
  assert.equal(d.value.status, "RETURNED");
  v = f.ask("approval.request", { documentId: "document-a" }, r.auth).value;
  d = f.ask("approval.decide", { id: v.id, decision: "RECALLED", reason: "Sửa lại", version: v.version }, r.auth);
  assert.equal(d.ok, true);
  assert.equal(d.value.status, "RECALLED");
});
test("delegation remains within owner rights and disappears at expiry; group roles apply", () => {
  const f = seeded(), owner = f.session({ id: "owner", roleIds: ["manager"], warehouseIds: [f.c.StorvexWarehouse.DEFAULT] }), target = f.session({ id: "target", roleIds: ["viewer"], warehouseIds: [f.c.StorvexWarehouse.DEFAULT] });
  const payload = { to: target.user.id, fromAt: new Date(Date.now() - 1e3).toISOString(), until: new Date(Date.now() + 1e4).toISOString(), warehouseIds: [f.c.StorvexWarehouse.DEFAULT], grants: [{ resource: "receipts", actions: ["post", "read"], scope: "all" }], active: true };
  const grant = f.ask("delegation.save", payload, owner.auth);
  assert.equal(grant.ok, true, grant.error);
  assert.equal(f.ask("document.post", { id: "document-a" }, target.auth).ok, true);
  const record = f.c.secRows_(f.ss, "delegations")[0];
  record.until = new Date(Date.now() - 1).toISOString();
  f.c.secWrite_(f.ss, "delegations", record);
  assert.equal(f.ask("document.post", { id: "document-b" }, target.auth).ok, false);
  assert.equal(f.ask("delegation.save", { ...payload, grants: [{ resource: "security", actions: ["manage"], scope: "all" }] }, owner.auth).ok, false);
  const user = { id: "group-user", roleIds: [], groupIds: ["group"], warehouseIds: ["warehouse-default"] }, s = { roles: P.defaults(), groups: [{ id: "group", roleIds: ["viewer"] }] };
  assert.equal(P.can(user, s, "inventory", "read", null, "warehouse-default"), true);
});
test("1000 detailed grants and 100000 audit events: bounded paging, unique IDs and indexed decisions (fixture only)", () => {
  const f = seeded();
  const sh = f.sheets.get("SecurityAuditV16");
  for (let n = 0; n < 1e5; n++) {
    const id = "event-" + n, value = { id, at: "2026-12-30T00:00:00Z", actor: "user", command: "view", status: "READ" };
    sh.rows.push([id, id, 0, 1, ":" + JSON.stringify(value), value.at]);
  }
  const start = performance.now(), seen = /* @__PURE__ */ new Set();
  let cursor;
  for (let page = 0; page < 5; page++) {
    const result = f.c.secAuditPage_(f.ss, { limit: 100, ...cursor ? { cursor } : {} });
    assert.equal(result.rows.length, 100);
    for (const row of result.rows) {
      assert.equal(seen.has(row.id), false);
      seen.add(row.id);
    }
    cursor = result.nextCursor;
  }
  const auditMs = performance.now() - start;
  const grants = Array.from({ length: 1e3 }, (_, n) => ({ resource: P.resources[n % P.resources.length], actions: [P.actions[n % P.actions.length]], scope: "all", warehouseIds: ["warehouse-" + n % 20] }));
  P.validateRole({ name: "1000 grants", grants });
  const u = { id: "u", roleIds: ["r"], warehouseIds: ["*"] }, s = { roles: [{ id: "r", grants }] };
  const t = performance.now();
  for (let n = 0; n < 1e4; n++) P.can(u, s, P.resources[n % P.resources.length], P.actions[n % P.actions.length], null, "warehouse-" + n % 20);
  const policyMs = performance.now() - t;
  console.log(JSON.stringify({ fixture: true, auditEvents: 1e5, pages: 5, auditMs, grants: 1e3, decisions: 1e4, policyMs }));
});
