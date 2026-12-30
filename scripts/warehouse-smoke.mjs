import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const w = new JSDOM(readFileSync("public/index.html", "utf8"), { url: "http://localhost:3000", runScripts: "dangerously", pretendToBeVisual: true }).window;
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
};
w.eval(readFileSync("public/bundle.js", "utf8"));
await new Promise((r) => setTimeout(r, 50));
const $ = (s) => w.document.querySelector(s);
$("[data-page=warehouses]").click();
$("[data-wh-tab=master]").click();
$("#wh-code").value = "WH-TEST";
$("#wh-name").value = "Kho test";
$("[data-wh=save-warehouse]").click();
await new Promise((r) => setTimeout(r, 30));
const d = JSON.parse(w.localStorage.getItem("storvex-demo-v1"));
assert.equal(d.warehouses.length, 2);
$("[data-wh=close]").click();
$("#warehouse-select").value = d.warehouses[1].id;
$("#warehouse-select").dispatchEvent(new w.Event("change", { bubbles: true }));
assert.equal(w.localStorage.getItem("storvex-selected-warehouse"), d.warehouses[1].id);
$("[data-act=new-IN]").click();
assert.equal($("#wh-doc-warehouse").value, d.warehouses[1].id);
console.log("Warehouse DOM smoke PASS: create, switch, preselected receipt");
w.close();
