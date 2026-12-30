import vm from "node:vm";
import { readFileSync } from "node:fs";
import { createHash, createHmac, randomUUID } from "node:crypto";
export function securityFixture() {
  const sheets = /* @__PURE__ */ new Map(), properties = /* @__PURE__ */ new Map([["SPREADSHEET_ID", "test-sheet"], ["GAS_SECRET", "a".repeat(64)], ["DRIVE_FOLDER_ID", "drive"]]), files = [], fail = { copy: false, move: false, append: null };
  let locked = false;
  const ss = { getId: () => "test-sheet", copy(name) {
    if (fail.copy) throw Error("copy failed");
    const f = { id: "copy-" + files.length, name };
    files.push(f);
    return { getId: () => f.id };
  }, getSheetByName: (n) => sheets.get(n), insertSheet(name) {
    const rows = [];
    let cols = 6;
    const sh = { rows, getLastRow: () => rows.length, getLastColumn: () => Math.max(...rows.map((r) => r.length), 0), getMaxColumns: () => cols, insertColumnsAfter: (at, n) => cols += n, appendRow: (r) => {
      if (fail.append === name) throw Error("append failed");
      rows.push([...r]);
    }, setFrozenRows() {
    }, clearContents() {
      rows.length = 0;
    }, deleteRows(start, count) {
      rows.splice(start - 1, count);
    }, getRange: (start, col, count = 1, width = 1) => ({ getValues: () => Array.from({ length: count }, (_, i) => Array.from({ length: width }, (_2, j) => rows[start - 1 + i]?.[col - 1 + j] ?? "")), setValue: (v) => {
      rows[start - 1] = rows[start - 1] || [];
      rows[start - 1][col - 1] = v;
    }, setValues: (values) => {
      values.forEach((r, i) => {
        rows[start - 1 + i] = rows[start - 1 + i] || [];
        r.forEach((v, j) => rows[start - 1 + i][col - 1 + j] = v);
      });
    }, createTextFinder: (text) => ({ matchEntireCell() {
      return this;
    }, useRegularExpression() {
      return this;
    }, findNext() {
      for (let i = start - 1; i < start - 1 + count; i++) if (rows[i]?.[col - 1] === text) return { getRow: () => i + 1 };
      return null;
    } }) }) };
    sheets.set(name, sh);
    return sh;
  } };
  const folder = { getId: () => "fixture-folder", setTrashed() {
  }, getFoldersByName: () => ({ hasNext: () => true, next: () => folder }), createFolder: () => folder, createFile(name, content) {
    const id = "file-" + files.length;
    files.push({ id, name, content });
    return { getId: () => id, getName: () => name, getSize: () => Buffer.byteLength(String(content)), setTrashed() {
    } };
  } };
  const context = vm.createContext({ console: { error() {
  } }, Date, Math, JSON, Number, Map, Set, SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush() {
  } }, PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => properties.get(k), setProperty: (k, v) => properties.set(k, v), deleteProperty: (k) => properties.delete(k) }) }, LockService: { getScriptLock: () => ({ tryLock: () => {
    if (locked) throw Error("Nested lock");
    locked = true;
    return true;
  }, releaseLock: () => {
    locked = false;
  } }) }, ContentService: { MimeType: { JSON: "json" }, createTextOutput: (s) => ({ setMimeType: () => s }) }, Utilities: { Charset: { UTF_8: "UTF_8" }, DigestAlgorithm: { SHA_256: "sha256" }, getUuid: randomUUID, computeHmacSha256Signature: (s, k) => Array.from(createHmac("sha256", k).update(s).digest()), computeDigest: (a, s) => Array.from(createHash("sha256").update(s).digest()), base64Encode: (b) => Buffer.from(b).toString("base64"), base64Decode: (s) => Array.from(Buffer.from(s, "base64")), newBlob: (bytes, mime, name) => ({ bytes, mime, name }) }, DriveApp: { getFolderById: () => folder, getFileById: (id) => ({ getName: () => files.find((f) => f.id === id)?.name || id, getSize: () => Buffer.byteLength(String(files.find((f) => f.id === id)?.content || "")), makeCopy(name, target) {
    if (fail.copyFile) throw Error("file copy failed");
    return target.createFile(name, files.find((f) => f.id === id)?.content || "binary");
  }, moveTo() {
    if (fail.move) throw Error("move failed");
  }, getBlob: () => ({ getBytes: () => [137, 80, 78, 71, 1], getDataAsString: () => files.find((f) => f.id === id)?.content || "" }), isTrashed: () => false }) }, MimeType: { PLAIN_TEXT: "text" } });
  vm.runInContext(readFileSync("google-apps-script/Code.gs", "utf8"), context);
  context.setupStorvex();
  function ask(command, data = {}, auth = {}, requestId = randomUUID()) {
    const payload = JSON.stringify({ command, data, requestId, ts: Date.now(), clientIp: "test-ip", device: "Fixture", ...auth });
    return JSON.parse(context.doPost({ postData: { contents: JSON.stringify({ payload, sig: createHmac("sha256", "a".repeat(64)).update(payload).digest("hex") }) } }));
  }
  function session(user = {}) {
    const u = { id: randomUUID(), username: "test-user", name: "Test", active: true, roleIds: ["super"], warehouseIds: ["*"], groupIds: [], departmentId: "", epoch: 1, version: 1, credentialVersion: 1, mustChange: false, ...user };
    context.secWrite_(ss, "users", u);
    const authDigest = randomUUID(), csrf = randomUUID();
    context.secWrite_(ss, "sessions", { id: authDigest, userId: u.id, csrf, epoch: u.epoch, expires: new Date(Date.now() + 36e5).toISOString() });
    return { user: u, auth: { authDigest, csrf } };
  }
  return { c: context, ss, sheets, properties, files, fail, ask, session, folder, get locked() {
    return locked;
  } };
}
