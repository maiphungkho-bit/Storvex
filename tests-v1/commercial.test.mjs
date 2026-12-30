import test from "node:test";
import assert from "node:assert/strict";
import "../public/core.js";
import "../public/warehouse-core.js";
import "../public/commercial-core.js";
const C = globalThis.StorvexCore, W = globalThis.StorvexWarehouse, M = globalThis.StorvexCommercial;
const run = (d, c, a) => C.action(d, c, a, { requestId: crypto.randomUUID() });
function init() {
  let d = M.migrate(W.migrate(C.blank()));
  for (const [kind, value] of [["products", { id: "product-001", sku: "A", name: "A" }], ["suppliers", { id: "supplier-001", code: "S", name: "S" }], ["customers", { id: "customer-001", code: "C", name: "C" }]]) d = run(d, "master.save", { kind, value }).data;
  return d;
}
function order(d, kind, quantity, price) {
  return run(d, "commercial.order", { kind, partnerId: kind === "SALE" ? "customer-001" : "supplier-001", warehouseId: W.DEFAULT, lines: [{ productId: "product-001", locationId: W.LOC, quantity, price }] });
}
function fulfill(r, q) {
  return run(r.data, "commercial.fulfill", { id: r.result.id, lines: [{ id: r.result.lines[0].id, quantity: q }] });
}
test("migration preserves data and is idempotent", () => {
  const d = init();
  assert.deepEqual(M.migrate(d), d);
  assert.equal(d.commercialOrders.length, 0);
});
test("partial purchase, sale, payment and return", () => {
  let r = order(init(), "PURCHASE", 100, 80);
  r = fulfill(r, 60);
  assert.equal(C.stock(r.data, "product-001"), 60);
  assert.equal(M.due(r.data, r.result), 4800);
  r = fulfill(r, 40);
  assert.equal(C.stock(r.data, "product-001"), 100);
  r = order(r.data, "SALE", 20, 125);
  r = fulfill(r, 20);
  assert.equal(r.result.cost, 1600);
  assert.equal(r.result.recognized, 2500);
  assert.equal(C.stock(r.data, "product-001"), 80);
  r = run(r.data, "commercial.payment", { id: r.result.id, amount: 1e3, method: "cash" });
  assert.equal(M.due(r.data, r.result), 1500);
  r = run(r.data, "commercial.return", { id: r.result.id, lineId: r.result.lines[0].id, quantity: 5 });
  assert.equal(C.stock(r.data, "product-001"), 85);
  assert.equal(M.due(r.data, r.result), 875);
  assert.equal(r.result.returnCost, 400);
  assert.throws(() => run(r.data, "document.cancel", { id: r.result.events[0].docId, reason: "x" }));
});
test("reject insufficient stock without mutation", () => {
  const r = order(init(), "SALE", 1, 100);
  const before = JSON.stringify(r.data);
  assert.throws(() => fulfill(r, 1));
  assert.equal(JSON.stringify(r.data), before);
});
test("freight allocated into inventory, not supplier debt", () => {
  let r = run(init(), "commercial.order", { kind: "PURCHASE", partnerId: "supplier-001", warehouseId: W.DEFAULT, freight: 200, lines: [{ productId: "product-001", locationId: W.LOC, quantity: 100, price: 80 }] });
  r = fulfill(r, 100);
  assert.equal(M.due(r.data, r.result), 8e3);
  assert.equal(r.result.cost, 8200);
});
test("price effective dates and partner credit limit", () => {
  let d = init();
  d = run(d, "commercial.price", { productId: "product-001", type: "retail", price: 123, from: "2026-01-01", to: "2026-12-31" }).data;
  assert.equal(M.priceFor(d, "product-001", "retail", "", "2026-06-01"), 123);
  d = run(d, "commercial.partner", { kind: "customers", partner: { id: "customer-001", code: "C", name: "C" }, creditLimit: 50 }).data;
  assert.throws(() => order(d, "SALE", 1, 100), /hạn mức/);
});
test("multi order allocation atomic and report", () => {
  let r = fulfill(order(init(), "PURCHASE", 10, 80), 10), a = r.result.id;
  r = fulfill(order(r.data, "PURCHASE", 10, 80), 10);
  const b = r.result.id;
  const before = JSON.stringify(r.data);
  assert.throws(() => run(r.data, "commercial.allocate", { method: "bank", allocations: [{ id: a, amount: 100 }, { id: b, amount: 999 }] }));
  assert.equal(JSON.stringify(r.data), before);
  r = run(r.data, "commercial.allocate", { method: "bank", allocations: [{ id: a, amount: 100 }, { id: b, amount: 200 }] });
  const report = M.report(r.data);
  assert.equal(report.cash.reduce((n, x) => n + x.amount, 0), -300);
  assert.equal(report.debts.reduce((n, x) => n + x.balance, 0), 1300);
});
