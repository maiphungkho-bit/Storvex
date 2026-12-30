import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import "../public/core.js";
import "../public/warehouse-core.js";
import "../public/commercial-core.js";
import "../public/analytics-core.js";
import { securityFixture } from "./security-fixture.mjs";
import { reportPdf } from "../public/report-export.js";
const C = globalThis.StorvexCore, W = globalThis.StorvexWarehouse, M = globalThis.StorvexCommercial, A = globalThis.StorvexAnalytics;
function business() {
  let d = A.migrate(W.migrate(C.blank()));
  d.products = [{ id: "product-001", sku: "P1", name: "Sản phẩm tiếng Việt", unitId: "unit-each", active: true, price: 100, salePrice: 200, min: 2 }, { id: "product-002", sku: "P2", name: "Hàng 2", unitId: "unit-each", active: true, price: 200, salePrice: 400, min: 1 }];
  d.suppliers = [{ id: "supplier-001", name: "NCC", active: true }];
  d.customers = [{ id: "customer-001", name: "Khách", active: true }];
  return d;
}
function act(d, cmd, data, at = "2026-12-01T01:00:00Z") {
  return C.action(d, cmd, data, { requestId: randomUUID(), actor: "user-root", now: at });
}
function order(d, kind, lines, extra = {}, at) {
  return act(d, "commercial.order", { kind, warehouseId: W.DEFAULT, partnerId: kind === "PURCHASE" ? "supplier-001" : "customer-001", lines: lines.map(([productId, quantity, price]) => ({ productId, quantity, price, locationId: W.LOC })), ...extra }, at);
}
function fulfill(d, o, at) {
  return act(d, "commercial.fulfill", { id: o.id, lines: o.lines.map((l) => ({ id: l.id, quantity: l.quantity })) }, at);
}
function seeded() {
  let d = business(), p = order(d, "PURCHASE", [["product-001", 20, 100]]);
  d = fulfill(p.data, p.result, "2026-12-02T02:00:00Z").data;
  return d;
}
test("fractional freight allocations and partial receipts conserve every VND", () => {
  const p = order(business(), "PURCHASE", [["product-001", 3, 100], ["product-002", 7, 200]], { freight: 101, freightPaid: true, freightMethod: "cash" });
  assert.equal(p.result.lines.reduce((n, l) => n + l.freightTotal, 0), 101);
  let d = p.data;
  for (const l of p.result.lines) {
    d = act(d, "commercial.fulfill", { id: p.result.id, lines: [{ id: l.id, quantity: 1 }] }).data;
    d = act(d, "commercial.fulfill", { id: p.result.id, lines: [{ id: l.id, quantity: l.quantity - 1 }] }).data;
  }
  assert.equal(C.valuation(d, "product-001").value + C.valuation(d, "product-002").value, 1801);
  assert.equal(M.due(d, d.commercialOrders[0]), 1700);
  assert.equal(M.report(d).cash.find((x) => x.type === "FREIGHT").amount, -101);
});
test("historical statements use cutoff, VN date, frozen net/COGS and opening debt", () => {
  let d = seeded(), s = order(d, "SALE", [["product-001", 5, 200]], {}, "2026-12-03T17:30:00Z");
  d = fulfill(s.data, s.result, "2026-12-04T02:00:00Z").data;
  d = act(d, "commercial.payment", { id: s.result.id, amount: 400, method: "cash" }, "2026-12-10T01:00:00Z").data;
  const past = M.report(d, { from: "2026-12-04", to: "2026-12-05" });
  assert.equal(past.debts.find((x) => x.kind === "SALE").balance, 1e3);
  assert.equal(past.revenue, 1e3);
  assert.equal(past.cogs, 500);
  assert.equal(M.day("2026-12-03T17:30:00Z"), "2026-12-04");
  const current = M.report(d, { from: "2026-12-10", to: "2026-12-11" });
  assert.equal(current.debts.find((x) => x.kind === "SALE").opening, 1e3);
  assert.equal(current.debts.find((x) => x.kind === "SALE").balance, 600);
  d.ledger.filter((l) => l.quantity < 0).forEach((l) => l.totalCost = -999999);
  assert.equal(M.report(d, { to: "2026-12-05" }).cogs, 500);
});
test("returning non-divisible historical COGS preserves exact original cost", () => {
  let d = business();
  let p = order(d, "PURCHASE", [["product-001", 3, 100]], { freight: 1 });
  d = fulfill(p.data, p.result).data;
  let s = order(d, "SALE", [["product-001", 3, 200]]);
  d = fulfill(s.data, s.result).data;
  const o = d.commercialOrders.find((x) => x.id === s.result.id), l = o.lines[0];
  d = act(d, "commercial.return", { id: o.id, lineId: l.id, quantity: 1 }).data;
  d = act(d, "commercial.return", { id: o.id, lineId: l.id, quantity: 2 }).data;
  assert.equal(C.stock(d, "product-001"), 3);
  assert.equal(C.valuation(d, "product-001").value, 301);
  assert.equal(d.commercialOrders.find((x) => x.id === o.id).returnCost, 301);
});
test("open unfulfilled sales reserve credit, cancellation releases reservation", () => {
  let d = seeded();
  d.commercialPartners = [{ id: "customer-001", creditLimit: 1e3 }];
  const s = order(d, "SALE", [["product-001", 4, 200]]);
  assert.throws(() => order(s.data, "SALE", [["product-001", 2, 200]]), /hạn mức/);
  d = act(s.data, "commercial.cancel", { id: s.result.id }).data;
  assert.doesNotThrow(() => order(d, "SALE", [["product-001", 4, 200]]));
});
test("as-of inventory, FIFO quantity age, XYZ, turnover and builder filters", () => {
  let d = seeded(), s = order(d, "SALE", [["product-001", 4, 200]], {}, "2026-12-10T00:00:00Z");
  d = fulfill(s.data, s.result, "2026-12-10T01:00:00Z").data;
  const past = A.analyze(d, { from: "2026-12-01", to: "2026-12-05" });
  assert.equal(past.inventory.find((x) => x.id === "product-001").quantity, 20);
  const end = A.analyze(d, { from: "2026-12-01", to: "2026-12-30" });
  assert.equal(end.aging.filter((x) => x.productId === "product-001").reduce((n, x) => n + x.quantity, 0), 16);
  assert.ok(end.aging[0].ageDays >= 28);
  assert.equal(end.forecast.find((x) => x.id === "product-001").xyz, "Z");
  assert.ok(end.turnover.find((x) => x.id === "product-001").turnover > 0);
  const r = A.buildReport(d, { type: "inventory", from: "2026-12-01", to: "2026-12-30", columns: ["name", "quantity"], filters: [{ field: "quantity", op: "gte", value: 1 }] });
  assert.equal(r.total, 1);
  assert.deepEqual(r.columns, ["name", "quantity"]);
  assert.throws(() => A.buildReport(d, { type: "inventory", columns: ["passwordHash"] }));
});
test("historical stockout observes only days after the first movement", () => {
  const d = seeded(), r = A.analyze(d, { from: "2026-12-01", to: "2026-12-10" });
  assert.equal(r.stockout.find((x) => x.productId === "product-001").observedDays, 9);
  assert.equal(r.stockout.find((x) => x.productId === "product-002").stockoutDays, null);
});
test("partition snapshot exceeds 3m safely, corrupt/orphan chunks cannot become current", () => {
  const f = securityFixture();
  f.c.setupSecurityV16();
  const d = business();
  d.largeText = "Dữ liệu 😀 ".repeat(4e5);
  const row = f.c.snapshot_(f.ss, d, randomUUID());
  assert.equal(f.c.readSnapshotRow_(f.ss, row).largeText, d.largeText);
  const parts = f.sheets.get("SnapshotPartsV16"), saved = parts.rows.at(-1)[4];
  parts.rows.at(-1)[4] = ":tamper";
  assert.throws(() => f.c.readSnapshotRow_(f.ss, row), /checksum/);
  parts.rows.at(-1)[4] = saved;
  f.sheets.get("StateV1").appendRow(["PENDING", "interrupted", "now", "invalid"]);
  assert.equal(f.c.latest_(f.ss).row, row);
});
test("server queries paginate only authorized records and reject mixed revisions", () => {
  const f = securityFixture();
  f.c.setupSecurityV16();
  const root = f.session({ id: "user-root" }), d = business();
  d.products = Array.from({ length: 123 }, (_, n) => ({ ...d.products[0], id: "product-" + n, sku: "SKU" + n }));
  f.c.snapshot_(f.ss, d, randomUUID());
  const first = f.ask("query.page", { collection: "products", limit: 50 }, root.auth);
  assert.equal(first.ok, true, first.error);
  assert.equal(first.rows.length, 50);
  assert.equal(first.total, 123);
  const second = f.ask("query.page", { collection: "products", limit: 50, cursor: first.nextCursor }, root.auth);
  assert.equal(second.rows[0].id, "product-50");
  const ctx = f.session({ id: "none", roleIds: [], warehouseIds: [] });
  assert.equal(f.ask("query.page", { collection: "products" }, ctx.auth).total, 0);
  d.revision++;
  f.c.snapshot_(f.ss, d, randomUUID());
  assert.match(f.ask("query.page", { collection: "products", cursor: first.nextCursor }, root.auth).error, /CONFLICT/);
});
test("native Unicode PDF embeds Vietnamese font and paginates real output", async () => {
  const pdf = await reportPdf("Báo cáo công nợ tiếng Việt", ["name", "quantity"], Array.from({ length: 200 }, (_, n) => ({ name: "Sản phẩm Đồng Nai " + n, quantity: n })), new Uint8Array(readFileSync("public/fonts/DejaVuSans.ttf")));
  assert.ok(pdf.getNumberOfPages() > 1);
  const bytes = Buffer.from(pdf.output("arraybuffer"));
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  assert.ok(bytes.length > 2e4);
});
test("approved operation is required for automatic sale fulfillment and cannot be reused", () => {
  const f = securityFixture();
  f.c.setupSecurityV16();
  const root = f.session({ id: "user-root" }), approver = f.session({ id: "approver" });
  let d = seeded(), sale = order(d, "SALE", [["product-001", 2, 200]]);
  d = sale.data;
  f.c.snapshot_(f.ss, d, randomUUID());
  const settings = f.c.secGet_(f.ss, "settings", "global");
  settings.approvalWarehouses = [W.DEFAULT];
  f.c.secWrite_(f.ss, "settings", settings);
  const data = { id: sale.result.id, lines: sale.result.lines.map((l) => ({ id: l.id, quantity: 2 })) };
  const denied = f.ask("commercial.fulfill", data, root.auth);
  assert.match(denied.error, /APPROVAL_REQUIRED/);
  const list = f.ask("approval.list", {}, root.auth);
  assert.equal(list.rows.length, 1);
  const request = list.rows[0];
  assert.equal(f.ask("approval.decide", { id: request.id, decision: "APPROVED", version: request.version }, approver.auth).ok, true);
  const executeId = randomUUID(), executed = f.ask("operation.execute", { id: request.operationId }, root.auth, executeId);
  assert.equal(executed.ok, true, executed.error);
  assert.equal(C.stock(executed.data, "product-001"), 18);
  assert.equal(f.ask("operation.execute", { id: request.operationId }, root.auth, executeId).duplicate, true);
  assert.equal(f.ask("operation.execute", { id: request.operationId }, root.auth).duplicate, true);
});
test("full backup copies binary media and restores users, settings and inventory with revoked sessions", () => {
  const f = securityFixture();
  f.c.setupSecurityV16();
  const root = f.session({ id: "user-root", username: "root" }), d = seeded();
  f.c.snapshot_(f.ss, d, randomUUID());
  for (const name of ["MediaV11", "BackupV11", "StorageSettingsV11", "RestoreV11", "MigrationV11"]) {
    const sh = f.ss.insertSheet(name);
    sh.appendRow(["JSON"]);
  }
  const file = f.folder.createFile("image.png", "binary-original");
  f.c.storageAppend_(f.ss, "MediaV11", { id: "media-001", fileId: file.getId(), kind: "product", ownerId: "product-001", name: "image.png", mime: "image/png", createdBy: root.user.id, deleted: false });
  const backup = f.c.fullBackup_(f.ss, d, "Manual", randomUUID());
  assert.equal(backup.format, 16);
  assert.equal(backup.files, 1);
  const checked = f.c.fullReadBackup_(backup.fileId);
  assert.equal(checked.data.products[0].name, "Sản phẩm tiếng Việt");
  assert.equal(checked.security.users[0].id, "user-root");
  const changed = structuredClone(d);
  changed.products[0].name = "Changed";
  changed.revision++;
  f.c.snapshot_(f.ss, changed, randomUUID());
  const preview = f.c.fullRestore_(f.ss, changed, { command: "storage.preview", data: { id: backup.id } });
  assert.equal(preview.full, true);
  assert.throws(() => f.c.fullRestore_(f.ss, changed, { command: "storage.restore", requestId: randomUUID(), data: { id: backup.id, revision: 0, confirm: "RESTORE" } }), /CONFLICT/);
  const restored = f.c.fullRestore_(f.ss, changed, { command: "storage.restore", requestId: randomUUID(), actor: root.user.id, data: { id: backup.id, revision: changed.revision, confirm: "RESTORE" } });
  assert.equal(restored.ok, true);
  assert.equal(f.c.latest_(f.ss).data.products[0].name, "Sản phẩm tiếng Việt");
  const media = f.c.storageMedia_(f.ss)[0];
  assert.notEqual(media.fileId, file.getId());
  assert.equal(f.files.find((x) => x.id === media.fileId).content, "binary-original");
  assert.equal(f.ask("list", {}, root.auth).ok, false);
  assert.equal(f.properties.has("RESTORE_IN_PROGRESS_V16"), false);
});
test("full backup rejects missing binaries and checksum tampering before a restore is committed", () => {
  const f = securityFixture();
  f.c.setupSecurityV16();
  f.session({ id: "user-root" });
  const d = business();
  f.c.snapshot_(f.ss, d, randomUUID());
  for (const name of ["MediaV11", "BackupV11", "StorageSettingsV11", "RestoreV11", "MigrationV11"]) f.ss.insertSheet(name).appendRow(["JSON"]);
  const file = f.folder.createFile("x.png", "bytes");
  f.c.storageAppend_(f.ss, "MediaV11", { id: "m", fileId: file.getId(), kind: "product", ownerId: "product-001" });
  f.fail.copyFile = true;
  assert.throws(() => f.c.fullBackup_(f.ss, d, "Manual", randomUUID()), /copy failed/);
  assert.equal(f.c.storageRows_(f.ss, "BackupV11").length, 0);
  f.fail.copyFile = false;
  const backup = f.c.fullBackup_(f.ss, d, "Manual", randomUUID());
  const manifest = JSON.parse(f.files.find((x) => x.id === backup.fileId).content), raw = JSON.parse(manifest.payload);
  f.files.find((x) => x.id === raw.data.products.fileId).content = "[]";
  assert.throws(() => f.c.fullReadBackup_(backup.fileId), /Checksum/);
  assert.equal(f.c.latest_(f.ss).data.products.length, 2);
});
test("restore failure rolls metadata and committed stock back to the pre-restore state", () => {
  const f = securityFixture();
  f.c.setupSecurityV16();
  f.session({ id: "user-root" });
  const d = business();
  f.c.snapshot_(f.ss, d, randomUUID());
  for (const name of ["MediaV11", "BackupV11", "StorageSettingsV11", "RestoreV11", "MigrationV11"]) f.ss.insertSheet(name).appendRow(["JSON"]);
  const backup = f.c.fullBackup_(f.ss, d, "Manual", randomUUID());
  d.products[0].name = "Current state";
  d.revision++;
  f.c.snapshot_(f.ss, d, randomUUID());
  const sh = f.sheets.get("MediaV11"), append = sh.appendRow;
  let once = true;
  sh.appendRow = (row) => {
    if (once) {
      once = false;
      throw Error("simulated interrupted metadata write");
    }
    return append(row);
  };
  assert.throws(() => f.c.fullRestore_(f.ss, d, { command: "storage.restore", requestId: randomUUID(), actor: "user-root", data: { id: backup.id, revision: d.revision, confirm: "RESTORE" } }), /interrupted/);
  assert.equal(f.c.latest_(f.ss).data.products[0].name, "Current state");
  assert.equal(f.properties.has("RESTORE_IN_PROGRESS_V16"), false);
  assert.equal(f.c.secRows_(f.ss, "operations").at(-1).status, "ROLLED_BACK");
});
test("large projected state uses session-bound bounded parts and survives cache eviction", () => {
  const f = securityFixture();
  f.c.setupSecurityV16();
  const root = f.session({ id: "user-root" }), other = f.session({ id: "other-root" }), d = business();
  d.products = Array.from({ length: 1800 }, (_, n) => ({ ...d.products[0], id: "large-" + n, sku: "SKU" + n, description: "Tiếng Việt 😀 ".repeat(80) }));
  f.c.snapshot_(f.ss, d, randomUUID());
  const listed = f.ask("list", {}, root.auth);
  assert.equal(listed.ok, true, listed.error);
  assert.ok(listed.stateTransfer);
  assert.equal(listed.data, void 0);
  const t = listed.stateTransfer, parts = [];
  for (let index = 0; index < t.count; index++) {
    const r = f.ask("state.part", { id: t.id, index }, root.auth);
    assert.equal(r.ok, true, r.error);
    assert.ok(r.text.length <= 22e3);
    parts.push(r.text);
  }
  const restored = JSON.parse(parts.join(""));
  assert.equal(restored.products.length, 1800);
  assert.equal(restored.products[1799].description, d.products[1799].description);
  assert.equal(f.ask("state.part", { id: t.id, index: 0 }, other.auth).ok, false);
  root.user.roleIds = ["viewer"];
  f.c.secWrite_(f.ss, "users", root.user);
  assert.equal(f.ask("state.part", { id: t.id, index: 0 }, root.auth).ok, false);
});
test("full upgrade entry point is idempotent and preserves stock, config IDs and master data", () => {
  const f = securityFixture(), d = seeded();
  f.c.snapshot_(f.ss, d, randomUUID());
  const before = JSON.stringify(d), result = f.c.setupStorvexV160();
  assert.equal(result.version, "1.6.0");
  assert.equal(JSON.stringify(f.c.latest_(f.ss).data), before);
  assert.equal(f.properties.get("SPREADSHEET_ID"), "test-sheet");
  assert.equal(f.properties.get("DRIVE_FOLDER_ID"), "drive");
  const files = f.files.length;
  f.c.setupStorvexV160();
  assert.equal(f.files.length, files);
  assert.equal(C.stock(f.c.latest_(f.ss).data, "product-001"), 20);
});
test("stocktake completion follows the approval plan and retry never adjusts inventory twice", () => {
  const f = securityFixture();
  f.c.setupSecurityV16();
  const root = f.session({ id: "user-root" }), approver = f.session({ id: "counter-approver" }), d = seeded();
  f.c.snapshot_(f.ss, d, randomUUID());
  const created = f.ask("barcode.stocktake.create", { warehouseId: W.DEFAULT, locationId: W.LOC, name: "Approved count" }, root.auth);
  assert.equal(created.ok, true, created.error);
  const id = created.row.id, details = f.ask("barcode.stocktake.get", { id }, root.auth);
  for (const item of details.items) assert.equal(f.ask("barcode.stocktake.count", { id, productId: item.productId, quantity: item.productId === "product-001" ? 21 : 0, revision: details.revision }, root.auth).ok, true);
  const settings = f.c.secGet_(f.ss, "settings", "global");
  settings.approvalWarehouses = [W.DEFAULT];
  f.c.secWrite_(f.ss, "settings", settings);
  assert.match(f.ask("barcode.stocktake.complete", { id, revision: details.revision, confirm: "COMPLETE" }, root.auth).error, /APPROVAL_REQUIRED/);
  const request = f.ask("approval.list", {}, root.auth).rows[0];
  assert.equal(f.ask("approval.decide", { id: request.id, version: request.version, decision: "APPROVED" }, approver.auth).ok, true);
  const executed = f.ask("operation.execute", { id: request.operationId }, root.auth);
  assert.equal(executed.ok, true, executed.error);
  assert.equal(C.stock(executed.data, "product-001"), 21);
  assert.equal(f.ask("operation.execute", { id: request.operationId }, root.auth).duplicate, true);
  assert.equal(C.stock(f.c.latest_(f.ss).data, "product-001"), 21);
});
test("physical scan-history cleanup is previewed, backed up and never removes security audit", () => {
  const f = securityFixture();
  f.c.setupSecurityV16();
  const root = f.session({ id: "user-root" }), d = business();
  f.c.snapshot_(f.ss, d, randomUUID());
  for (const name of ["MediaV11", "BackupV11", "StorageSettingsV11", "RestoreV11", "MigrationV11", "scan_history"]) f.ss.insertSheet(name).appendRow(["JSON"]);
  f.c.storageAppend_(f.ss, "scan_history", { id: "old-scan", at: "2000-01-01T00:00:00Z", events: [] });
  f.c.storageAppend_(f.ss, "scan_history", { id: "new-scan", at: (/* @__PURE__ */ new Date()).toISOString(), events: [] });
  const preview = f.ask("storage.maintenance.preview", { days: 90 }, root.auth);
  assert.equal(preview.count, 1);
  assert.equal(f.ask("storage.maintenance.apply", { days: 90, token: "bad", confirm: "CLEANUP" }, root.auth).ok, false);
  assert.equal(f.c.storageRows_(f.ss, "scan_history").length, 2);
  const result = f.ask("storage.maintenance.apply", { days: 90, token: preview.token, confirm: "CLEANUP" }, root.auth);
  assert.equal(result.ok, true, result.error);
  assert.equal(result.removed, 1);
  assert.equal(f.c.storageRows_(f.ss, "scan_history")[0].id, "new-scan");
  assert.ok(f.c.storageRows_(f.ss, "BackupV11").some((x) => x.type === "Pre-Maintenance"));
  assert.ok(f.c.secRows_(f.ss, "audit").length > 0);
});

test('report presets are private, versioned, removable and retry-safe',()=>{const f=securityFixture();f.c.setupSecurityV16();const root=f.session({id:'user-root'}),other=f.session({id:'other-root'}),d=business();f.c.snapshot_(f.ss,d,randomUUID());const requestId=randomUUID(),payload={name:'Tồn kho cá nhân',config:{type:'inventory',columns:['name','quantity']}};const saved=f.ask('report.view.save',payload,root.auth,requestId);assert.equal(saved.ok,true,saved.error);assert.equal(f.ask('report.view.save',payload,root.auth,requestId).duplicate,true);assert.equal(f.ask('report.views',{},root.auth).rows.length,1);assert.equal(f.ask('report.views',{},other.auth).rows.length,0);const value=saved.value;assert.equal(f.ask('report.view.save',{id:value.id,name:'Changed',version:0,config:value.config},root.auth).ok,false);assert.equal(f.ask('report.view.save',{id:value.id,name:value.name,version:value.version,config:value.config,deleted:true},root.auth).ok,true);assert.equal(f.ask('report.views',{},root.auth).rows.length,0);});
