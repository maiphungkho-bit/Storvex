import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const w = new JSDOM(readFileSync("public/index.html", "utf8"), { url: "http://localhost:3000", runScripts: "dangerously", pretendToBeVisual: true }).window;
const d = { schema: 1, revision: 1, products: [{ id: "product-001", sku: "SP001", name: "Sản phẩm thử", barcode: "TEST-001", unitId: "unit-each", active: true, min: 0, max: 0, price: 1e3, salePrice: 2e3 }], categories: [], units: [{ id: "unit-each", name: "Cái", ratio: 1, active: true }], suppliers: [], customers: [], documents: [], ledger: [], audit: [], settings: { currency: "VND", lowDays: 90 } };
w.localStorage.setItem("storvex-demo-v1", JSON.stringify(d));
w.fetch = async () => ({ ok: true, json: async () => ({ mode: "demo", configured: true, authenticated: false }) });
w.crypto.randomUUID = randomUUID;
w.scrollTo = () => {
};
w.confirm = () => true;
w.HTMLDialogElement.prototype.showModal = function() {
  this.open = true;
};
w.HTMLDialogElement.prototype.close = function() {
  this.open = false;
  this.dispatchEvent(new w.Event("close"));
};
w.HTMLMediaElement.prototype.pause = function() {
};
w.eval(readFileSync("public/bundle.js", "utf8"));
await new Promise((r) => setTimeout(r, 30));
const $ = (s) => w.document.querySelector(s);
$("[data-act=barcode-open]").click();
await new Promise((r) => setTimeout(r, 30));
$("#bc-mode").value = "receipt";
$("#bc-mode").dispatchEvent(new w.Event("change", { bubbles: true }));
for (let i = 0; i < 100; i++) {
  $("#bc-input").value = "TEST-001";
  $("#bc-input").dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
}
assert.equal($('[data-bc-qty="0"]').value, "100");
$("[data-bc=draft]").click();
await new Promise((r) => setTimeout(r, 20));
assert.equal($("#doc-form [name=quantity]").value, "100");
assert.equal($("#doc-form [name=productId]").value, "product-001");
assert.equal(JSON.parse(w.localStorage.getItem("storvex-demo-v1")).ledger.length, 0);
console.log("Barcode DOM smoke PASS: 100 HID-like events, draft transfer, no inventory commit");
w.close();
