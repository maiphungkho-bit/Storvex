import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
test("storage metadata, checksum, settings and migration guard", () => {
  const sheets = /* @__PURE__ */ new Map();
  const ss = { getSheetByName: (n) => sheets.get(n) };
  for (const n of ["MediaV11", "BackupV11", "StorageSettingsV11", "MigrationV11"]) {
    const rows = [["JSON"]];
    sheets.set(n, { getLastRow: () => rows.length, appendRow: (r) => rows.push(r), getRange: (start, col, count) => ({ getValues: () => rows.slice(start - 1, start - 1 + count) }) });
  }
  const c = vm.createContext({ SpreadsheetApp: { flush() {
  } }, Utilities: { DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" }, computeDigest: (a, s) => Array.from(createHash(a).update(s).digest()) } });
  vm.runInContext(readFileSync("google-apps-script/Storage.gs", "utf8"), c);
  assert.equal(c.storageSettings_(ss).hour, 2);
  assert.equal(c.storageHash_("abc"), createHash("sha256").update("abc").digest("hex"));
  c.storageAppend_(ss, "MediaV11", { id: "a", deleted: false });
  c.storageAppend_(ss, "MediaV11", { id: "a", deleted: true });
  assert.equal(c.storageMedia_(ss).length, 1);
  assert.equal(c.storageMedia_(ss)[0].deleted, true);
  assert.throws(() => c.storageCommand_(ss, {}, { command: "storage.settings", data: { hour: 99 } }));
  assert.equal(c.storageCommand_(ss, {}, { command: "storage.settings", data: { auto: true, frequency: "daily", hour: 3, retention: 30 } }).ok, true);
  assert.equal(c.storageSettings_(ss).hour, 3);
});
