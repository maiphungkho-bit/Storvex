import test from "node:test";
import assert from "node:assert/strict";
import "../public/core.js";
import "../public/warehouse-core.js";
const C = globalThis.StorvexCore, W = globalThis.StorvexWarehouse;
const act = (d, cmd, a) => C.action(d, cmd, a, { requestId: crypto.randomUUID() });
const add = (d, cmd, a) => act(d, cmd, a).data;
function init() {
  let d = C.blank();
  d = add(d, "master.save", { kind: "products", value: { id: "product-001", sku: "A", name: "A", price: 99, unitId: "unit-each" } });
  let r = act(d, "document.save", { value: { kind: "IN", lines: [{ productId: "product-001", unitId: "unit-each", quantity: 120, unitPrice: 100 }] } });
  d = add(r.data, "document.post", { id: r.result.id });
  const old = JSON.stringify(d.ledger);
  d = W.migrate(d);
  assert.equal(C.stock(d, "product-001"), 120);
  assert.equal(C.valuation(d, "product-001").value, 12e3);
  assert.equal(JSON.stringify(W.migrate(d)), JSON.stringify(d));
  assert.equal(d.ledger[0].id, JSON.parse(old)[0].id);
  r = act(d, "warehouse.save", { code: "WH-B", name: "Kho B" });
  return { d: r.data, b: r.result.id, l: W.defaultLoc(r.data, r.result.id) };
}
function transfer(d, b, l, quantity = 40) {
  let r = act(d, "warehouse.transfer.save", { source: W.DEFAULT, destination: b, items: [{ productId: "product-001", quantity, from: W.LOC, to: l }] });
  let t = r.result.id;
  d = add(r.data, "warehouse.transfer.confirm", { id: t });
  return { d, t };
}
test("migration, partial transfer, exact value and no duplicate dispatch or over-receipt", () => {
  let { d, b, l } = init();
  let { d: next, t } = transfer(d, b, l);
  d = add(next, "warehouse.transfer.dispatch", { id: t });
  assert.equal(C.stock(W.scope(d, W.DEFAULT), "product-001"), 80);
  assert.equal(C.stock(W.scope(d, b), "product-001"), 0);
  assert.deepEqual(W.inTransit(d), { qty: 40, value: 4e3 });
  assert.throws(() => add(d, "warehouse.transfer.dispatch", { id: t }));
  let x = d.transfers[0].items[0];
  d = add(d, "warehouse.transfer.receive", { id: t, items: [{ id: x.id, quantity: 25 }] });
  assert.equal(C.stock(W.scope(d, b), "product-001"), 25);
  assert.deepEqual(W.inTransit(d), { qty: 15, value: 1500 });
  assert.throws(() => add(d, "warehouse.transfer.receive", { id: t, items: [{ id: x.id, quantity: 16 }] }));
  d = add(d, "warehouse.transfer.receive", { id: t, items: [{ id: x.id, quantity: 15 }] });
  assert.equal(C.stock(d, "product-001"), 120);
  assert.equal(C.valuation(d, "product-001").value, 12e3);
  assert.equal(d.transfers[0].status, "COMPLETED");
  assert.deepEqual(W.inTransit(d), { qty: 0, value: 0 });
});
test("warehouse and location isolation, overdraw and cancellation", () => {
  let { d, b, l } = init();
  let r = act(d, "document.save", { value: { warehouseId: b, kind: "OUT", lines: [{ productId: "product-001", unitId: "unit-each", quantity: 1, locationId: l }] } });
  assert.throws(() => add(r.data, "document.post", { id: r.result.id }), /Không đủ tồn/);
  assert.equal(C.stock(r.data, "product-001"), 120);
  assert.throws(() => add(d, "warehouse.save", { id: W.DEFAULT, code: "WH-001", name: "Kho", active: false }));
  assert.throws(() => add(d, "warehouse.location", { warehouseId: b, code: "X", name: "X", parentId: W.LOC }));
  r = act(d, "document.save", { value: { warehouseId: b, kind: "IN", lines: [{ productId: "product-001", unitId: "unit-each", quantity: 5, unitPrice: 101, locationId: l }] } });
  d = add(r.data, "document.post", { id: r.result.id });
  assert.equal(C.stock(W.scope(d, b), "product-001"), 5);
  d = add(d, "document.cancel", { id: r.result.id, reason: "Test" });
  assert.equal(C.stock(W.scope(d, b), "product-001"), 0);
  assert.equal(C.stock(W.scope(d, W.DEFAULT), "product-001"), 120);
});
test("return remaining transfer and explicit loss accounting", () => {
  let { d, b, l } = init();
  let r = transfer(d, b, l, 37);
  d = add(r.d, "warehouse.transfer.dispatch", { id: r.t });
  const x = d.transfers[0].items[0];
  d = add(d, "warehouse.transfer.receive", { id: r.t, items: [{ id: x.id, quantity: 11 }] });
  d = add(d, "warehouse.transfer.return", { id: r.t, reason: "Hoàn chuyển" });
  assert.equal(C.stock(d, "product-001"), 120);
  assert.equal(C.valuation(d, "product-001").value, 12e3);
  assert.equal(W.inTransit(d).qty, 0);
  r = transfer(d, b, l, 10);
  d = add(r.d, "warehouse.transfer.dispatch", { id: r.t });
  d = add(d, "warehouse.transfer.loss", { id: r.t, reason: "Biên bản thất thoát" });
  assert.equal(C.stock(d, "product-001"), 110);
  assert.equal(W.inTransit(d).qty, 0);
});
test("logical inventory index 20 warehouses, 5000 products, 20000 location balances", () => {
  let d = W.migrate(C.blank());
  d.products = Array.from({ length: 5e3 }, (_, i) => ({ id: "p" + i, sku: "S" + i }));
  d.warehouses = Array.from({ length: 20 }, (_, i) => ({ id: "w" + i, active: true }));
  d.locations = Array.from({ length: 1e3 }, (_, i) => ({ id: "l" + i, warehouseId: "w" + i % 20, active: true }));
  d.ledger = Array.from({ length: 2e4 }, (_, i) => ({ id: "m" + i, warehouseId: "w" + (i % 5e3 + Math.floor(i / 5e3)) % 20, locationId: "l" + (i % 5e3 + Math.floor(i / 5e3)) % 1e3, productId: "p" + i % 5e3, quantity: 1, totalCost: 10 }));
  const start = performance.now(), m = W.balances(d);
  assert.equal(m.size, 2e4);
  assert.equal([...m.values()].reduce((s, x) => s + x.qty, 0), 2e4);
  console.log("20k movements index ms", performance.now() - start, "unique balances", m.size);
});
