import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const dom = new JSDOM(readFileSync("public/index.html", "utf8"), { url: "http://localhost:3000", runScripts: "dangerously", pretendToBeVisual: true }), w = dom.window;
w.crypto.randomUUID = randomUUID;
w.scrollTo = () => {
};
w.matchMedia = () => ({ matches: false });
w.structuredClone = structuredClone;
w.fetch = async () => ({ ok: true, json: async () => ({ mode: "demo", configured: true, authenticated: false }) });
w.HTMLDialogElement.prototype.showModal = function() {
  this.open = true;
};
w.HTMLDialogElement.prototype.close = function() {
  this.open = false;
};
const $ = (s) => w.document.querySelector(s), until = async (fn) => {
  const end = Date.now() + 5e3;
  while (!fn()) {
    if (Date.now() > end) throw Error(w.document.body.textContent.slice(-2500));
    await new Promise((r) => setTimeout(r, 10));
  }
}, submit = (s) => $(s).dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
try {
  w.eval(readFileSync("public/bundle.js", "utf8"));
  await until(() => $(".shell"));
  const C = w.StorvexCore, W = w.StorvexWarehouse, M = w.StorvexCommercial;
  let d = M.migrate(W.migrate(C.blank()));
  d.products = [{ id: "product-001", sku: "P1", name: "Hàng kiểm thử", unitId: "unit-each", active: true, price: 100, salePrice: 200, min: 1 }];
  d.suppliers = [{ id: "supplier-001", code: "NCC", name: "Nhà cung cấp", active: true }];
  d.customers = [{ id: "customer-001", code: "KH", name: "Khách hàng", active: true }];
  w.localStorage.setItem("storvex-demo-v1", JSON.stringify(d));
  $("[data-act=refresh]").click();
  await until(() => w.StorvexInventory().products.length === 1);
  w.StorvexNavigate("commerce-purchase");
  await until(() => $("#workspace-root [data-work=new-order]"));
  $("#workspace-root [data-work=new-order]").click();
  await until(() => $("[data-work-form=order]"));
  $("[data-work-form=order] [name=productId]").value = "product-001";
  $("[data-work-form=order] [name=quantity]").value = 10;
  $("[data-work-form=order] [name=price]").value = 100;
  submit("[data-work-form=order]");
  await until(() => JSON.parse(w.localStorage.getItem("storvex-demo-v1")).commercialOrders.length === 1);
  await until(() => $("#workspace-root [data-work=detail]"));
  $("#workspace-root [data-work=detail]").click();
  $("#workspace-root [data-work=fulfill]").click();
  submit("[data-work-form=fulfill]");
  await until(() => JSON.parse(w.localStorage.getItem("storvex-demo-v1")).ledger.length === 1);
  w.StorvexNavigate("commerce-pos");
  await until(() => $("[data-work-form=pos]"));
  $("[data-work-form=pos] [name=productId]").value = "product-001";
  $("[data-work-form=pos] [name=quantity]").value = 2;
  $("[data-work-form=pos] [name=price]").value = 200;
  submit("[data-work-form=pos]");
  await until(() => JSON.parse(w.localStorage.getItem("storvex-demo-v1")).commercialOrders.length === 2);
  assert.equal(C.stock(JSON.parse(w.localStorage.getItem("storvex-demo-v1")), "product-001"), 8);
  w.StorvexNavigate("analytics");
  await until(() => $("#workspace-root [data-work-result] table"));
  assert.ok($("#workspace-root [data-work-metrics]").textContent.includes("Giá trị tồn"));
  $("#workspace-root [data-work=builder]").click();
  await until(() => $("[data-work-form=builder]"));
  assert.ok($("[data-work-form=builder] [name=columns]"));
  submit("[data-work-form=builder]");
  await until(() => $("#workspace-root [data-work=save-view]"));
  await new Promise((r) => setTimeout(r, 10));
  $("#workspace-root [data-work=save-view]").click();
  await until(() => $("[data-work-form=save-view] [name=name]"));
  $("[data-work-form=save-view] [name=name]").value = "Báo cáo đã lưu";
  submit("[data-work-form=save-view]");
  await until(() => $("#workspace-root [data-work=load-view]"));
  await new Promise((r) => setTimeout(r, 10));
  $("#workspace-root [data-work=dashboard]").click();
  await until(() => $("[data-work-form=dashboard]"));
  submit("[data-work-form=dashboard]");
  await until(() => $("#workspace-root [data-work-metrics]"));
  assert.equal(JSON.parse(w.localStorage.getItem("storvex-report-views")).filter((x) => x.kind === "dashboard").length, 1);
  console.log("Workspace DOM PASS: separate purchase, fulfill, POS, stock, report builder, saved report and custom dashboard");
} finally {
  w.StorvexIdentity = null;
  await new Promise((r) => setTimeout(r, 0));
  w.close();
}
