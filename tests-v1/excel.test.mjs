import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { makeWorkbook, parseWorkbook } from "../public/excel.js";
test("XLSX roundtrip handles Vietnamese and sparse rows", () => {
  const before = global.DOMParser;
  try {
    global.DOMParser = new JSDOM("").window.DOMParser;
    const bytes = makeWorkbook(["sku", "name", "min", "price"], [["SP-01", "Túi đóng hàng", 3, 2e4], ["SP-02", "Màng xốp", 0, 0]]);
    const rows = parseWorkbook(bytes);
    assert.equal(rows[1][1], "Túi đóng hàng");
    assert.equal(rows[2][3], "0");
    assert.throws(() => parseWorkbook(new Uint8Array(16e5)), /tối đa/);
  } finally {
    global.DOMParser = before;
  }
});
