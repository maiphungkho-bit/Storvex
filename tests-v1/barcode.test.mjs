import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import "../public/core.js";
import "../public/barcode-core.js";
import QRCode from "qrcode";
import JsBarcode from "jsbarcode";
import { JSDOM } from "jsdom";
import { performance } from "node:perf_hooks";
const C = globalThis.StorvexBarcode, Core = globalThis.StorvexCore;
test("EAN/UPC checksum, leading zeros, UPC aliases, 5000 products and 100 scans", () => {
  assert.equal(C.normalize("012345678905", "UPCA"), "012345678905");
  assert.throws(() => C.normalize("012345678906", "UPCA"));
  assert.equal(C.key("012345678905"), "0012345678905");
  const products = Array.from({ length: 5e3 }, (_, i) => ({ id: "p" + i, barcode: "CODE" + i, unitId: "unit-each" }));
  const index = C.catalog(products, []), lines = [];
  const t = performance.now();
  for (let i = 0; i < 100; i++) {
    const r = index.get(C.key("CODE123"));
    C.addLine(lines, products[123], { id: r.unitId }, 1, "IN", 0);
  }
  const elapsed = performance.now() - t;
  assert.equal(lines[0].quantity, 100);
  assert.equal(index.size, 5e3);
  assert.ok(elapsed < 100);
  console.log("5000-index / 100 cumulative lookups ms:", elapsed.toFixed(3));
  assert.throws(() => C.addLine([], products[0], { id: "unit-each" }, 2, "OUT", 1));
  assert.equal(C.catalog([{ id: "p", barcode: "X" }, { id: "q", barcode: "X" }], []).get("X"), null);
});
test("Standards encoders produce QR and real Code128/EAN/UPC SVG", () => {
  const qr = QRCode.create("STORVEX:product-001", { errorCorrectionLevel: "M" });
  assert.ok(qr.modules.size >= 21);
  const dom = new JSDOM('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  for (const [format, v] of [["CODE128", "SV-0000000001"], ["EAN13", "4006381333931"], ["EAN8", "96385074"], ["UPC", "012345678905"]]) {
    const svg = dom.window.document.querySelector("svg");
    JsBarcode(svg, v, { format, xmlDocument: dom.window.document });
    assert.ok(svg.querySelectorAll("rect").length > 10);
  }
  dom.window.close();
});
function mock() {
  const tables = /* @__PURE__ */ new Map(), files = [], folders = /* @__PURE__ */ new Map();
  const ss = { getSheetByName: (n) => tables.get(n), insertSheet(n) {
    const rows = [];
    let cols = 26;
    const s = { rows, getLastRow: () => rows.length, getMaxColumns: () => cols, insertColumnsAfter: (at, num) => cols += num, appendRow: (r) => rows.push([...r]), setFrozenRows() {
    }, getRange: (i, j, n2 = 1, w = 1) => ({ getValues: () => rows.slice(i - 1, i - 1 + n2).map((r) => r.slice(j - 1, j - 1 + w)), setValue: (v) => rows[i - 1][j - 1] = v }) };
    tables.set(n, s);
    return s;
  } };
  function folder(path) {
    return { getFoldersByName: (n) => ({ hasNext: () => folders.has(path + "/" + n), next: () => folders.get(path + "/" + n) }), createFolder: (n) => {
      const f = folder(path + "/" + n);
      folders.set(path + "/" + n, f);
      return f;
    }, createFile: (name, body) => {
      const f = { getId: () => String(files.length), getName: () => name, getSize: () => body.length };
      files.push({ name, body });
      return f;
    } };
  }
  const root = folder("root");
  const c = vm.createContext({ console, SpreadsheetApp: { flush() {
  } }, PropertiesService: { getScriptProperties: () => ({ getProperty: () => "root" }) }, DriveApp: { getFolderById: () => root }, MimeType: { PLAIN_TEXT: "text" }, Utilities: { getUuid: randomUUID, DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" }, computeDigest: (a, s) => Array.from(createHash(a).update(s).digest()) } });
  vm.runInContext(readFileSync("google-apps-script/Code.gs", "utf8"), c);
  ss.insertSheet("StateV1").appendRow(["Revision", "Commit ID", "Committed At", "JSON"]);
  return { c, ss, tables, files };
}
test("GAS migration idempotence, 5000 product snapshot, duplicate code, stocktake retry and atomic adjustment", () => {
  const { c, ss, files } = mock();
  let d = Core.blank();
  d.products = Array.from({ length: 5e3 }, (_, i) => ({ id: "product-" + i, sku: "SKU" + i, name: "Sản phẩm " + i, active: true, barcode: "", unitId: "unit-each", price: 100 }));
  let row = c.snapshot_(ss, d, "seed");
  assert.equal(c.latest_(ss).data.products.length, 5e3);
  assert.equal(c.readSnapshotRow_(ss, row).products[4999].name, "Sản phẩm 4999");
  assert.equal(c.setupBarcodeV12_(ss, d), "APPLIED");
  assert.equal(c.setupBarcodeV12_(ss, d), "ALREADY_APPLIED");
  assert.equal(files.length, 1);
  d.products = d.products.slice(0, 2);
  row = c.snapshot_(ss, d, "small");
  function ask(command, data = {}, id2 = randomUUID()) {
    const current = c.latest_(ss);
    return c.bcCommand_(ss, current.data, { command: "barcode." + command, data, requestId: id2 }, current);
  }
  const id = randomUUID(), a = ask("generate", { productId: "product-0", type: "CODE128", unitId: "unit-each" }, id);
  assert.equal(a.row.value, ask("generate", { productId: "product-0", type: "CODE128", unitId: "unit-each" }, id).row.value);
  assert.throws(() => ask("save", { productId: "product-1", value: a.row.value, type: "CODE128" }));
  const session = ask("stocktake.create", { name: "Count" }).row.id;
  let result = ask("stocktake.get", { id: session });
  assert.equal(result.items.length, 2);
  assert.throws(() => ask("stocktake.complete", { id: session, revision: result.revision, confirm: "COMPLETE" }));
  for (const item of result.items) ask("stocktake.count", { id: session, productId: item.productId, quantity: item.productId === "product-0" ? 5 : 0, revision: result.revision });
  const completeId = randomUUID();
  assert.equal(ask("stocktake.complete", { id: session, revision: result.revision, confirm: "COMPLETE" }, completeId).ok, true);
  assert.equal(Core.stock(c.latest_(ss).data, "product-0"), 5);
  assert.equal(ask("stocktake.complete", { id: session, revision: result.revision, confirm: "COMPLETE" }, completeId).duplicate, true);
  assert.equal(Core.stock(c.latest_(ss).data, "product-0"), 5);
  assert.equal(ask("stocktake.get", { id: session }).session.status, "COMPLETED");
});
test("500-label PDF layout and output with real jsPDF", async () => {
  const { makeLabels } = await import("../public/barcode-ui.js");
  const icon = "data:image/png;base64," + readFileSync("public/icon-192.png").toString("base64");
  const pdf = await makeLabels([{ product: { id: "p" }, barcode: { id: "b" }, copies: 500 }], { width: 50, height: 30 }, async () => ({ toDataURL: () => icon }));
  assert.equal(pdf.getNumberOfPages(), 14);
  const bytes = Buffer.from(pdf.output("arraybuffer"));
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  console.log("500 labels rendered to", pdf.getNumberOfPages(), "A4 pages,", bytes.length, "bytes");
});
test("GAS V1.3 backup-first migration, repeat no extra backup, scoped stocktake", () => {
  const { c, ss, files } = mock();
  let d = Core.blank();
  d.products = [{ id: "product-001", sku: "A", name: "A", active: true, unitId: "unit-each", price: 100 }];
  c.snapshot_(ss, d, "seed");
  c.setupBarcodeV12_(ss, d);
  let current = c.setupWarehouseV13_(ss, c.latest_(ss));
  assert.equal(current.data.warehouseSchema, 13);
  const n = files.length;
  assert.equal(c.setupWarehouseV13_(ss, c.latest_(ss)).row, current.row);
  assert.equal(files.length, n);
  const r = c.StorvexCore.action(current.data, "warehouse.save", { code: "WH-B", name: "Kho B" }, { requestId: randomUUID() });
  c.snapshot_(ss, r.data, "warehouse");
  const w = r.result.id, l = c.StorvexWarehouse.defaultLoc(r.data, w);
  function ask(command, data = {}, id = randomUUID()) {
    const cur = c.latest_(ss);
    return c.bcCommand_(ss, cur.data, { command: "barcode." + command, data, requestId: id }, cur);
  }
  const session = ask("stocktake.create", { name: "B", warehouseId: w, locationId: l }).row.id;
  const v = ask("stocktake.get", { id: session });
  ask("stocktake.count", { id: session, productId: "product-001", quantity: 7, revision: v.revision });
  ask("stocktake.complete", { id: session, revision: v.revision, confirm: "COMPLETE" });
  const after = c.latest_(ss).data;
  assert.equal(c.StorvexCore.stock(c.StorvexWarehouse.scope(after, w, l), "product-001"), 7);
  assert.equal(c.StorvexCore.stock(c.StorvexWarehouse.scope(after, c.StorvexWarehouse.DEFAULT), "product-001"), 0);
});
