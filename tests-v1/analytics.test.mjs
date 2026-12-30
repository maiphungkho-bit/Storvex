import { test } from "node:test";
import assert from "node:assert/strict";
import "../public/core.js";
import "../public/warehouse-core.js";
import "../public/commercial-core.js";
import "../public/analytics-core.js";
const C = globalThis.StorvexCore, W = globalThis.StorvexWarehouse, A = globalThis.StorvexAnalytics, M = globalThis.StorvexCommercial;
test("empty analytics and migration idempotence", () => {
  const d = M.migrate(W.migrate(C.blank()));
  const a = A.migrate(d);
  assert.deepEqual(A.migrate(a), a);
  assert.deepEqual(a.ledger, d.ledger);
  const r = A.analyze(a, { from: "2026-12-01", to: "2026-12-29" });
  assert.equal(r.revenue, 0);
  assert.equal(r.profit, 0);
  assert.equal(r.margin, null);
  assert.equal(r.receivable, 0);
});
