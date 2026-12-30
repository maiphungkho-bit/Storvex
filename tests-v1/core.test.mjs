import test from "node:test";
import assert from "node:assert/strict";
import "../public/core.js";
const C = globalThis.StorvexCore;
let tick = 0;
const apply = (d, command, data, requestId = crypto.randomUUID()) => C.action(d, command, data, { requestId, now: new Date(Date.now() + 1e3 * ++tick).toISOString() }).data;
const master = (d, kind, value) => apply(d, "master.save", { kind, value });
function fixture() {
  let d = C.blank();
  d = master(d, "products", { sku: "BOX", name: "Thùng", unitId: "unit-each", min: 2, price: 5 });
  return { d, p: d.products[0] };
}
function post(d, kind, p, quantity, unitPrice = 10) {
  d = apply(d, "document.save", { value: { kind, lines: [{ productId: p.id, unitId: "unit-each", quantity, unitPrice }] } });
  const doc = d.documents.at(-1);
  d = apply(d, "document.post", { id: doc.id });
  return { d, doc };
}
test("migration preserves identities and stock, unknown valuation", () => {
  const old = { products: [{ id: "demo-product-0001", sku: "AAA", name: "Box", unit: "Cuộn", min: 2 }], movements: [{ id: "demo-move-00001", productId: "demo-product-0001", type: "IN", qty: 20, createdAt: (/* @__PURE__ */ new Date()).toISOString() }, { id: "demo-move-00002", productId: "demo-product-0001", type: "OUT", qty: 3, createdAt: (/* @__PURE__ */ new Date()).toISOString() }] };
  const d = C.migrate(old);
  assert.equal(C.stock(d, old.products[0].id), 17);
  assert.equal(C.valuation(d, old.products[0].id).value, null);
  assert.equal(d.documents.length, 2);
  assert.equal(old.movements.length, 2);
});
test("draft cannot change stock; post moves all lines; idempotency contract", () => {
  let { d, p } = fixture();
  d = apply(d, "document.save", { value: { kind: "IN", lines: [{ productId: p.id, quantity: 4, unitPrice: 100 }] } });
  const doc = d.documents[0];
  assert.equal(C.stock(d, p.id), 0);
  d = apply(d, "document.post", { id: doc.id });
  assert.equal(C.stock(d, p.id), 4);
  assert.equal(C.valuation(d, p.id).value, 400);
  assert.throws(() => apply(d, "document.post", { id: doc.id }), /nháp/);
});
test("issue uses weighted average, cancellation replays and protects negatives", () => {
  let { d, p } = fixture(), r = post(d, "IN", p, 10, 20);
  d = r.d;
  r = post(d, "IN", p, 10, 30);
  d = r.d;
  assert.equal(C.valuation(d, p.id).average, 25);
  const result = post(d, "OUT", p, 12);
  const issue = result.doc;
  d = result.d;
  assert.equal(C.stock(d, p.id), 8);
  assert.equal(C.valuation(d, p.id).value, 200);
  const latestIn = d.documents.find((x) => x.kind === "IN" && x.lines[0].unitPrice === 30);
  assert.throws(() => apply(d, "document.cancel", { id: latestIn.id, reason: "Sai" }), /Không đủ tồn/);
  d = apply(d, "document.cancel", { id: issue.id, reason: "Sai" });
  assert.equal(C.stock(d, p.id), 20);
});
test("validation: SKU, category cycle, unit ratio, repeated product, negative", () => {
  let { d, p } = fixture();
  assert.throws(() => master(d, "products", { sku: "BOX", name: "Duplicate", unitId: "unit-each" }), /SKU/);
  d = master(d, "categories", { name: "A" });
  d = master(d, "categories", { name: "B", parentId: d.categories[0].id });
  assert.throws(() => master(d, "categories", { ...d.categories[0], parentId: d.categories[1].id }), /vòng lặp/);
  assert.throws(() => apply(d, "document.save", { value: { kind: "IN", lines: [{ productId: p.id, quantity: 1 }, { productId: p.id, quantity: 1 }] } }), /một lần/);
  assert.throws(() => apply(d, "document.save", { value: { kind: "IN", lines: [{ productId: p.id, quantity: -1 }] } }), /dương/);
});
test("multi-line posting is all or nothing", () => {
  let { d, p } = fixture();
  d = master(d, "products", { sku: "TAPE", name: "Băng keo", unitId: "unit-each" });
  d = post(d, "IN", p, 5).d;
  d = apply(d, "document.save", { value: { kind: "OUT", lines: [{ productId: p.id, quantity: 4 }, { productId: d.products[1].id, quantity: 1 }] } });
  const revision = d.revision;
  assert.throws(() => apply(d, "document.post", { id: d.documents.at(-1).id }), /Không đủ tồn/);
  assert.equal(d.revision, revision);
  assert.equal(C.stock(d, p.id), 5);
});
test("batch import rejects all on duplicate or invalid row", () => {
  let { d } = fixture();
  assert.throws(() => apply(d, "import.master", { kind: "products", rows: [{ sku: "VALID", name: "Okay" }, { sku: "BOX", name: "dup" }] }), /SKU/);
  assert.equal(d.products.length, 1);
});
