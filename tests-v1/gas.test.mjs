import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac, randomUUID } from "node:crypto";
import vm from "node:vm";
test("Apps Script migration, committed snapshot, request retry and Drive backup", () => {
  const sheets = /* @__PURE__ */ new Map(), properties = /* @__PURE__ */ new Map([["GAS_SECRET", "x".repeat(64)], ["DRIVE_FOLDER_ID", "backups"]]), files = [];
  let locked = false;
  const ss = { getId: () => "sheet-id", getSheetByName: (n) => sheets.get(n), insertSheet(n) {
    const rows = [];
    const sh = { getLastRow: () => rows.length, getLastColumn: () => rows[0]?.length || 0, appendRow: (r) => rows.push([...r]), setFrozenRows() {
    }, getRange: (start, col, count = 1, width = 1) => ({ getValues: () => rows.slice(start - 1, start - 1 + count).map((row) => row.slice(col - 1, col - 1 + width)), setValue: (v) => {
      rows[start - 1][col - 1] = v;
    }, createTextFinder: (text) => ({ matchEntireCell() {
      return this;
    }, useRegularExpression() {
      return this;
    }, findNext() {
      for (let i = start - 1; i < start - 1 + count; i++) if (rows[i]?.[col - 1] === text) return { getRow: () => i + 1 };
      return null;
    } }) }) };
    sheets.set(n, sh);
    return sh;
  } };
  const c = vm.createContext({ console, Date, Math, JSON, Number, Map, Set, SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush() {
  } }, PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => properties.get(k), setProperty: (k, v) => properties.set(k, v) }) }, LockService: { getScriptLock: () => ({ tryLock: () => {
    assert.equal(locked, false);
    locked = true;
    return true;
  }, releaseLock: () => {
    assert.equal(locked, true);
    locked = false;
  } }) }, ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s) => ({ setMimeType: () => s }) }, Utilities: { computeDigest: (a, s) => Array.from(createHmac("sha256", "fixture").update(s).digest()), DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "UTF_8" }, getUuid: () => randomUUID(), computeHmacSha256Signature: (s, k) => Array.from(createHmac("sha256", k).update(s).digest()) }, DriveApp: { getFolderById: () => ({ createFile: (...args) => {
    files.push(args);
    return { getName: () => args[0] };
  } }) }, MimeType: { PLAIN_TEXT: "text" } });
  vm.runInContext(readFileSync("google-apps-script/Code.gs", "utf8"), c);
  c.setupStorvex();
  const legacy = ss.insertSheet("Products");
  legacy.appendRow(["id", "json"]);
  legacy.appendRow(["old-id", JSON.stringify({ id: "legacy-product-1", sku: "OLD", name: "Cũ", unit: "Cái", min: 0 })]);
  const movements = ss.insertSheet("Movements");
  movements.appendRow(["id", "json"]);
  movements.appendRow(["old-move", JSON.stringify({ id: "old-movement-1", productId: "legacy-product-1", type: "IN", qty: 12, createdAt: (/* @__PURE__ */ new Date()).toISOString() })]);
  const preview = c.previewMigration();
  assert.equal(preview.stock[0].before, 12);
  assert.equal(preview.stock[0].after, 12);
  assert.equal(c.applyMigration().status, "APPLIED");
  assert.equal(c.applyMigration().status, "ALREADY_APPLIED");
  assert.equal(files.length, 1);
  Object.keys(c.SEC_TABLES_).forEach((k) => {
    const sh = ss.insertSheet(c.SEC_TABLES_[k]);
    sh.appendRow(["ID", "Revision", "Chunk", "Chunks", "JSON", "At"]);
  });
  properties.set("SECURITY_SCHEMA_V16", "16");
  c.StorvexSecurity.defaults().forEach((r) => c.secWrite_(ss, "roles", r));
  c.secWrite_(ss, "users", { id: "test-admin", username: "admin", name: "Admin", roleIds: ["super"], warehouseIds: ["*"], groupIds: [], epoch: 1, active: true });
  c.secWrite_(ss, "sessions", { id: "test-session", userId: "test-admin", csrf: "test-csrf", epoch: 1, expires: new Date(Date.now() + 36e5).toISOString() });
  const ask = (command, data = {}, requestId = "v1-test-request-0001") => {
    const payload = JSON.stringify({ command, data, requestId, ts: Date.now(), authDigest: "test-session", csrf: "test-csrf" }), sig = createHmac("sha256", "x".repeat(64)).update(payload).digest("hex");
    return JSON.parse(c.doPost({ postData: { contents: JSON.stringify({ payload, sig }) } }));
  };
  let result = ask("master.save", { kind: "products", value: { sku: "NEW", name: "Mới", unitId: "unit-each" } });
  assert.equal(result.ok, true, JSON.stringify(result));
  const rev = result.data.revision;
  assert.equal(ask("master.save", { kind: "products", value: { sku: "NEW", name: "Mới", unitId: "unit-each" } }).data.revision, rev);
  assert.equal(ask("master.save", { kind: "products", value: { sku: "OTHER", name: "Khác", unitId: "unit-each" } }).ok, false);
  assert.equal(ask("list", {}, "").data.products.length, 2);
  assert.equal(ask("backup", {}, "v1-backup-request-0001").ok, true);
  assert.equal(files.length, 2);
  assert.equal(locked, false);
});
