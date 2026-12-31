(function(g) {
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const id = () => typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : typeof Utilities !== "undefined" && Utilities.getUuid ? Utilities.getUuid() : "id-" + Date.now() + "-" + Math.random().toString(36).slice(2);
  const str = (v, n = 160) => String(v ?? "").trim().slice(0, n);
  const amount = (v) => {
    const n = Number(v);
    if (!Number.isSafeInteger(n) || n < 0 || n > 1e12) throw Error("Giá trị tiền phải là số nguyên không âm.");
    return n;
  };
  const qty = (v) => {
    const n = Number(v);
    if (!Number.isSafeInteger(n) || n <= 0 || n > 1e9) throw Error("Số lượng phải là số nguyên dương.");
    return n;
  };
  const blank = () => ({ schema: 1, revision: 0, products: [], categories: [], units: [{ id: "unit-each", name: "Cái", ratio: 1, active: true }], suppliers: [], customers: [], documents: [], ledger: [], audit: [], settings: { currency: "VND", lowDays: 90 } });
  function migrate(old) {
    const d = blank();
    for (const p of old.products || []) d.products.push({ ...p, sku: str(p.sku, 40).toUpperCase(), name: str(p.name), unitId: "unit-each", categoryId: "", supplierId: "", barcode: "", location: "", price: 0, salePrice: 0, max: 0, active: true, legacyUnit: str(p.unit, 30), createdAt: p.createdAt || (/* @__PURE__ */ new Date()).toISOString() });
    let i = 0;
    for (const m of old.movements || []) {
      if (!d.products.some((p) => p.id === m.productId)) throw Error("Giao dịch cũ có sản phẩm không hợp lệ.");
      const docId = "legacy-doc-" + String(++i).padStart(7, "0");
      const document = { id: docId, code: "LEGACY-" + String(i).padStart(6, "0"), kind: m.type === "IN" ? "IN" : "OUT", status: "POSTED", date: m.createdAt, postedAt: m.createdAt, partnerId: "", type: "LEGACY", note: str(m.note, 500), lines: [{ productId: m.productId, quantity: m.qty, unitId: "unit-each", ratio: 1, unitPrice: null }], legacyId: m.id, actor: "migration" };
      d.documents.push(document);
      d.ledger.push({ id: "legacy-ledger-" + i, docId, productId: m.productId, quantity: m.type === "IN" ? Number(m.qty) : -Number(m.qty), unitCost: null, totalCost: null, createdAt: m.createdAt, unknownCost: true });
    }
    d.audit.push({ id: "migration-" + Date.now(), at: (/* @__PURE__ */ new Date()).toISOString(), actor: "migration", action: "MIGRATE_V010", target: "database", summary: `${d.products.length} products; ${d.ledger.length} movements` });
    validateState(d);
    return d;
  }
  const match = (list, id2) => list.find((x) => x.id === id2);
  const stock = (d, pid) => d.ledger.reduce((s, l) => s + (l.productId === pid ? l.quantity : 0), 0);
  function valuation(d, pid) {
    let count = 0, value = 0, unknown = false;
    for (const l of d.ledger) {
      if (l.productId !== pid) continue;
      if (l.unknownCost || l.totalCost === null) {
        unknown = true;
        count += l.quantity;
        continue;
      }
      count += l.quantity;
      value += l.totalCost;
    }
    return { quantity: count, value: unknown ? null : Math.round(value), average: unknown || count <= 0 ? null : Math.round(value / count), unknown };
  }
  function validateState(d) {
    for (const p of d.products) if (stock(d, p.id) < 0) throw Error("Tồn kho lịch sử âm: " + p.sku);
    if (new Set(d.products.map((p) => p.sku)).size !== d.products.length) throw Error("SKU bị trùng trong dữ liệu.");
  }
  function normMaster(d, kind, v, previous) {
    const common = { id: previous?.id || str(v.id, 80) || id(), active: v.active !== false };
    if (!/^[\w-]{8,80}$/.test(common.id)) throw Error("ID không hợp lệ.");
    if (kind === "products") {
      const sku = str(v.sku, 40).toUpperCase(), name = str(v.name), min = amount(v.min || 0), max = amount(v.max || 0);
      if (!sku || !name) throw Error("SKU và tên sản phẩm là bắt buộc.");
      if (max && max < min) throw Error("Tồn tối đa phải lớn hơn mức tối thiểu.");
      if (d.products.some((p) => p.id !== common.id && p.sku === sku)) throw Error("SKU đã tồn tại.");
      if (previous?.sku !== sku && d.ledger.some((l) => l.productId === common.id)) throw Error("Không được đổi SKU đã có giao dịch.");
      const categoryId = str(v.categoryId, 80), unitId = str(v.unitId, 80) || "unit-each", supplierId = str(v.supplierId, 80);
      if (categoryId && !match(d.categories, categoryId)) throw Error("Danh mục không tồn tại.");
      if (!match(d.units, unitId)) throw Error("Đơn vị không tồn tại.");
      if (supplierId && !match(d.suppliers, supplierId)) throw Error("Nhà cung cấp không tồn tại.");
      return { ...common, sku, name, categoryId, unitId, supplierId, barcode: str(v.barcode, 80), location: str(v.location, 80), description: str(v.description, 500), price: amount(v.price || 0), salePrice: amount(v.salePrice || 0), min, max, createdAt: previous?.createdAt || (/* @__PURE__ */ new Date()).toISOString(), updatedAt: (/* @__PURE__ */ new Date()).toISOString(), legacyUnit: previous?.legacyUnit || "" };
    }
    if (kind === "units") {
      const name = str(v.name, 50), ratio = qty(v.ratio || 1);
      if (!name) throw Error("Tên đơn vị là bắt buộc.");
      if (previous?.ratio !== ratio && d.documents.some((doc) => doc.lines.some((l) => l.unitId === common.id))) throw Error("Đơn vị đã có giao dịch, không thể đổi tỷ lệ.");
      return { ...common, name, ratio };
    }
    if (kind === "categories") {
      const name = str(v.name, 80), parentId = str(v.parentId, 80);
      if (!name) throw Error("Tên danh mục là bắt buộc.");
      if (parentId && !match(d.categories, parentId)) throw Error("Danh mục cha không tồn tại.");
      let cursor = parentId;
      while (cursor) {
        if (cursor === common.id) throw Error("Danh mục không được tạo vòng lặp.");
        cursor = match(d.categories, cursor)?.parentId || "";
      }
      return { ...common, name, parentId };
    }
    if (["customers", "suppliers"].includes(kind)) {
      const name = str(v.name), code = str(v.code, 40).toUpperCase();
      if (!name || !code) throw Error("Mã và tên đối tác là bắt buộc.");
      if (d[kind].some((x) => x.id !== common.id && x.code === code)) throw Error("Mã đối tác đã tồn tại.");
      return { ...common, name, code, phone: str(v.phone, 30), email: str(v.email, 120), address: str(v.address, 250), taxCode: str(v.taxCode, 50), note: str(v.note, 500) };
    }
    throw Error("Danh mục không hợp lệ.");
  }
  function normLines(d, lines) {
    if (!Array.isArray(lines) || !lines.length || lines.length > 50) throw Error("Phiếu phải có 1–50 mặt hàng.");
    const seen = /* @__PURE__ */ new Set();
    return lines.map((l) => {
      const p = match(d.products, str(l.productId, 80)), u = match(d.units, str(l.unitId, 80) || p?.unitId || "unit-each");
      if (!p || !p.active || !u || !u.active) throw Error("Sản phẩm hoặc đơn vị không còn sử dụng.");
      if (seen.has(p.id)) throw Error("Một mặt hàng chỉ được xuất hiện một lần trong phiếu.");
      seen.add(p.id);
      return { productId: p.id, quantity: qty(l.quantity), unitId: u.id, ratio: qty(u.ratio), unitPrice: amount(l.unitPrice ?? 0) };
    });
  }
  function replay(d) {
    const all = d.documents.filter((x) => x.status === "POSTED" || x.status === "CANCELLED").slice().sort((a, b) => String(a.postedAt).localeCompare(String(b.postedAt)) || a.id.localeCompare(b.id));
    let led = d.ledger.filter((x) => x.unknownCost);
    const allProducts = d.products.map((p) => p.id);
    let state = new Map(allProducts.map((pid) => [pid, { qty: 0, value: 0, unknown: false }]));
    for (const l of led) {
      const s = state.get(l.productId);
      if (!s) throw Error("Sản phẩm legacy thiếu.");
      s.qty += l.quantity;
      s.unknown = true;
      if (s.qty < 0) throw Error("Hủy phiếu gây âm tồn lịch sử.");
    }
    for (const doc of all) {
      if (doc.legacyId) continue;
      for (let n = 0; n < doc.lines.length; n++) {
        const l = doc.lines[n], s = state.get(l.productId), quantity = l.quantity * l.ratio;
        if (!Number.isSafeInteger(quantity) || quantity > 1e9) throw Error("Số lượng quy đổi quá lớn.");
        if (doc.kind === "IN") {
          const cost = quantity * l.unitPrice;
          s.qty += quantity;
          if (!s.unknown) s.value += cost;
          led.push({ id: `${doc.id}-${n}`, docId: doc.id, productId: l.productId, quantity, totalCost: s.unknown ? null : cost, unitCost: l.unitPrice, createdAt: doc.postedAt, unknownCost: s.unknown });
        } else {
          if (s.qty < quantity) throw Error("Không đủ tồn kho để xuất " + match(d.products, l.productId).sku);
          const unitCost = s.unknown ? null : Math.round(s.value / s.qty);
          const cost = s.unknown ? null : s.qty === quantity ? s.value : Math.round(s.value * quantity / s.qty);
          s.qty -= quantity;
          if (!s.unknown) s.value -= cost;
          led.push({ id: `${doc.id}-${n}`, docId: doc.id, productId: l.productId, quantity: -quantity, totalCost: cost === null ? null : -cost, unitCost, createdAt: doc.postedAt, unknownCost: s.unknown });
        }
      }
    }
    d.ledger = led;
    validateState(d);
  }
  function nextCode(d, kind, now) {
    const prefix = (kind === "IN" ? "PN" : "PX") + "-" + now.slice(0, 7).replace("-", "") + "-";
    const max = d.documents.filter((x) => x.code?.startsWith(prefix)).reduce((m, x) => Math.max(m, Number(x.code.slice(prefix.length)) || 0), 0);
    return prefix + String(max + 1).padStart(5, "0");
  }
  function action(source, cmd, input = {}, ctx = {}) {
    const d = clone(source), actor = str(ctx.actor || "admin", 60), now = ctx.now || (/* @__PURE__ */ new Date()).toISOString();
    let output = null;
    const audit = (verb, target, summary) => d.audit.push({ id: ctx.requestId || id(), at: now, actor, action: verb, target, summary, fingerprint: ctx.fingerprint || "" });
    if (cmd === "master.save") {
      const kind = input.kind;
      if (!["products", "categories", "units", "customers", "suppliers"].includes(kind)) throw Error("Danh mục không hợp lệ.");
      const prev = match(d[kind], str(input.value?.id, 80));
      const value = normMaster(d, kind, input.value || {}, prev);
      if (prev) Object.assign(prev, value);
      else d[kind].push(value);
      audit("MASTER_SAVE", value.id, kind);
      output = value;
    } else if (cmd === "document.save") {
      const raw = input.value || {}, kind = raw.kind, status = "DRAFT", old = match(d.documents, str(raw.id, 80));
      if (!["IN", "OUT"].includes(kind)) throw Error("Loại phiếu không hợp lệ.");
      if (old && old.status !== "DRAFT") throw Error("Chỉ được sửa phiếu nháp.");
      const partnerId = str(raw.partnerId, 80);
      if (partnerId && !match(d[kind === "IN" ? "suppliers" : "customers"], partnerId)) throw Error("Đối tác không tồn tại.");
      const doc = { id: old?.id || str(raw.id, 80) || id(), code: old?.code || nextCode(d, kind, now), kind, status, date: now, partnerId, type: str(raw.type, 40) || "OTHER", note: str(raw.note, 500), lines: normLines(d, raw.lines), actor, createdAt: old?.createdAt || now };
      if (old) {
        if (old.kind !== kind) throw Error("Không thể đổi loại phiếu.");
        Object.assign(old, doc);
      } else d.documents.push(doc);
      audit("DOCUMENT_DRAFT", doc.id, doc.code);
      output = doc;
    } else if (cmd === "document.delete") {
      const doc = match(d.documents, input.id);
      if (!doc || doc.status !== "DRAFT") throw Error("Chỉ được xóa phiếu nháp.");
      d.documents = d.documents.filter((x) => x.id !== doc.id);
      audit("DOCUMENT_DELETE", doc.id, doc.code);
    } else if (cmd === "document.post") {
      const doc = match(d.documents, input.id);
      if (!doc || doc.status !== "DRAFT") throw Error("Không tìm thấy phiếu nháp.");
      doc.status = "POSTED";
      doc.postedAt = now;
      doc.actor = actor;
      replay(d);
      audit("DOCUMENT_POST", doc.id, doc.code);
      output = doc;
    } else if (cmd === "document.cancel") {
      const doc = match(d.documents, input.id);
      if (!doc || doc.status !== "POSTED" || doc.legacyId) throw Error("Không thể hủy phiếu này.");
      const reason = str(input.reason, 500);
      if (!reason) throw Error("Cần nhập lý do hủy.");
      const oldCost = new Map(d.ledger.filter((l) => l.docId === doc.id).map((l) => [l.productId, l.unitCost]));
      const reverseKind = doc.kind === "IN" ? "OUT" : "IN";
      const reverse = { id: "reverse-" + doc.id, code: nextCode(d, reverseKind, now), kind: reverseKind, status: "POSTED", date: now, postedAt: now, partnerId: "", type: "REVERSAL", note: "Đảo phiếu " + doc.code + ": " + reason, lines: doc.lines.map((l) => ({ ...l, unitPrice: doc.kind === "OUT" ? oldCost.get(l.productId) ?? 0 : l.unitPrice })), actor, reverseOf: doc.id, createdAt: now };
      doc.status = "CANCELLED";
      doc.cancelledAt = now;
      doc.cancelReason = reason;
      d.documents.push(reverse);
      replay(d);
      audit("DOCUMENT_CANCEL", doc.id, reason);
      output = doc;
    } else if (cmd === "import.master") {
      const kind = input.kind;
      if (!["products", "categories", "suppliers", "customers", "units"].includes(kind)) throw Error("Loại nhập không hợp lệ.");
      if (!Array.isArray(input.rows) || input.rows.length > 200 || !input.rows.length) throw Error("Chọn tối đa 200 dòng mỗi lần.");
      const added = [];
      for (const r of input.rows) {
        const v = normMaster(d, kind, kind === "products" ? { ...r, unitId: r.unitId || "unit-each" } : r, null);
        d[kind].push(v);
        added.push(v);
      }
      audit("IMPORT_MASTER", kind, String(added.length));
      output = added;
    } else throw Error("Lệnh không hợp lệ.");
    d.revision = (d.revision || 0) + 1;
    return { data: d, result: output };
  }
  g.StorvexCore = { blank, migrate, stock, valuation, action, validateState, qty, amount, str };
})(globalThis);

(function(g) {
  const C = g.StorvexCore, oldAction = C.action, oldValidate = C.validateState, DEFAULT = "warehouse-default", LOC = "location-default", copy = (x) => JSON.parse(JSON.stringify(x)), id = () => typeof Utilities !== "undefined" ? Utilities.getUuid() : crypto.randomUUID(), str = C.str;
  const whid = (x) => x.warehouseId || DEFAULT, locid = (x) => x.locationId || LOC;
  function migrate(d) {
    if (d.warehouseSchema === 13) return copy(d);
    const n = copy(d);
    n.warehouseSchema = 13;
    n.warehouses = [{ id: DEFAULT, code: "WH-001", name: "Kho mặc định", active: true, isDefault: true }];
    n.locations = [{ id: LOC, warehouseId: DEFAULT, parentId: "", code: "DEFAULT", name: "Vị trí mặc định", type: "DEFAULT", active: true }];
    n.transfers = [];
    n.warehouseLimits = [];
    n.documents = n.documents.map((x) => ({ ...x, warehouseId: DEFAULT, lines: x.lines.map((l) => ({ ...l, locationId: LOC })) }));
    n.ledger = n.ledger.map((x) => ({ ...x, warehouseId: DEFAULT, locationId: LOC }));
    return n;
  }
  function scope(d, w, l) {
    return { ...d, ledger: d.ledger.filter((x) => (!w || whid(x) === w) && (!l || locid(x) === l)), documents: d.documents.filter((x) => (!w || whid(x) === w) && (!l || x.lines.some((y) => locid(y) === l))) };
  }
  function balances(d) {
    const m = /* @__PURE__ */ new Map();
    for (const l of d.ledger) {
      const k = [whid(l), locid(l), l.productId].join("|");
      let b = m.get(k);
      if (!b) m.set(k, b = { warehouseId: whid(l), locationId: locid(l), productId: l.productId, qty: 0, value: 0, unknown: false });
      b.qty += l.quantity;
      if (l.unknownCost || l.totalCost == null) b.unknown = true;
      else b.value += l.totalCost;
    }
    return m;
  }
  function balance(d, w, l, p) {
    return balances(d).get([w, l, p].join("|")) || { qty: 0, value: 0, unknown: false };
  }
  function warehouse(d, w, active = true) {
    const x = d.warehouses.find((x2) => x2.id === w);
    if (!x || active && !x.active) throw Error("Kho không hợp lệ hoặc ngừng sử dụng");
    return x;
  }
  function location(d, w, l, active = true) {
    const x = d.locations.find((x2) => x2.id === l && x2.warehouseId === w);
    if (!x || active && !x.active) throw Error("Vị trí không thuộc kho hoặc ngừng sử dụng");
    return x;
  }
  function defaultLoc(d, w) {
    return d.locations.find((x) => x.warehouseId === w && x.type === "DEFAULT" && x.active)?.id;
  }
  function pending(t) {
    return t.items.reduce((s, x) => s + x.dispatched - x.received - (x.returned || 0) - (x.lost || 0), 0);
  }
  function validate(d) {
    if (d.warehouseSchema !== 13) return oldValidate(d);
    if (new Set(d.products.map((p) => p.sku)).size !== d.products.length) throw Error("SKU trùng");
    for (const b of balances(d).values()) {
      warehouse(d, b.warehouseId, false);
      location(d, b.warehouseId, b.locationId, false);
      if (b.qty < 0 || !Number.isSafeInteger(b.qty) || !b.unknown && (b.value < 0 || !Number.isSafeInteger(b.value))) throw Error("Tồn/giá trị vị trí không hợp lệ");
    }
    for (const t of d.transfers) {
      for (const x of t.items) if (x.received + (x.returned || 0) + (x.lost || 0) > x.dispatched || x.dispatched > x.quantity || x.received < 0 || x.dispatched < 0) throw Error("Chênh lệch chuyển kho không hợp lệ");
    }
  }
  function addMovement(d, { w, l, p, q, cost, unknown, docId, at, transferId }) {
    warehouse(d, w);
    location(d, w, l);
    const b = balance(d, w, l, p);
    if (q < 0 && b.qty < -q) throw Error("Không đủ tồn tại vị trí của kho");
    if (!Number.isSafeInteger(q) || q === 0) throw Error("Số lượng không hợp lệ");
    let v = cost, u = !!unknown;
    if (q < 0) {
      u = b.unknown;
      v = u ? null : -(-q === b.qty ? b.value : Math.round(b.value * -q / b.qty));
    } else {
      u = u || v == null || b.unknown;
      if (u) v = null;
      else if (!Number.isSafeInteger(v) || v < 0) throw Error("Giá trị không hợp lệ");
    }
    const r = { id: id(), docId, warehouseId: w, locationId: l, productId: p, quantity: q, totalCost: v, unitCost: v == null ? null : Math.round(Math.abs(v / q)), unknownCost: u, createdAt: at, ...transferId ? { transferId } : {} };
    d.ledger.push(r);
    return r;
  }
  function code(v, name) {
    v = str(v, 50).toUpperCase();
    if (!/^[A-Z0-9_-]+$/.test(v)) throw Error("Mã " + name + " không hợp lệ");
    return v;
  }
  function action(source, cmd, input = {}, ctx = {}) {
    if (source.warehouseSchema !== 13) {
      if (cmd.startsWith("warehouse.")) throw Error("Cần migration V1.3");
      return oldAction(source, cmd, input, ctx);
    }
    if (!cmd.startsWith("warehouse.") && !["document.save", "document.post", "document.cancel", "document.delete"].includes(cmd)) return oldAction(source, cmd, input, ctx);
    const d = copy(source), a = input.value || input, at = ctx.now || (/* @__PURE__ */ new Date()).toISOString(), actor = ctx.actor || "admin";
    let result;
    const rid = ctx.requestId || id();
    const audit = (verb, target, summary) => d.audit.push({ id: rid, at, actor, action: verb, target, summary, fingerprint: ctx.fingerprint || "" });
    function saveDoc(kind, w, lines, type, note, transferId) {
      const doc = { id: id(), code: (kind === "IN" ? "PN" : "PX") + "-" + at.slice(0, 7).replace("-", "") + "-" + String(d.documents.length + 1).padStart(7, "0"), kind, warehouseId: w, status: "POSTED", date: at, postedAt: at, createdAt: at, partnerId: "", type, note, lines, actor, ...transferId ? { transferId } : {} };
      d.documents.push(doc);
      return doc;
    }
    if (cmd === "warehouse.save") {
      const old = d.warehouses.find((x) => x.id === a.id);
      if (a.id && !old) throw Error("Kho không tồn tại");
      const k = code(a.code, "kho"), name = str(a.name);
      if (!name || d.warehouses.some((x) => x.code === k && x.id !== a.id)) throw Error("Tên/mã kho không hợp lệ hoặc trùng");
      if (old && a.active === false && (old.isDefault || Array.from(balances(d).values()).some((b) => b.warehouseId === old.id && b.qty !== 0) || d.transfers.some((t) => [t.source, t.destination].includes(old.id) && !["COMPLETED", "CANCELLED"].includes(t.status)) || d.documents.some((x) => whid(x) === old.id && x.status === "DRAFT"))) throw Error("Kho mặc định hoặc còn hàng / giao dịch mở");
      result = { id: old?.id || id(), code: k, name, address: str(a.address, 250), manager: str(a.manager), phone: str(a.phone, 50), active: a.active !== false, isDefault: !!old?.isDefault };
      if (old) Object.assign(old, result);
      else {
        d.warehouses.push(result);
        d.locations.push({ id: id(), warehouseId: result.id, parentId: "", code: "DEFAULT", name: "Vị trí mặc định", type: "DEFAULT", active: true });
      }
      audit("WAREHOUSE_SAVE", result.id, k);
    } else if (cmd === "warehouse.location") {
      warehouse(d, a.warehouseId);
      const old = d.locations.find((x) => x.id === a.id);
      if (a.id && !old || old && old.warehouseId !== a.warehouseId) throw Error("Vị trí không hợp lệ");
      const k = code(a.code, "vị trí"), name = str(a.name), parentId = str(a.parentId, 80);
      if (!name || d.locations.some((x) => x.warehouseId === a.warehouseId && x.code === k && x.id !== a.id)) throw Error("Mã vị trí trùng hoặc thiếu tên");
      if (parentId) {
        let x = location(d, a.warehouseId, parentId);
        while (x) {
          if (x.id === a.id) throw Error("Vòng lặp vị trí");
          x = x.parentId ? location(d, a.warehouseId, x.parentId, false) : null;
        }
      }
      if (old && a.active === false && (old.type === "DEFAULT" || d.locations.some((x) => x.active && x.parentId === old.id) || Array.from(balances(d).values()).some((b) => b.locationId === old.id && b.qty !== 0) || d.transfers.some((t) => !["CANCELLED", "COMPLETED"].includes(t.status) && t.items.some((x) => x.from === old.id || x.to === old.id)) || d.documents.some((x) => x.status === "DRAFT" && x.lines.some((l) => locid(l) === old.id)))) throw Error("Vị trí còn sử dụng");
      result = { id: old?.id || id(), warehouseId: a.warehouseId, code: k, name, parentId, type: old?.type === "DEFAULT" ? "DEFAULT" : ["AREA", "AISLE", "RACK", "LEVEL", "BIN"].includes(a.type) ? a.type : "BIN", active: a.active !== false };
      if (old) Object.assign(old, result);
      else d.locations.push(result);
      audit("LOCATION_SAVE", result.id, k);
    } else if (cmd === "warehouse.limit") {
      warehouse(d, a.warehouseId);
      if (!d.products.some((p) => p.id === a.productId)) throw Error("Không có sản phẩm");
      const min = C.amount(a.min), max = C.amount(a.max);
      if (max && max < min) throw Error("Định mức không hợp lệ");
      d.warehouseLimits = d.warehouseLimits.filter((x) => x.warehouseId !== a.warehouseId || x.productId !== a.productId);
      result = { warehouseId: a.warehouseId, productId: a.productId, min, max };
      d.warehouseLimits.push(result);
      audit("WAREHOUSE_LIMIT", a.productId, a.warehouseId);
    } else if (cmd === "document.save") {
      const old = d.documents.find((x) => x.id === a.id), w = a.warehouseId || old?.warehouseId || DEFAULT;
      warehouse(d, w);
      if (old && whid(old) !== w) throw Error("Không đổi kho của phiếu đã lưu");
      const ret = oldAction(d, cmd, input, ctx);
      const doc = ret.result;
      doc.warehouseId = w;
      doc.lines.forEach((l, i) => {
        if (a.lines[i].totalCost !== void 0) l.totalCost = C.amount(a.lines[i].totalCost);
        l.locationId = a.lines[i].locationId || defaultLoc(d, w);
        location(d, w, l.locationId);
      });
      return ret;
    } else if (cmd === "document.delete") {
      return oldAction(d, cmd, input, ctx);
    } else if (cmd === "document.post") {
      const doc = d.documents.find((x) => x.id === a.id);
      if (!doc || doc.status !== "DRAFT") throw Error("Không tìm thấy phiếu nháp");
      const w = whid(doc);
      for (const l of doc.lines) {
        if (!d.products.some((p) => p.id === l.productId && p.active)) throw Error("Sản phẩm ngừng sử dụng");
        const q = l.quantity * l.ratio;
        if (!Number.isSafeInteger(q) || q > 1e9) throw Error("Số lượng quy đổi quá lớn");
        addMovement(d, { w, l: locid(l), p: l.productId, q: doc.kind === "IN" ? q : -q, cost: doc.kind === "IN" ? l.totalCost ?? q * l.unitPrice : null, docId: doc.id, at });
      }
      doc.status = "POSTED";
      doc.postedAt = at;
      doc.actor = actor;
      result = doc;
      audit("DOCUMENT_POST", doc.id, doc.code);
    } else if (cmd === "document.cancel") {
      const doc = d.documents.find((x) => x.id === a.id);
      if (!doc || doc.status !== "POSTED" || doc.legacyId || doc.transferId || doc.type === "STOCKTAKE" || !str(a.reason)) throw Error("Không thể hủy trực tiếp phiếu này");
      const orig = d.ledger.filter((l) => l.docId === doc.id), reverse = saveDoc(doc.kind === "IN" ? "OUT" : "IN", whid(doc), doc.lines.map((l) => ({ ...l })), "REVERSAL", str(a.reason));
      reverse.reverseOf = doc.id;
      for (const x of orig) addMovement(d, { w: whid(x), l: locid(x), p: x.productId, q: -x.quantity, cost: x.totalCost == null ? null : Math.abs(x.totalCost), unknown: x.unknownCost, docId: reverse.id, at });
      doc.status = "CANCELLED";
      doc.cancelReason = str(a.reason);
      doc.cancelledAt = at;
      result = doc;
      audit("DOCUMENT_CANCEL", doc.id, a.reason);
    } else if (cmd === "warehouse.transfer.save") {
      const old = d.transfers.find((x) => x.id === a.id);
      if (a.id && (!old || old.status !== "DRAFT")) throw Error("Chỉ sửa phiếu nháp");
      warehouse(d, a.source);
      warehouse(d, a.destination);
      if (!Array.isArray(a.items) || !a.items.length || a.items.length > 50) throw Error("Phiếu 1–50 dòng");
      const seen = /* @__PURE__ */ new Set();
      const items = a.items.map((x) => {
        const p = d.products.find((p2) => p2.id === x.productId && p2.active);
        if (!p || seen.has(p.id)) throw Error("Sản phẩm trùng/không hợp lệ");
        seen.add(p.id);
        const from = x.from || defaultLoc(d, a.source), to = x.to || defaultLoc(d, a.destination);
        location(d, a.source, from);
        location(d, a.destination, to);
        if (a.source === a.destination && from === to) throw Error("Vị trí nguồn và đích phải khác");
        return { id: id(), productId: p.id, from, to, quantity: C.qty(x.quantity), dispatched: 0, received: 0, cost: 0, receivedCost: 0, unknown: false };
      });
      result = { id: old?.id || id(), code: old?.code || "CK-" + String(d.transfers.length + 1).padStart(6, "0"), source: a.source, destination: a.destination, items, status: "DRAFT", note: str(a.note, 500), createdAt: old?.createdAt || at, events: old?.events || [] };
      if (old) Object.assign(old, result);
      else d.transfers.push(result);
      audit("TRANSFER_DRAFT", result.id, result.code);
    } else if (cmd.startsWith("warehouse.transfer.")) {
      const t = d.transfers.find((x) => x.id === a.id);
      if (!t) throw Error("Không tìm thấy phiếu chuyển");
      const event = cmd.split(".").pop();
      if (event === "confirm") {
        if (t.status !== "DRAFT") throw Error("Trạng thái không hợp lệ");
        warehouse(d, t.source);
        warehouse(d, t.destination);
        for (const x of t.items) if (balance(d, t.source, x.from, x.productId).qty < x.quantity) throw Error("Kho nguồn không đủ tồn");
        t.status = "CONFIRMED";
      } else if (event === "dispatch") {
        if (t.status !== "CONFIRMED") throw Error("Cần xác nhận trước xuất");
        const doc = saveDoc("OUT", t.source, [], "TRANSFER", t.code, t.id);
        for (const x of t.items) {
          const m = addMovement(d, { w: t.source, l: x.from, p: x.productId, q: -x.quantity, docId: doc.id, at, transferId: t.id });
          x.dispatched = x.quantity;
          x.cost = m.totalCost == null ? null : -m.totalCost;
          x.unknown = m.unknownCost;
          doc.lines.push({ productId: x.productId, quantity: x.quantity, unitId: "unit-each", ratio: 1, unitPrice: m.unitCost, locationId: x.from });
        }
        t.status = "IN_TRANSIT";
        t.dispatchedAt = at;
      } else if (event === "receive") {
        if (!["IN_TRANSIT", "PARTIAL", "DISCREPANCY"].includes(t.status)) throw Error("Chưa xuất chuyển");
        if (!Array.isArray(a.items) || !a.items.length || new Set(a.items.map((x) => x.id)).size !== a.items.length) throw Error("Chi tiết nhận không hợp lệ");
        const changes = a.items.map((r) => {
          const x = t.items.find((v) => v.id === r.id), q = C.qty(r.quantity);
          if (!x || q > x.dispatched - x.received - (x.returned || 0) - (x.lost || 0)) throw Error("Số lượng nhận vượt hàng đang chuyển");
          return { x, q };
        });
        const doc = saveDoc("IN", t.destination, [], "TRANSFER", t.code, t.id);
        for (const { x, q } of changes) {
          const cost = x.unknown ? null : Math.round(x.cost * (x.received + (x.returned || 0) + (x.lost || 0) + q) / x.dispatched) - x.receivedCost - (x.resolvedCost || 0);
          addMovement(d, { w: t.destination, l: x.to, p: x.productId, q, cost, unknown: x.unknown, docId: doc.id, at, transferId: t.id });
          x.received += q;
          if (cost != null) x.receivedCost += cost;
          doc.lines.push({ productId: x.productId, quantity: q, unitId: "unit-each", ratio: 1, unitPrice: cost == null ? null : Math.round(cost / q), locationId: x.to });
        }
        t.status = pending(t) ? "PARTIAL" : "COMPLETED";
        if (!pending(t)) t.receivedAt = at;
      } else if (event === "return" || event === "loss") {
        if (!["IN_TRANSIT", "PARTIAL", "DISCREPANCY"].includes(t.status) || !str(a.reason)) throw Error("Cần lý do xử lý hàng đang chuyển");
        const doc = event === "return" ? saveDoc("IN", t.source, [], "TRANSFER_RETURN", t.code, t.id) : null;
        for (const x of t.items) {
          const q = x.dispatched - x.received - (x.returned || 0) - (x.lost || 0);
          if (!q) continue;
          const cost = x.unknown ? null : x.cost - x.receivedCost - (x.resolvedCost || 0);
          if (event === "return") {
            addMovement(d, { w: t.source, l: x.from, p: x.productId, q, cost, unknown: x.unknown, docId: doc.id, at, transferId: t.id });
            doc.lines.push({ productId: x.productId, quantity: q, unitId: "unit-each", ratio: 1, unitPrice: cost == null ? null : Math.round(cost / q), locationId: x.from });
            x.returned = (x.returned || 0) + q;
          } else x.lost = (x.lost || 0) + q;
          if (cost != null) x.resolvedCost = (x.resolvedCost || 0) + cost;
        }
        t.status = "COMPLETED";
        t.receivedAt = at;
      } else if (event === "discrepancy") {
        if (!["IN_TRANSIT", "PARTIAL"].includes(t.status) || !str(a.reason)) throw Error("Cần lý do chênh lệch");
        t.status = "DISCREPANCY";
      } else if (event === "cancel") {
        if (!["DRAFT", "CONFIRMED"].includes(t.status)) throw Error("Không hủy sau xuất chuyển");
        t.status = "CANCELLED";
      } else throw Error("Lệnh chuyển kho không hợp lệ");
      t.events.push({ at, actor, event, reason: str(a.reason, 500), requestId: rid });
      result = t;
      audit("TRANSFER_" + event.toUpperCase(), t.id, t.code);
    } else throw Error("Lệnh kho không hợp lệ");
    validate(d);
    d.revision++;
    return { data: d, result };
  }
  function inTransit(d) {
    let qty = 0, value = 0, unknown = false;
    for (const t of d.transfers || []) for (const x of t.items) {
      const q = x.dispatched - x.received - (x.returned || 0) - (x.lost || 0);
      if (q) {
        qty += q;
        if (x.unknown || x.cost == null) unknown = true;
        else value += x.cost - x.receivedCost - (x.resolvedCost || 0);
      }
    }
    return { qty, value: unknown ? null : value };
  }
  C.action = action;
  C.validateState = validate;
  g.StorvexWarehouse = { DEFAULT, LOC, migrate, scope, balances, balance, defaultLoc, warehouse, location, inTransit, whid, locid, pending, validate };
})(globalThis);

function setupStorvex() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw Error("Run in bound Sheet");
  var props = PropertiesService.getScriptProperties();
  props.setProperty("SPREADSHEET_ID", ss.getId());
  var sh = ss.getSheetByName("StateV1") || ss.insertSheet("StateV1");
  if (!sh.getLastRow()) {
    sh.appendRow(["Revision", "Commit ID", "Committed At", "JSON"]);
    sh.setFrozenRows(1);
  }
  var j = ss.getSheetByName("JournalV1") || ss.insertSheet("JournalV1");
  if (!j.getLastRow()) {
    j.appendRow(["Request ID", "Command", "Result", "Committed At"]);
    j.setFrozenRows(1);
  }
  return "Schema ready; run previewMigration then applyMigration if upgrading.";
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function equal_(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  var n = 0;
  for (var i = 0; i < a.length; i++) n |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return n === 0;
}
function signature_(s, k) {
  return Utilities.computeHmacSha256Signature(s, k, Utilities.Charset.UTF_8).map(function(b) {
    return ("0" + ((b + 256) % 256).toString(16)).slice(-2);
  }).join("");
}
function legacy_(ss) {
  function read(name) {
    var sh = ss.getSheetByName(name);
    if (!sh || sh.getLastRow() < 2) return [];
    var c = sh.getLastColumn();
    return sh.getRange(2, c, sh.getLastRow() - 1, 1).getValues().map(function(r) {
      return JSON.parse(r[0]);
    });
  }
  return { products: read("Products"), movements: read("Movements") };
}
function readSnapshotLegacy_(ss, row) {
  var sh = ss.getSheetByName("StateV1"), cell = sh.getRange(row, 1, 1, 4).getValues()[0];
  if (cell[0] !== "COMMITTED") throw Error("Snapshot chưa commit");
  var raw = cell[3];
  if (typeof raw === "string" && raw.indexOf("CHUNKS:") === 0) {
    var n = Number(raw.slice(7));
    if (!Number.isInteger(n) || n < 1 || n > 101) throw Error("Snapshot chunks invalid");
    raw = sh.getRange(row, 5, 1, n).getValues()[0].map(function(x) {
      if (typeof x !== "string" || x[0] !== ":") throw Error("Snapshot chunk missing");
      return x.slice(1);
    }).join("");
  }
  var d = JSON.parse(raw);
  StorvexCore.validateState(d);
  return d;
}
function latest_(ss) {
  var sh = ss.getSheetByName("StateV1");
  if (!sh) throw Error("Run setupStorvex first");
  for (var row = sh.getLastRow(); row >= 2; row--) {
    if (sh.getRange(row, 1, 1, 4).getValues()[0][0] === "COMMITTED") return { data: readSnapshotRow_(ss, row), row };
  }
  return { data: StorvexCore.blank(), row: 0 };
}
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25e3)) throw Error("Kho đang bận, hãy thử lại cùng mã giao dịch.");
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}
function snapshotLegacy_(ss, d, requestId) {
  var raw = JSON.stringify(d);
  if (raw.length > 3e6) throw Error("Snapshot vượt 3 triệu ký tự");
  var sh = ss.getSheetByName("StateV1"), cells = ["PENDING", requestId, (/* @__PURE__ */ new Date()).toISOString(), raw];
  if (raw.length > 35e3) {
    var chunks = [];
    for (var i = 0; i < raw.length; ) {
      var end = Math.min(i + 3e4, raw.length);
      if (end < raw.length && /[\uD800-\uDBFF]/.test(raw[end - 1])) end--;
      chunks.push(":" + raw.slice(i, end));
      i = end;
    }
    cells[3] = "CHUNKS:" + chunks.length;
    cells = cells.concat(chunks);
    if (sh.getMaxColumns() < cells.length) sh.insertColumnsAfter(sh.getMaxColumns(), cells.length - sh.getMaxColumns());
  }
  sh.appendRow(cells);
  SpreadsheetApp.flush();
  var row = sh.getLastRow();
  sh.getRange(row, 1).setValue("COMMITTED");
  SpreadsheetApp.flush();
  return row;
}
function journal_(ss, req, answer) {
  var sh = ss.getSheetByName("JournalV1");
  sh.appendRow([req.requestId, req.command, JSON.stringify(answer), (/* @__PURE__ */ new Date()).toISOString()]);
}
function doGet() {
  return json_({ ok: false, error: "Signed POST required" });
}
function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties(), secret = props.getProperty("GAS_SECRET"), body = e && e.postData && e.postData.contents;
    if (!secret || secret.length < 32 || !body || body.length > 3e6) return json_({ ok: false, error: "Unauthorized" });
    var envelope = JSON.parse(body);
    if (typeof envelope.payload !== "string" || !equal_(envelope.sig, signature_(envelope.payload, secret))) return json_({ ok: false, error: "Unauthorized" });
    var req = JSON.parse(envelope.payload);
    if (typeof req.command !== "string" || !Number.isFinite(req.ts) || Math.abs(Date.now() - req.ts) > 3e5) throw Error("Request expired");
    if (!/^[a-zA-Z0-9-]{16,80}$/.test(req.requestId || "") && req.command !== "list") throw Error("Request ID invalid");
    return withLock_(function() {
      var ss = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID"));
      if (props.getProperty("SECURITY_SCHEMA_V16") !== "16") throw Error("Chạy setupSecurityV16 trước khi đăng nhập.");
      if (req.command.indexOf("auth.") === 0) return json_(secAuth_(ss, req));
      var pendingRestore = props.getProperty("RESTORE_IN_PROGRESS_V16");
      if (pendingRestore) throw Error("Hệ thống đang khóa để khôi phục: " + pendingRestore);
      if(req.command.indexOf("internal.automation.")===0)return json_(autoDispatch_(ss,latest_(ss).data,req));
      var ctx = secSession_(ss, req, false), current = latest_(ss), d = current.data, P = StorvexSecurity;
      if (/^(automation\.|notifications\.)/.test(req.command)) return json_(autoCommand_(ss,d,req,ctx));
      if (/^(security\.|profile\.|preferences\.|delegation\.|approval\.|workflow\.)/.test(req.command)) {
        var securityResult = secCommand_(ss, req, ctx, d);
        if (req.command.indexOf("approval.") === 0) securityResult = publicApprovalResult_(ss, d, ctx, securityResult);
        return json_(securityResult);
      }
      if (req.command === "state.part") return json_(statePart_(ss, d, req, ctx));
      if (/^(query\.|report\.|dashboard\.)/.test(req.command)) return json_(workspaceCommand_(ss, d, req, ctx));
      if (req.command === "operation.request") return json_(publicApprovalResult_(ss, d, ctx, operationRequest_(ss, d, req, ctx)));
      if (req.command === "operation.execute") {
        var plan = secGet_(ss, "operations", (req.data || {}).id);
        if (!plan || plan.userId !== ctx.user.id) throw Error("Kế hoạch không thuộc tài khoản");
        var committedPlan = d.audit.find(function(x) {
          return x.id === plan.id;
        });
        if (committedPlan) {
          var planFingerprint = signature_(ctx.user.id + plan.command + JSON.stringify(plan.data || {}), secret);
          if (committedPlan.fingerprint !== planFingerprint) throw Error("Nội dung kế hoạch không khớp giao dịch đã ghi");
          finalizeOperationV16_(ss, plan.id);
          return json_(stateTransport_(ss, req, ctx, { ok: true, data: P.project(d, ctx.user, ctx.state), duplicate: true }));
        }
        if (plan.status === "APPLIED") throw Error("Kế hoạch đã thực hiện");
        req.command = plan.command;
        req.data = plan.data;
        req.approvalOperationId = plan.id;
        req.requestId = plan.id;
      }
      if(req.command.indexOf("advanced.")===0&&(!d.advanced||props.getProperty("INVENTORY_SCHEMA_V18")!=="18"))throw Error("Chạy setupStorvexV180 trước khi sử dụng kho nâng cao.");
      P.authorize(d, ctx.user, ctx.state, req.command, req.data || {});
      req.actor = ctx.user.id;
      function output(result2, next) {
        return json_(stateTransport_(ss, req, ctx, secProjectAux_(ss, next || d, req, ctx, result2)));
      }
      if (req.command === "list") {
        secAudit_(ss, req, ctx.user, null, { view: "inventory" }, "READ");
        return output({ ok: true, data: d });
      }
      var fingerprint = signature_(ctx.user.id + req.command + JSON.stringify(req.data || {}), secret), previous = d.audit.find(function(a) {
        return a.id === req.requestId;
      });
      if (previous) {
        if (previous.fingerprint && previous.fingerprint !== fingerprint) throw Error("Mã yêu cầu đã dùng với dữ liệu khác.");
        secAudit_(ss, req, ctx.user, null, { revision: d.revision, recovered: true });
        return output({ ok: true, data: d, duplicate: true });
      }
      operationGate_(ss, d, req, ctx);
      secCheckAux_(ss, d, req, ctx);
      var target = (req.data || {}).value || req.data || {}, before = d.documents.find(function(x) {
        return x.id === target.id;
      }) || (d.transfers || []).find(function(x) {
        return x.id === target.id;
      }) || (d.commercialOrders || []).find(function(x) {
        return x.id === target.id;
      }) || null;
      secAudit_(ss, req, ctx.user, before, { command: req.command, target: target.id || "" }, "INTENT");
      if (req.command === "commercial.setup") {
        current = setupCommercialV14_(ss, current);
        secAudit_(ss, req, ctx.user, null, { schema: 14 });
        return output({ ok: true, data: current.data }, current.data);
      }
      if (req.command.indexOf("commercial.") === 0 && d.commercialSchema !== 14) {
        current = setupCommercialV14_(ss, current);
        d = current.data;
      }
      if (req.command === "warehouse.setup") {
        current = setupWarehouseV13_(ss, current);
        secAudit_(ss, req, ctx.user, null, { schema: 13 });
        return output({ ok: true, data: current.data }, current.data);
      }
      if (req.command.indexOf("warehouse.") === 0 && d.warehouseSchema !== 13) {
        current = setupWarehouseV13_(ss, current);
        d = current.data;
      }
      if (req.command.indexOf("barcode.") === 0) {
        req.fingerprint = fingerprint;
        var br = bcCommand_(ss, d, req, current);
        if (req.approvalOperationId) finalizeOperationV16_(ss, req.approvalOperationId);
        secAudit_(ss, req, ctx.user, before, br.row || { command: req.command });
        return output(br, br.data || d);
      }
      if (req.command.indexOf("storage.") === 0) {
        var sr = storageCommand_(ss, d, req);
        secAudit_(ss, req, ctx.user, before, sr.media || { command: req.command });
        return output(sr, sr.data || d);
      }
      if (req.command === "backup") {
        if (ss.getSheetByName("BackupV11")) {
          var full = storageBackup_(ss, d, "Manual", req.requestId);
          secAudit_(ss, req, ctx.user, null, { backup: full.id });
          return output({ ok: true, fileName: full.name });
        }
        var folderId = props.getProperty("DRIVE_FOLDER_ID");
        if (!folderId) throw Error("Missing DRIVE_FOLDER_ID");
        var f = DriveApp.getFolderById(folderId).createFile("Storvex-V160-" + Date.now() + ".json", JSON.stringify({ version: "1.6.0", data: d }), MimeType.PLAIN_TEXT);
        secAudit_(ss, req, ctx.user, null, { fileName: f.getName() });
        return output({ ok: true, fileName: f.getName() });
      }
      if (req.command === "document.save" && !P.can(ctx.user, ctx.state, (req.data.value || {}).kind === "OUT" ? "salePrice" : "cost", "read", null, (req.data.value || {}).warehouseId)) {
        var value = (req.data || {}).value, old = d.documents.find(function(x) {
          return x.id === value.id;
        });
        value.lines.forEach(function(l) {
          var prior = old && old.lines.find(function(x) {
            return x.productId === l.productId;
          }), product = d.products.find(function(x) {
            return x.id === l.productId;
          });
          l.unitPrice = prior ? prior.unitPrice : product ? product.price || 0 : 0;
        });
      }
      if (req.command === "master.save" && req.data.value) {
        var masterOld = (d[req.data.kind] || []).find(function(x) {
          return x.id === req.data.value.id;
        });
        if (masterOld) {
          ["price", "salePrice", "phone", "email", "address", "taxCode"].forEach(function(k) {
            if (req.data.value[k] === void 0 && masterOld[k] !== void 0) req.data.value[k] = masterOld[k];
          });
        }
      }
      var result = StorvexCore.action(d, req.command, req.data || {}, { requestId: req.requestId, fingerprint, expiryPolicy: props.getProperty("AUTOMATION_SCHEMA_V17")==="17"?(autoGet_(ss,"auState","settings")||{}).expiryPolicy:"warn", actor: ctx.user.id, now: (/* @__PURE__ */ new Date()).toISOString() });
      if (result.result && result.result.id) {
        var record = result.result;
        if (!record.createdBy) record.createdBy = before ? before.createdBy || before.actor || "user-root" : ctx.user.id;
        if (!record.departmentId) record.departmentId = before ? before.departmentId || "" : ctx.user.departmentId || "";
        if (!record.groupIds) record.groupIds = before ? before.groupIds || [] : ctx.user.groupIds || [];
      }
      if (req.command === "master.save" || req.command === "import.master") {
        var bm = StorvexBarcode.catalog(result.data.products, bcLatest_(ss, "product_barcodes"));
        var oldm = StorvexBarcode.catalog(d.products, bcLatest_(ss, "product_barcodes"));
        bm.forEach(function(v, k) {
          if (!v && (!oldm.has(k) || oldm.get(k))) throw Error("Mã vạch trùng: " + k);
        });
      }
      snapshot_(ss, result.data, req.requestId);
      if (req.approvalOperationId) finalizeOperationV16_(ss, req.approvalOperationId);
      try {
        journal_(ss, req, { ok: true, revision: result.data.revision });
        secAudit_(ss, req, ctx.user, before, result.result || { revision: result.data.revision });
      } catch (jErr) {
        console.error("Journal/audit completion pending: " + jErr);
      }
      return output({ ok: true, data: result.data, result: result.result, warnings: result.warnings||[] }, result.data);
    });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: String(err.message || err).slice(0, 240) });
  }
}
function previewMigration() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID"));
    if (latest_(ss).row) return { status: "Already migrated", revision: latest_(ss).data.revision };
    var before = legacy_(ss), after = StorvexCore.migrate(before), totals = after.products.map(function(p) {
      return { sku: p.sku, before: before.movements.filter(function(m) {
        return m.productId === p.id;
      }).reduce(function(s, m) {
        return s + (m.type === "IN" ? m.qty : -m.qty);
      }, 0), after: StorvexCore.stock(after, p.id) };
    });
    if (totals.some(function(x) {
      return x.before !== x.after;
    })) throw Error("Stock mismatch");
    return { status: "READY", products: before.products.length, movements: before.movements.length, stock: totals };
  });
}
function applyMigration() {
  return withLock_(function() {
    var props = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID"));
    if (latest_(ss).row) return { status: "ALREADY_APPLIED" };
    var before = legacy_(ss), d = StorvexCore.migrate(before), folder = props.getProperty("DRIVE_FOLDER_ID");
    if (!folder) throw Error("Configure DRIVE_FOLDER_ID for pre-migration backup");
    var filename = "Storvex-V010-pre-migration-" + Date.now() + ".json";
    DriveApp.getFolderById(folder).createFile(filename, JSON.stringify(before), MimeType.PLAIN_TEXT);
    var check = d.products.every(function(p) {
      return StorvexCore.stock(d, p.id) === before.movements.filter(function(m) {
        return m.productId === p.id;
      }).reduce(function(s, m) {
        return s + (m.type === "IN" ? m.qty : -m.qty);
      }, 0);
    });
    if (!check) throw Error("Migration stock mismatch");
    snapshot_(ss, d, "migration-v010-v100");
    return { status: "APPLIED", backup: filename, products: d.products.length, movements: d.ledger.length };
  });
}

function storageRows_(ss, name) {
  var sh = ss.getSheetByName(name);
  return !sh || sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function(r) {
    return JSON.parse(r[0]);
  });
}
function storageAppend_(ss, name, row) {
  ss.getSheetByName(name).appendRow([JSON.stringify(row)]);
  SpreadsheetApp.flush();
}
function storageFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function storageRoot_() {
  var id = PropertiesService.getScriptProperties().getProperty("DRIVE_FOLDER_ID");
  if (!id) throw Error("Missing DRIVE_FOLDER_ID");
  return DriveApp.getFolderById(id);
}
function storagePath_(path) {
  return path.split("/").reduce(storageFolder_, storageRoot_());
}
function storageHash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8).map(function(b) {
    return ("0" + ((b + 256) % 256).toString(16)).slice(-2);
  }).join("");
}
function storageMedia_(ss) {
  var m = /* @__PURE__ */ Object.create(null);
  storageRows_(ss, "MediaV11").forEach(function(r) {
    m[r.id] = r;
  });
  return Object.keys(m).map(function(k) {
    return m[k];
  });
}
function storageSettings_(ss) {
  var rows = storageRows_(ss, "StorageSettingsV11");
  return rows[rows.length - 1] || { auto: true, frequency: "daily", hour: 2, retention: 30, media: false };
}
function storageBackupLegacy_(ss, d, type, requestId) {
  var old = storageRows_(ss, "BackupV11").find(function(r2) {
    return r2.id === requestId;
  });
  if (old) return old;
  var media = storageMedia_(ss), payload = JSON.stringify({ version: "1.3.0", data: d, media, settings: storageSettings_(ss), extensions: bcBackupExtra_(ss) }), f = storagePath_("Backups/" + type).createFile("Storvex-" + type + "-" + Date.now() + ".json", JSON.stringify({ payload, checksum: storageHash_(payload) }), MimeType.PLAIN_TEXT), r = { id: requestId, fileId: f.getId(), name: f.getName(), at: (/* @__PURE__ */ new Date()).toISOString(), type, size: f.getSize(), revision: d.revision };
  storageAppend_(ss, "BackupV11", r);
  return r;
}
function storageBackup_(ss, d, type, requestId) {
  if (typeof SEC_TABLES_ !== "undefined" && ss.getSheetByName("UsersV16")) return fullBackup_(ss, d, type, requestId);
  return storageBackupLegacy_(ss, d, type, requestId);
}
function setupStorageV11() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID"));
    var names = ["MediaV11", "BackupV11", "StorageSettingsV11", "RestoreV11", "MigrationV11"];
    if (storageRows_(ss, "MigrationV11").some(function(r) {
      return r.version === "1.1.0";
    })) return "Already applied";
    var d = latest_(ss).data;
    storageRoot_().createFile("Storvex-pre-v110-" + Date.now() + ".json", JSON.stringify({ version: "1.0.0", data: d }), MimeType.PLAIN_TEXT);
    names.forEach(function(n) {
      var sh = ss.getSheetByName(n) || ss.insertSheet(n);
      if (!sh.getLastRow()) sh.appendRow(["JSON"]);
    });
    ["Media/Products", "Media/Documents/Goods Receipt", "Media/Documents/Goods Issue", "Backups/Automatic", "Backups/Manual", "Backups/Pre-Restore"].forEach(storagePath_);
    storageAppend_(ss, "MigrationV11", { version: "1.1.0", at: (/* @__PURE__ */ new Date()).toISOString() });
    return "Applied; run installStorageTriggerV11";
  });
}
function installStorageTriggerV11() {
  ScriptApp.getProjectTriggers().filter(function(t) {
    return t.getHandlerFunction() === "scheduledStorageV11";
  }).forEach(function(t) {
    ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("scheduledStorageV11").timeBased().everyHours(1).create();
}
function scheduledStorageV11() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID")), s = storageSettings_(ss), now = /* @__PURE__ */ new Date(), day = Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "yyyy-MM-dd"), hour = Number(Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "H"));
    if (!s.auto || hour < s.hour) return;
    if (s.frequency === "weekly" && Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "u") !== "1") return;
    if (s.frequency === "monthly" && day.slice(-2) !== "01") return;
    storageBackup_(ss, latest_(ss).data, "Automatic", "auto-" + day);
    storageRows_(ss, "BackupV11").filter(function(r) {
      return r.type === "Automatic" && s.retention && Date.parse(r.at) < Date.now() - s.retention * 864e5;
    }).forEach(function(r) {
      try {
        if (r.folderId) DriveApp.getFolderById(r.folderId).setTrashed(true);
        else DriveApp.getFileById(r.fileId).setTrashed(true);
      } catch (e) {
        console.error(e);
      }
    });
  });
}
function storageCommand_(ss, d, req) {
  if (!ss.getSheetByName("MigrationV11")) throw Error("Run setupStorageV11 first");
  var a = req.data || {}, cmd = req.command, rows = storageMedia_(ss), r = rows.find(function(x) {
    return x.id === a.id;
  }), backups = storageRows_(ss, "BackupV11");
  if (cmd === "storage.maintenance.preview" || cmd === "storage.maintenance.apply") return storageMaintenanceV16_(ss, d, req);
  if (cmd === "storage.list") return { ok: true, media: rows, backups: backups.map(function(b2) {
    return Object.assign({}, b2, { expired: b2.type === "Automatic" && storageSettings_(ss).retention > 0 && Date.parse(b2.at) < Date.now() - storageSettings_(ss).retention * 864e5 });
  }), settings: storageSettings_(ss) };
  if (cmd === "storage.settings") {
    if (!["daily", "weekly", "monthly"].includes(a.frequency) || !Number.isInteger(a.hour) || a.hour < 0 || a.hour > 23 || ![0, 7, 15, 30, 90].includes(a.retention)) throw Error("Invalid settings");
    storageAppend_(ss, "StorageSettingsV11", { auto: !!a.auto, frequency: a.frequency, hour: a.hour, retention: a.retention, media: false });
    return { ok: true };
  }
  if (cmd === "storage.upload") {
    var prior = rows.find(function(x) {
      return x.id === req.requestId;
    });
    if (prior) return { ok: true, media: prior };
    var owner = (a.kind === "product" ? d.products : a.kind === "document" ? d.documents : a.kind === "transfer" ? d.transfers || [] : a.kind === "warehouse" ? d.warehouses || [] : []).find(function(x) {
      return x.id === a.ownerId;
    });
    if (!owner) throw Error("Invalid owner");
    var allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowed.includes(a.mime) || a.kind === "product" && a.mime === "application/pdf") throw Error("Invalid file type");
    var bytes = Utilities.base64Decode(a.base64 || "");
    if (!bytes.length || bytes.length > 2e6) throw Error("Max 2 MB");
    var b = bytes.map(function(x) {
      return (x + 256) % 256;
    });
    if (!(a.mime === "image/jpeg" && b[0] === 255 && b[1] === 216 || a.mime === "image/png" && b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71 || a.mime === "image/webp" && String.fromCharCode.apply(null, b.slice(0, 4)) === "RIFF" && String.fromCharCode.apply(null, b.slice(8, 12)) === "WEBP" || a.mime === "application/pdf" && String.fromCharCode.apply(null, b.slice(0, 5)) === "%PDF-")) throw Error("Invalid file signature");
    var name = String(a.name || "file").replace(/[\x00-\x1f]/g, "").slice(0, 150), folder = storagePath_(a.kind === "product" ? "Media/Products" : a.kind === "transfer" ? "Media/Transfer Documents" : a.kind === "warehouse" ? "Media/Warehouses" : "Media/Documents/" + (owner.kind === "IN" ? "Goods Receipt" : "Goods Issue")), f = folder.createFile(Utilities.newBlob(bytes, a.mime, name));
    r = { id: req.requestId, actor: req.actor || "admin", createdBy: req.actor || "admin", fileId: f.getId(), ownerId: a.ownerId, kind: a.kind, name, mime: a.mime, size: bytes.length, at: (/* @__PURE__ */ new Date()).toISOString(), deleted: false };
    try {
      storageAppend_(ss, "MediaV11", r);
    } catch (e) {
      f.setTrashed(true);
      throw e;
    }
    return { ok: true, media: r };
  }
  if (cmd === "storage.file") {
    if (!r || r.deleted) throw Error("File not found");
    return { ok: true, base64: Utilities.base64Encode(DriveApp.getFileById(r.fileId).getBlob().getBytes()), mime: r.mime, name: r.name };
  }
  if (cmd === "storage.edit") {
    if (!r) throw Error("File not found");
    r.name = String(a.name || r.name).slice(0, 150);
    if (typeof a.deleted === "boolean") r.deleted = a.deleted;
    if (a.primary === true) r.primary = true;
    storageAppend_(ss, "MediaV11", r);
    return { ok: true };
  }
  if (cmd === "storage.backup") return { ok: true, backup: storageBackup_(ss, d, "Manual", req.requestId) };
  if (cmd === "storage.integrity") {
    var missing = [];
    rows.filter(function(x) {
      return !x.deleted;
    }).forEach(function(x) {
      try {
        if (DriveApp.getFileById(x.fileId).isTrashed() || !(x.kind === "product" ? d.products : x.kind === "transfer" ? d.transfers || [] : x.kind === "warehouse" ? d.warehouses || [] : d.documents).some(function(o) {
          return o.id === x.ownerId;
        })) missing.push(x.id);
      } catch (e) {
        missing.push(x.id);
      }
    });
    StorvexCore.validateState(d);
    return { ok: true, missing, bytes: rows.filter(function(x) {
      return !x.deleted;
    }).reduce(function(s, x) {
      return s + x.size;
    }, 0) };
  }
  if (cmd === "storage.preview" || cmd === "storage.restore") {
    var selected = backups.find(function(x) {
      return x.id === a.id;
    });
    if (selected && selected.format === 16) return fullRestore_(ss, d, req);
    if (cmd === "storage.restore" && d.audit.some(function(x) {
      return x.id === req.requestId;
    })) return { ok: true, data: d, duplicate: true };
    var backup = backups.find(function(x) {
      return x.id === a.id;
    });
    if (!backup) throw Error("Backup not found");
    var wrap = JSON.parse(DriveApp.getFileById(backup.fileId).getBlob().getDataAsString());
    if (storageHash_(wrap.payload) !== wrap.checksum) throw Error("Checksum mismatch");
    var saved = JSON.parse(wrap.payload), next = saved.data;
    StorvexCore.validateState(next);
    if (d.commercialSchema && next.commercialSchema !== d.commercialSchema || d.analyticsSchema && next.analyticsSchema !== d.analyticsSchema) throw Error("Không khôi phục snapshot khác schema thương mại/báo cáo.");
    var diff = next.products.map(function(p) {
      return { sku: p.sku, before: StorvexCore.stock(d, p.id), after: StorvexCore.stock(next, p.id) };
    });
    if (cmd === "storage.preview") return { ok: true, revision: d.revision, products: next.products.length, documents: next.documents.length, stock: diff };
    if (d.warehouseSchema === 13 && next.warehouseSchema !== 13) throw Error("Không khôi phục snapshot trước migration đa kho trực tiếp");
    if (d.warehouseSchema === 13 && (d.transfers || []).some(function(t) {
      return !["COMPLETED", "CANCELLED"].includes(t.status);
    })) throw Error("Hoàn tất chuyển kho trước khôi phục");
    if (a.revision !== d.revision || a.confirm !== "RESTORE") throw Error("Preview again");
    if (bcLatest_(ss, "stocktake_sessions").some(function(s) {
      return s.status === "IN_PROGRESS" && !d.audit.some(function(x) {
        return x.action === "STOCKTAKE_COMPLETE" && x.target === s.id;
      });
    })) throw Error("Hoàn tất đợt kiểm kê trước khôi phục");
    if (d.audit.some(function(x) {
      return x.action === "STOCKTAKE_COMPLETE" && !next.audit.some(function(y) {
        return y.id === x.id;
      });
    })) throw Error("Không thể restore qua mốc kiểm kê đã xác nhận");
    storageBackup_(ss, d, "Pre-Restore", "pre-" + req.requestId);
    next.revision = d.revision + 1;
    next.audit = d.audit.concat([{ id: req.requestId, action: "storage.restore", actor: req.actor || "admin", at: (/* @__PURE__ */ new Date()).toISOString(), target: a.id, summary: "Restore inventory snapshot" }]);
    snapshot_(ss, next, req.requestId);
    storageAppend_(ss, "RestoreV11", { id: req.requestId, backup: a.id, at: (/* @__PURE__ */ new Date()).toISOString() });
    return { ok: true, data: next };
  }
  throw Error("Unknown storage command");
}

(function(g) {
  const formats = ["CODE128", "EAN13", "EAN8", "UPCA", "QR"];
  function checkDigit(body) {
    return String((10 - body.split("").reverse().reduce((s, c, i) => s + Number(c) * (i % 2 === 0 ? 3 : 1), 0) % 10) % 10);
  }
  function normalize(value, type) {
    value = String(value ?? "").trim();
    if (!formats.includes(type) || !value || value.length > 120 || !/^[ -~]+$/.test(value)) throw Error("Mã hoặc định dạng không hợp lệ");
    const n = { EAN13: 13, EAN8: 8, UPCA: 12 }[type];
    if (n && (!/^\d+$/.test(value) || value.length !== n || checkDigit(value.slice(0, -1)) !== value.slice(-1))) throw Error("Sai độ dài hoặc checksum");
    return value;
  }
  function key(value) {
    value = String(value).trim();
    return /^\d{12}$/.test(value) ? "0" + value : value;
  }
  function catalog(products, rows) {
    const m = /* @__PURE__ */ new Map();
    for (const p of products) if (p.barcode) {
      const k = key(p.barcode);
      if (m.has(k)) m.set(k, null);
      else m.set(k, { productId: p.id, value: p.barcode, unitId: p.unitId, type: "CODE128", legacy: true });
    }
    for (const r of rows) {
      if (!r.active) continue;
      const k = key(r.value), prior = m.get(k);
      if (m.has(k) && (!prior || prior.productId !== r.productId)) m.set(k, null);
      else m.set(k, r);
    }
    return m;
  }
  function addLine(lines, p, unit, delta, kind, stock) {
    if (!Number.isSafeInteger(delta) || delta <= 0) throw Error("Số lượng không hợp lệ");
    const item = lines.find((l) => l.productId === p.id);
    const q = (item ? item.quantity : 0) + delta;
    if (q > 1e9 || kind === "OUT" && q > stock) throw Error("Vượt tồn kho");
    if (item) item.quantity = q;
    else lines.push({ productId: p.id, unitId: unit.id, quantity: q, unitPrice: p.price || 0 });
    return lines;
  }
  function counts(d, items) {
    const stocks = /* @__PURE__ */ new Map(), marks = /* @__PURE__ */ new Map();
    for (const l of d.ledger) {
      stocks.set(l.productId, (stocks.get(l.productId) || 0) + l.quantity);
      const m = marks.get(l.productId) || { n: 0, last: "" };
      marks.set(l.productId, { n: m.n + 1, last: l.id });
    }
    return items.map((x) => {
      const current = stocks.get(x.productId) || 0, m = marks.get(x.productId) || { n: 0, last: "" }, mark = m.n + ":" + m.last;
      return { ...x, current, mark, movement: current - x.system, stale: x.counted != null && (x.countStock !== current || x.countMark !== mark), difference: x.counted == null ? null : x.counted - current };
    });
  }
  g.StorvexBarcode = { formats, checkDigit, normalize, key, catalog, addLine, counts };
})(globalThis);

var BC_TABLES = ["product_barcodes", "barcode_sequences", "stocktake_sessions", "stocktake_items", "stocktake_adjustments", "scan_history", "label_templates", "label_print_jobs", "scanner_settings", "barcode_migrations"];
function bcRows_(ss, n) {
  return storageRows_(ss, n);
}
function bcLatest_(ss, n) {
  var map = /* @__PURE__ */ new Map();
  bcRows_(ss, n).forEach(function(r) {
    map.set(r.id, r);
  });
  return Array.from(map.values());
}
function bcWrite_(ss, n, r, req) {
  r.requestId = req.requestId;
  r.actor = req.actor || r.actor || "admin";
  r.fingerprint = storageHash_(req.command + JSON.stringify(req.data || {}));
  storageAppend_(ss, n, r);
  return r;
}
function bcReplay_(ss, n, req) {
  var p = bcRows_(ss, n).find(function(x) {
    return x.requestId === req.requestId;
  });
  if (p && p.fingerprint !== storageHash_(req.command + JSON.stringify(req.data || {}))) throw Error("Request ID already used");
  return p;
}
function bcBackupExtra_(ss) {
  var out = {};
  BC_TABLES.forEach(function(n) {
    if (ss.getSheetByName(n)) out[n] = bcRows_(ss, n);
  });
  return out;
}
function setupBarcodeV12_(ss, d) {
  if (bcRows_(ss, "barcode_migrations").some(function(x) {
    return x.id === "1.2.0";
  })) return "ALREADY_APPLIED";
  var payload = JSON.stringify({ version: "1.1.0", data: d, media: storageMedia_(ss), settings: storageSettings_(ss), backupHistory: storageRows_(ss, "BackupV11"), restoreHistory: storageRows_(ss, "RestoreV11"), extensions: bcBackupExtra_(ss) });
  var f = storagePath_("Backups/Pre-Migration").createFile("Storvex-pre-v120-" + Date.now() + ".json", JSON.stringify({ payload, checksum: storageHash_(payload) }), MimeType.PLAIN_TEXT);
  BC_TABLES.forEach(function(n) {
    var sh = ss.getSheetByName(n) || ss.insertSheet(n);
    if (!sh.getLastRow()) sh.appendRow(["JSON"]);
  });
  ["Media/Labels", "Media/Branding", "Exports/Barcode Labels", "Exports/Stocktaking Reports"].forEach(storagePath_);
  storageAppend_(ss, "barcode_migrations", { id: "1.2.0", at: (/* @__PURE__ */ new Date()).toISOString(), backupId: f.getId() });
  return "APPLIED";
}
function setupBarcodeV12() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID"));
    return setupBarcodeV12_(ss, latest_(ss).data);
  });
}
function bcSettings_(ss) {
  return bcLatest_(ss, "scanner_settings").find(function(x) {
    return x.id === "global";
  }) || { sound: true, vibration: true, delay: 800, continuous: true };
}
function bcStockMap_(d) {
  var m = /* @__PURE__ */ new Map();
  d.ledger.forEach(function(l) {
    m.set(l.productId, (m.get(l.productId) || 0) + l.quantity);
  });
  return m;
}
function bcSessionItems_(ss, d, s) {
  var base = readSnapshotRow_(ss, s.snapshotRow), counts = bcLatest_(ss, "stocktake_items").filter(function(x) {
    return x.sessionId === s.id;
  }), map = new Map(counts.map(function(x) {
    return [x.productId, x];
  })), stocks = bcStockMap_(s.warehouseId ? StorvexWarehouse.scope(base, s.warehouseId, s.locationId) : base);
  return StorvexBarcode.counts(s.warehouseId ? StorvexWarehouse.scope(d, s.warehouseId, s.locationId) : d, base.products.filter(function(p) {
    return p.active;
  }).map(function(p) {
    return Object.assign({ productId: p.id, sku: p.sku, name: p.name, system: stocks.get(p.id) || 0, counted: null }, map.get(p.id) || {});
  }));
}
function bcCommand_(ss, d, req, current) {
  var a = req.data || {}, cmd = req.command, now = (/* @__PURE__ */ new Date()).toISOString(), C = StorvexBarcode;
  setupBarcodeV12_(ss, d);
  var rows = bcLatest_(ss, "product_barcodes"), sessions = bcLatest_(ss, "stocktake_sessions"), catalog = C.catalog(d.products, rows);
  function product(id) {
    var p2 = d.products.find(function(x) {
      return x.id === id && x.active;
    });
    if (!p2) throw Error("Sản phẩm không hoạt động");
    return p2;
  }
  function session() {
    var s2 = sessions.find(function(x) {
      return x.id === a.id;
    });
    if (!s2) throw Error("Không tìm thấy đợt");
    return s2;
  }
  function completed(s2) {
    return d.audit.some(function(x) {
      return x.action === "STOCKTAKE_COMPLETE" && x.target === s2.id;
    });
  }
  function write(n2, r2) {
    var old2 = bcReplay_(ss, n2, req);
    return old2 || bcWrite_(ss, n2, r2, req);
  }
  if (cmd === "barcode.list") return { ok: true, rows, sessions: sessions.map(function(s2) {
    return Object.assign({}, s2, { status: completed(s2) ? "COMPLETED" : s2.status });
  }), templates: bcLatest_(ss, "label_templates"), settings: bcSettings_(ss), history: bcRows_(ss, "scan_history").filter(function(x) {
    return Date.parse(x.at) > Date.now() - 90 * 864e5;
  }).slice(-200).reverse(), jobs: bcRows_(ss, "label_print_jobs").slice(-50).reverse() };
  if (cmd === "barcode.save" || cmd === "barcode.generate") {
    var old = bcReplay_(ss, "product_barcodes", req);
    if (old) return { ok: true, row: old };
    var p = product(a.productId), unit = d.units.find(function(x) {
      return x.id === (a.unitId || p.unitId) && x.active;
    });
    if (!unit) throw Error("Đơn vị không hợp lệ");
    var type = a.type || "CODE128", value = a.value;
    if (cmd === "barcode.generate" && type === "QR") value = "STORVEX:" + p.id;
    if (cmd === "barcode.generate" && type === "CODE128") {
      var seq = bcRows_(ss, "barcode_sequences"), reservation = seq.find(function(x) {
        return x.requestId === req.requestId;
      });
      if (!reservation) {
        reservation = { id: req.requestId, number: seq.reduce(function(m, x) {
          return Math.max(m, x.number || 0);
        }, 0) + 1, requestId: req.requestId, fingerprint: storageHash_(req.command + JSON.stringify(req.data || {})) };
        storageAppend_(ss, "barcode_sequences", reservation);
      } else if (reservation.fingerprint !== storageHash_(req.command + JSON.stringify(req.data || {}))) throw Error("Request ID already used");
      value = "SV-" + String(reservation.number).padStart(10, "0");
    }
    if (cmd === "barcode.generate" && !["QR", "CODE128"].includes(type)) throw Error("Chỉ sinh mã nội bộ Code128/QR");
    value = C.normalize(value, type);
    var prior = rows.find(function(x) {
      return x.id === a.id;
    });
    if (a.id && !prior) throw Error("Không tìm thấy mã");
    var k = C.key(value), conflict = rows.some(function(x) {
      return x.id !== a.id && x.active && C.key(x.value) === k;
    }) || d.products.some(function(x) {
      return x.barcode && C.key(x.barcode) === k && x.id !== p.id;
    });
    if (conflict) throw Error("Mã đã tồn tại");
    if (a.primary && rows.some(function(x) {
      return x.active && x.primary && x.productId === p.id && x.id !== a.id;
    })) throw Error("Bỏ chọn mã chính cũ trước khi đặt mã mới");
    if (prior && prior.productId !== p.id) throw Error("Không đổi chủ sở hữu mã");
    return { ok: true, row: write("product_barcodes", { id: prior ? prior.id : req.requestId, productId: p.id, unitId: unit.id, value, type, source: cmd === "barcode.generate" ? "Internal" : a.source === "Internal" ? "Internal" : "Manufacturer", active: true, primary: !!a.primary, at: now }) };
  }
  if (cmd === "barcode.disable") {
    var r = rows.find(function(x) {
      return x.id === a.id;
    });
    if (!r) throw Error("Mã không tồn tại");
    return { ok: true, row: write("product_barcodes", Object.assign({}, r, { active: false, at: now })) };
  }
  if (cmd === "barcode.settings") {
    var delay = Number(a.delay);
    if (!Number.isInteger(delay) || delay < 250 || delay > 5e3) throw Error("Delay 250–5000 ms");
    return { ok: true, row: write("scanner_settings", { id: "global", delay, sound: !!a.sound, vibration: !!a.vibration, continuous: !!a.continuous }) };
  }
  if (cmd === "barcode.history") {
    if (!Array.isArray(a.events) || a.events.length > 100 || JSON.stringify(a.events).length > 3e4) throw Error("Tối đa 100 lượt");
    return { ok: true, row: write("scan_history", { id: req.requestId, at: now, actor: req.actor || "admin", events: a.events.map(function(e) {
      var v = String(e.value || "").slice(0, 120), r2 = catalog.get(C.key(v));
      return { value: v, productId: r2 ? r2.productId : "", result: r2 ? "FOUND" : "UNKNOWN", source: ["camera", "hid", "manual"].includes(e.source) ? e.source : "manual", mode: String(e.mode || "lookup").slice(0, 30), at: String(e.at || now).slice(0, 30) };
    }) }) };
  }
  if (cmd === "barcode.stocktake.create") {
    if (d.warehouseSchema === 13) {
      a.warehouseId = a.warehouseId || StorvexWarehouse.DEFAULT;
      a.locationId = a.locationId || StorvexWarehouse.defaultLoc(d, a.warehouseId);
      StorvexWarehouse.warehouse(d, a.warehouseId);
      StorvexWarehouse.location(d, a.warehouseId, a.locationId);
    }
    if (!current.row) throw Error("Cần dữ liệu kho đã lưu");
    return { ok: true, row: write("stocktake_sessions", { id: req.requestId, name: String(a.name || "Kiểm kê").slice(0, 150), status: "IN_PROGRESS", snapshotRow: current.row, warehouseId: a.warehouseId || "", locationId: a.locationId || "", at: now }) };
  }
  if (cmd === "barcode.stocktake.get") {
    var s = session();
    return { ok: true, session: Object.assign({}, s, { status: completed(s) ? "COMPLETED" : s.status }), items: bcSessionItems_(ss, d, s), revision: d.revision };
  }
  if (cmd === "barcode.stocktake.cancel") {
    var s = session();
    if (completed(s)) throw Error("Đợt đã xác nhận");
    return { ok: true, row: write("stocktake_sessions", Object.assign({}, s, { status: "CANCELLED", cancelledAt: now })) };
  }
  if (cmd === "barcode.stocktake.count") {
    var s = session(), old = bcReplay_(ss, "stocktake_items", req);
    if (old) return { ok: true, row: old };
    if (completed(s) || s.status !== "IN_PROGRESS") throw Error("Đợt đã đóng");
    var p = product(a.productId), item = bcSessionItems_(ss, d, s).find(function(x) {
      return x.productId === p.id;
    });
    if (!item) throw Error("Ngoài phạm vi kiểm kê");
    if (a.revision !== d.revision) throw Error("Tồn kho thay đổi, tải lại và kiểm đếm lại");
    var n = Number(a.quantity);
    if (a.quantity === "" || a.quantity == null || !Number.isSafeInteger(n) || n < 0 || n > 1e9) throw Error("Số lượng không hợp lệ");
    return { ok: true, row: write("stocktake_items", { id: s.id + ":" + p.id, sessionId: s.id, productId: p.id, counted: n, countStock: item.current, countMark: item.mark, at: now }) };
  }
  if (cmd === "barcode.stocktake.complete") {
    var s = session();
    if (completed(s)) return { ok: true, duplicate: true };
    if (s.status !== "IN_PROGRESS" || a.revision !== d.revision || a.confirm !== "COMPLETE") throw Error("Cần xem lại kết quả");
    var items = bcSessionItems_(ss, d, s);
    if (items.some(function(x) {
      return x.counted == null || x.stale;
    })) throw Error("Còn sản phẩm chưa kiểm hoặc cần đếm lại");
    var next = d, docIds = [];
    ["IN", "OUT"].forEach(function(kind) {
      var list = items.filter(function(x) {
        return kind === "IN" ? x.difference > 0 : x.difference < 0;
      });
      for (var i = 0; i < list.length; i += 50) {
        var lines = list.slice(i, i + 50).map(function(x) {
          var p2 = product(x.productId);
          return { productId: p2.id, unitId: "unit-each", quantity: Math.abs(x.difference), locationId: s.locationId || void 0, unitPrice: StorvexCore.valuation(s.warehouseId ? StorvexWarehouse.scope(d, s.warehouseId, s.locationId) : d, p2.id).average ?? p2.price ?? 0 };
        });
        var saved = StorvexCore.action(next, "document.save", { value: { kind, warehouseId: s.warehouseId || void 0, type: "STOCKTAKE", note: "Kiểm kê " + s.id, lines } }, { actor: req.actor || "admin", now, requestId: Utilities.getUuid() });
        next = StorvexCore.action(saved.data, "document.post", { id: saved.result.id }, { actor: req.actor || "admin", now, requestId: Utilities.getUuid() }).data;
        docIds.push(saved.result.id);
      }
    });
    next = JSON.parse(JSON.stringify(next));
    next.revision++;
    next.audit.push({ id: req.requestId, action: "STOCKTAKE_COMPLETE", fingerprint: req.fingerprint || storageHash_(req.command + JSON.stringify(req.data || {})), target: s.id, actor: req.actor || "admin", at: now, summary: docIds.join(",") });
    snapshot_(ss, next, req.requestId);
    try {
      write("stocktake_adjustments", { id: s.id, docIds, at: now });
    } catch (e) {
      console.error(e);
    }
    return { ok: true, data: next, docIds };
  }
  if (cmd === "barcode.template") {
    var w = Number(a.width), h = Number(a.height);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 25 || w > 210 || h < 20 || h > 297) throw Error("Kích thước tem không hợp lệ");
    return { ok: true, row: write("label_templates", { id: a.id || req.requestId, name: String(a.name || "Mẫu tem").slice(0, 100), width: w, height: h, nameVisible: !!a.nameVisible, skuVisible: !!a.skuVisible, priceVisible: !!a.priceVisible, font: Math.max(6, Math.min(16, Number(a.font) || 9)), logoId: bcRows_(ss, "label_print_jobs").some(function(x) {
      return x.id === a.logoId && x.kind === "logo";
    }) ? a.logoId : "", at: now }) };
  }
  if (cmd === "barcode.logo") {
    var old = bcReplay_(ss, "label_print_jobs", req);
    if (old) return { ok: true, row: old };
    var bytes = Utilities.base64Decode(a.base64 || "");
    if (bytes.length < 8 || bytes.length > 2e5 || !["image/png", "image/jpeg"].includes(a.mime)) throw Error("Logo PNG/JPEG tối đa 200 KB");
    var u = bytes.map(function(x) {
      return (x + 256) % 256;
    });
    if (a.mime === "image/png" && !(u[0] === 137 && u[1] === 80 && u[2] === 78 && u[3] === 71) || a.mime === "image/jpeg" && !(u[0] === 255 && u[1] === 216)) throw Error("Logo không hợp lệ");
    var f = storagePath_("Media/Branding").createFile(Utilities.newBlob(bytes, a.mime, "logo-" + req.requestId));
    return { ok: true, row: write("label_print_jobs", { id: req.requestId, fileId: f.getId(), name: f.getName(), kind: "logo", mime: a.mime, at: now }) };
  }
  if (cmd === "barcode.asset") {
    var r = bcRows_(ss, "label_print_jobs").find(function(x) {
      return x.id === a.id;
    });
    if (!r) throw Error("File không tồn tại");
    return { ok: true, base64: Utilities.base64Encode(DriveApp.getFileById(r.fileId).getBlob().getBytes()), mime: r.mime || "application/pdf", name: r.name };
  }
  if (cmd === "barcode.export") {
    var old = bcReplay_(ss, "label_print_jobs", req);
    if (old) return { ok: true, row: old };
    var bytes = Utilities.base64Decode(a.base64 || "");
    if (bytes.length < 5 || bytes.length > 2e6 || String.fromCharCode.apply(null, bytes.slice(0, 5)) !== "%PDF-") throw Error("PDF không hợp lệ / quá 2 MB");
    var f = storagePath_(a.kind === "stocktake" ? "Exports/Stocktaking Reports" : a.kind === "warehouse" ? "Exports/Warehouse Reports" : "Exports/Barcode Labels").createFile(Utilities.newBlob(bytes, "application/pdf", "Storvex-" + req.requestId + ".pdf"));
    return { ok: true, row: write("label_print_jobs", { id: req.requestId, fileId: f.getId(), name: f.getName(), kind: a.kind === "stocktake" ? "stocktake" : a.kind === "warehouse" ? "warehouse" : "labels", copies: Number(a.copies) || 0, at: now }) };
  }
  throw Error("Unknown barcode command");
}

function setupWarehouseV13_(ss, current) {
  var d = current.data;
  if (d.warehouseSchema === 13) return { data: d, row: current.row };
  var sessions = bcLatest_(ss, "stocktake_sessions");
  if (sessions.some(function(s) {
    return s.status === "IN_PROGRESS" && !d.audit.some(function(x) {
      return x.action === "STOCKTAKE_COMPLETE" && x.target === s.id;
    });
  })) throw Error("Hoàn tất hoặc hủy kiểm kê V1.2 trước migration");
  var payload = JSON.stringify({ version: "1.2.0", data: d, media: storageMedia_(ss), settings: storageSettings_(ss), extensions: bcBackupExtra_(ss), backupHistory: storageRows_(ss, "BackupV11"), restoreHistory: storageRows_(ss, "RestoreV11") });
  var f = storagePath_("Backups/Pre-Migration").createFile("Storvex-pre-v130-" + Date.now() + ".json", JSON.stringify({ payload, checksum: storageHash_(payload) }), MimeType.PLAIN_TEXT);
  ["Media/Warehouses", "Media/Transfer Documents", "Media/Location Labels", "Exports/Warehouse Reports", "Exports/Transfer Reports"].forEach(storagePath_);
  var next = StorvexWarehouse.migrate(d);
  StorvexWarehouse.validate(next);
  next.products.forEach(function(p) {
    if (StorvexCore.stock(d, p.id) !== StorvexCore.stock(next, p.id) || JSON.stringify(StorvexCore.valuation(d, p.id)) !== JSON.stringify(StorvexCore.valuation(next, p.id))) throw Error("Migration stock/value mismatch");
  });
  next.revision++;
  next.warehouseMigration = { backupId: f.getId(), at: (/* @__PURE__ */ new Date()).toISOString() };
  var row = snapshot_(ss, next, "migration-v120-v130");
  return { data: next, row };
}
function setupWarehouseV13() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID")), current = latest_(ss);
    if (current.data.warehouseSchema === 13) return "ALREADY_APPLIED";
    setupWarehouseV13_(ss, current);
    return "APPLIED";
  });
}

(function(g) {
  const C = g.StorvexCore, W = g.StorvexWarehouse, base = C.action, validate = C.validateState, clone = (x) => JSON.parse(JSON.stringify(x));
  const id = () => typeof Utilities !== "undefined" ? Utilities.getUuid() : crypto.randomUUID(), fail = (m) => {
    throw Error(m);
  }, money = C.amount;
  function day(t) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(t))) return String(t);
    const n = Date.parse(t);
    return Number.isFinite(n) ? new Date(n + 252e5).toISOString().slice(0, 10) : "";
  }
  function migrate(source) {
    const d = clone(source);
    if (d.commercialSchema !== 14) Object.assign(d, { commercialSchema: 14, commercialOrders: [], commercialPayments: [], commercialReturns: [], commercialPrices: [], commercialPartners: [], commercialSettings: {} });
    d.commercialExpenses = d.commercialExpenses || [];
    return d;
  }
  function due(d, o) {
    return o.recognized - o.credited - (d.commercialPayments || []).filter((p) => p.orderId === o.id).reduce((s, p) => s + p.amount, 0);
  }
  function exposure(d, partner) {
    return (d.commercialOrders || []).filter((o) => o.kind === "SALE" && o.partnerId === partner && o.status !== "CANCELLED").reduce((n, o) => n + Math.max(0, o.lines.reduce((v, l) => v + l.quantity * l.price, 0) - o.credited - (d.commercialPayments || []).filter((p) => p.orderId === o.id).reduce((v, p) => v + p.amount, 0)), 0);
  }
  function allocation(total, weights) {
    money(total);
    if (!weights.length || weights.some((x) => !Number.isSafeInteger(x) || x < 0)) fail("Tỷ trọng phân bổ không hợp lệ");
    const sum = weights.reduce((a, b) => a + b, 0);
    if (!sum && total) fail("Không phân bổ được phí trên tổng bằng 0");
    let remaining = total;
    return weights.map((w, i) => {
      const n = i === weights.length - 1 ? remaining : Number(BigInt(total) * BigInt(w) / BigInt(sum || 1));
      remaining -= n;
      return n;
    });
  }
  function action(source, cmd, input = {}, ctx = {}) {
    if (!cmd.startsWith("commercial.")) {
      if (cmd === "document.cancel" && source.documents.some((x) => x.id === (input.value || input).id && x.commercialId)) fail("Dùng nghiệp vụ trả hàng của đơn thương mại");
      return base(source, cmd, input, ctx);
    }
    const d = migrate(source), a = input.value || input, at = ctx.now || (/* @__PURE__ */ new Date()).toISOString(), rid = ctx.requestId || id();
    if (d.audit.some((x) => x.id === rid)) fail("Mã giao dịch đã sử dụng");
    let result;
    const find = () => d.commercialOrders.find((o) => o.id === a.id) || fail("Không tìm thấy đơn");
    function movement(o, lines, kind) {
      let r = base(d, "document.save", { value: { kind, warehouseId: o.warehouseId, partnerId: kind === "IN" === (o.kind === "PURCHASE") ? o.partnerId : "", type: o.kind === "PURCHASE" ? "PURCHASE" : "SALE", note: o.code, lines: lines.map((l) => ({ productId: l.productId, quantity: l.quantity, unitId: "unit-each", unitPrice: Math.floor((l.totalCost ?? l.quantity * l.price) / l.quantity), totalCost: l.totalCost, locationId: l.locationId })) } }, { ...ctx, requestId: id() });
      r = base(r.data, "document.post", { id: r.result.id }, { ...ctx, requestId: id() });
      r.result.commercialId = o.id;
      for (const k of ["documents", "ledger", "audit", "revision"]) d[k] = r.data[k];
      return { doc: r.result, entries: d.ledger.filter((x) => x.docId === r.result.id) };
    }
    function payment(o, n, method) {
      if (!n || n > due(d, o) || !["cash", "bank", "other"].includes(method)) fail("Thanh toán không hợp lệ hoặc vượt công nợ");
      d.commercialPayments.push({ id: id(), orderId: o.id, amount: n, method, at, actor: ctx.actor || "admin" });
    }
    function fulfill(o, items) {
      if (!["CONFIRMED", "PARTIAL"].includes(o.status) || !Array.isArray(items) || !items.length) fail("Không thể giao/nhận hàng");
      const seen = /* @__PURE__ */ new Set(), ls = items.map((x) => {
        const l = o.lines.find((y) => y.id === x.id) || fail("Dòng không tồn tại");
        if (seen.has(l.id)) fail("Dòng trùng");
        seen.add(l.id);
        const q = C.qty(x.quantity);
        if (q > l.quantity - l.fulfilled) fail("Vượt số lượng đặt");
        const freight = o.kind === "PURCHASE" ? q === l.quantity - l.fulfilled ? (l.freightTotal || 0) - (l.freightRecognized || 0) : Math.floor((l.freightTotal || 0) * q / l.quantity) : 0;
        return { ...l, locationId: ctx.advancedWorkflow && x.locationId ? x.locationId : l.locationId, quantity: q, totalCost: o.kind === "PURCHASE" ? money(q * l.price + freight) : void 0, freight };
      });
      const m = movement(o, ls, o.kind === "SALE" ? "OUT" : "IN"), frozen = [];
      for (const x of ls) {
        const l = o.lines.find((y) => y.id === x.id), entry = m.entries.find((y) => y.productId === l.productId);
        if (o.kind === "SALE" && (entry.totalCost == null || entry.unknownCost)) fail("Chưa xác định giá vốn");
        const net = money(x.quantity * l.price), cost = entry.totalCost == null ? null : money(Math.abs(entry.totalCost));
        l.fulfilled += x.quantity;
        l.recognized += net;
        l.cost += cost || 0;
        l.freightRecognized = (l.freightRecognized || 0) + (x.freight || 0);
        o.recognized += net;
        o.cost += cost || 0;
        const lot = { id: id(), quantity: x.quantity, cost, returned: 0, returnedCost: 0, at };
        l.fulfillments = l.fulfillments || [];
        l.fulfillments.push(lot);
        frozen.push({ productId: l.productId, lineId: l.id, quantity: x.quantity, net, cost });
      }
      o.events.push({ docId: m.doc.id, at, lines: frozen });
      o.status = o.lines.every((l) => l.fulfilled === l.quantity) ? "FULFILLED" : "PARTIAL";
    }
    if (cmd === "commercial.partner") {
      if (!["customers", "suppliers"].includes(a.kind)) fail("Loại đối tác sai");
      const r = base(d, "master.save", { kind: a.kind, value: a.partner }, { ...ctx, requestId: id() });
      d[a.kind] = r.data[a.kind];
      d.audit = r.data.audit;
      d.revision = r.data.revision;
      result = { id: r.result.id, code: r.result.code, kind: a.kind, group: C.str(a.group), taxCode: C.str(a.taxCode), bank: C.str(a.bank), creditLimit: money(a.creditLimit || 0), terms: money(a.terms || 0) };
      d.commercialPartners = d.commercialPartners.filter((x) => x.id !== result.id);
      d.commercialPartners.push(result);
    } else if (cmd === "commercial.price") {
      if (!d.products.some((p) => p.id === a.productId)) fail("Sản phẩm không tồn tại");
      if (!["retail", "wholesale", "group"].includes(a.type) || !day(a.from) || a.to && day(a.to) < day(a.from)) fail("Loại giá/ngày hiệu lực sai");
      result = { id: id(), code: "PRICE", productId: a.productId, type: a.type, group: C.str(a.group), price: money(a.price), from: day(a.from), to: day(a.to) || "" };
      d.commercialPrices.push(result);
    } else if (cmd === "commercial.allocate") {
      if (!Array.isArray(a.allocations) || !a.allocations.length) fail("Chọn đơn");
      const seen = /* @__PURE__ */ new Set();
      let partner, kind, total = 0;
      for (const x of a.allocations) {
        if (seen.has(x.id)) fail("Trùng đơn");
        seen.add(x.id);
        const o = d.commercialOrders.find((y) => y.id === x.id) || fail("Không tìm thấy đơn");
        if (partner && (partner !== o.partnerId || kind !== o.kind)) fail("Phải cùng đối tác và loại đơn");
        partner = o.partnerId;
        kind = o.kind;
        payment(o, money(x.amount), a.method);
        total += x.amount;
      }
      result = { id: rid, code: "PAYMENT", amount: money(total) };
    } else if (cmd === "commercial.order" || cmd === "commercial.pos") {
      const kind = cmd === "commercial.pos" ? "SALE" : a.kind;
      if (!["SALE", "PURCHASE"].includes(kind)) fail("Loại đơn sai");
      const partner = d[kind === "SALE" ? "customers" : "suppliers"].find((p) => p.id === a.partnerId && p.active);
      if (!partner) fail("Chọn đối tác hoạt động");
      W.warehouse(d, a.warehouseId);
      if (!Array.isArray(a.lines) || !a.lines.length || a.lines.length > 50) fail("Đơn phải có 1–50 dòng");
      const seen = /* @__PURE__ */ new Set();
      const lines = a.lines.map((l) => {
        if (seen.has(l.productId)) fail("Trùng sản phẩm");
        seen.add(l.productId);
        if (!d.products.some((p) => p.id === l.productId && p.active)) fail("Sản phẩm không hợp lệ");
        W.location(d, a.warehouseId, l.locationId);
        const quantity = C.qty(l.quantity), price = money(l.price), discount = money(l.discount || 0);
        if (discount > price) fail("Chiết khấu vượt giá");
        money(quantity * (price - discount));
        return { id: id(), productId: l.productId, locationId: l.locationId, quantity, price: price - discount, originalPrice: price, fulfilled: 0, returned: 0, recognized: 0, cost: 0, returnCost: 0, fulfillments: [] };
      });
      result = { id: id(), code: (kind === "SALE" ? "SO" : "PO") + "-" + String(d.commercialOrders.length + 1).padStart(7, "0"), kind, partnerId: partner.id, warehouseId: a.warehouseId, lines, status: "CONFIRMED", createdAt: at, dueDate: a.dueDate ? day(a.dueDate) : "", recognized: 0, credited: 0, cost: 0, returnCost: 0, events: [], createdBy: ctx.actor || "admin" };
      const extra = money(a.freight || 0);
      if (kind === "PURCHASE" && extra) {
        const shares = allocation(extra, lines.map((l) => money(l.quantity * l.price)));
        lines.forEach((l, i) => l.freightTotal = shares[i]);
        result.freight = extra;
        if (a.freightPaid) {
          if (!["cash", "bank", "other"].includes(a.freightMethod || "cash")) fail("Phương thức phí vận chuyển sai");
          d.commercialExpenses.push({ id: id(), orderId: result.id, type: "FREIGHT", amount: extra, method: a.freightMethod || "cash", at });
        }
      }
      if (kind === "SALE") {
        const meta = d.commercialPartners.find((x) => x.id === partner.id), amount = lines.reduce((v, l) => v + money(l.quantity * l.price), 0);
        if (meta?.creditLimit && exposure(d, partner.id) + amount > meta.creditLimit) fail("Vượt hạn mức tín dụng kể cả các đơn đang giữ chỗ");
      }
      d.commercialOrders.push(result);
      if (cmd === "commercial.pos") {
        fulfill(result, lines.map((l) => ({ id: l.id, quantity: l.quantity })));
        if (a.paid) payment(result, money(a.paid), a.method || "cash");
      }
    } else if (cmd === "commercial.fulfill") {
      result = find();
      fulfill(result, a.lines);
    } else if (cmd === "commercial.payment") {
      result = find();
      payment(result, money(a.amount), a.method);
    } else if (cmd === "commercial.cancel") {
      result = find();
      if (result.status === "CANCELLED" || result.lines.some((l) => l.fulfilled)) fail("Chỉ hủy đơn chưa giao");
      result.status = "CANCELLED";
      result.cancelledAt = at;
    } else if (cmd === "commercial.return") {
      result = find();
      const l = result.lines.find((x) => x.id === a.lineId) || fail("Dòng không tồn tại"), q = C.qty(a.quantity);
      if (q > l.fulfilled - l.returned) fail("Vượt số lượng có thể trả");
      let need = q, cost = 0;
      if (l.fulfillments?.length) {
        for (const lot of l.fulfillments) {
          if (!need) break;
          const remain = lot.quantity - lot.returned, take = Math.min(remain, need);
          if (!take) continue;
          if (lot.cost == null) fail("Giá vốn lịch sử chưa xác định");
          const share = take === remain ? lot.cost - lot.returnedCost : Math.round(lot.cost * take / lot.quantity);
          lot.returned += take;
          lot.returnedCost += share;
          cost += share;
          need -= take;
        }
      } else {
        cost = q === l.fulfilled - l.returned ? l.cost - l.returnCost : Math.round(l.cost * q / l.fulfilled);
        need = 0;
      }
      if (need) fail("Thiếu dữ liệu giá vốn gốc");
      const amount = money(q * l.price), m = movement(result, [{ ...l, locationId:ctx.advancedWorkflow&&a.locationId?a.locationId:l.locationId, quantity: q, totalCost: cost, price: Math.floor(cost / q) }], result.kind === "SALE" ? "IN" : "OUT");
      l.returned += q;
      l.returnCost += cost;
      result.credited += amount;
      result.returnCost += cost;
      d.commercialReturns.push({ id: id(), orderId: result.id, lineId: l.id, quantity: q, amount, cost, docId: m.doc.id, at });
    } else if (cmd === "commercial.refund") {
      result = find();
      const n = money(a.amount);
      if (!["cash", "bank", "other"].includes(a.method) || !n || due(d, result) >= 0 || n > -due(d, result)) fail("Khoản hoàn tiền không hợp lệ");
      d.commercialPayments.push({ id: id(), orderId: result.id, amount: -n, method: a.method, at });
    } else fail("Lệnh không hợp lệ");
    d.audit.push({ id: rid, at, actor: ctx.actor || "admin", action: cmd, target: result.id, summary: result.code, fingerprint: ctx.fingerprint || "" });
    d.revision++;
    validate(d);
    return { data: d, result };
  }
  function report(source, f = {}) {
    const d = migrate(source), inRange = (t) => (!f.from || day(t) >= f.from) && (!f.to || day(t) <= f.to), before = (t) => !!f.from && day(t) < f.from, asOf = (t) => !f.to || day(t) <= f.to, rows = [], cash = [], debts = [], issues = [];
    for (const o of d.commercialOrders.filter((x) => (!f.warehouseId || x.warehouseId === f.warehouseId) && (!f.partnerId || x.partnerId === f.partnerId) && asOf(x.createdAt))) {
      let recognized = 0, credited = 0, paid = 0, opening = 0, unavailable = false;
      for (const ev of o.events || []) {
        if (!asOf(ev.at)) continue;
        const doc = d.documents.find((x) => x.id === ev.docId);
        let frozen = ev.lines;
        if (!frozen) {
          if (!doc) {
            issues.push({ code: o.code, message: "Thiếu chứng từ lịch sử " + ev.docId });
            unavailable = true;
            continue;
          }
          frozen = doc.lines.map((l) => {
            const ol = o.lines.find((x) => x.productId === l.productId), entries = d.ledger.filter((x) => x.docId === doc.id && x.productId === l.productId);
            return { productId: l.productId, quantity: l.quantity * (l.ratio || 1), net: ol ? l.quantity * (l.ratio || 1) * ol.price : null, cost: entries.length && !entries.some((x) => x.totalCost === null || x.unknownCost) ? Math.abs(entries.reduce((n, x) => n + x.totalCost, 0)) : null };
          });
        }
        for (const l of frozen) {
          if (l.net === null) unavailable = true;
          recognized += l.net || 0;
          if (before(ev.at)) opening += l.net || 0;
          if (inRange(ev.at) && (!f.productId || f.productId === l.productId)) rows.push({ ...l, date: ev.at, code: o.code, orderId: o.id, kind: o.kind, partnerId: o.partnerId, warehouseId: o.warehouseId });
        }
      }
      for (const r of d.commercialReturns.filter((x) => x.orderId === o.id && asOf(x.at))) {
        credited += r.amount;
        if (before(r.at)) opening -= r.amount;
        const l = o.lines.find((x) => x.id === r.lineId);
        if (inRange(r.at) && l && (!f.productId || f.productId === l.productId)) rows.push({ date: r.at, code: o.code, orderId: o.id, kind: o.kind, partnerId: o.partnerId, warehouseId: o.warehouseId, productId: l.productId, quantity: -r.quantity, net: -r.amount, cost: r.cost == null ? null : -r.cost });
      }
      for (const p of d.commercialPayments.filter((x) => x.orderId === o.id && asOf(x.at))) {
        if (p.amount === null) unavailable = true;
        paid += p.amount || 0;
        if (before(p.at)) opening -= p.amount;
        if (inRange(p.at)) cash.push({ date: p.at, code: o.code, partnerId: o.partnerId, warehouseId: o.warehouseId, method: p.method, amount: p.amount === null ? null : p.amount * (o.kind === "SALE" ? 1 : -1) });
      }
      debts.push({ code: o.code, orderId: o.id, partnerId: o.partnerId, kind: o.kind, dueDate: o.dueDate, opening: unavailable ? null : opening, recognized: unavailable ? null : recognized, credited: unavailable ? null : credited, paid: unavailable ? null : paid, balance: unavailable ? null : recognized - credited - paid });
      for (const x of d.commercialExpenses.filter((x2) => x2.orderId === o.id && inRange(x2.at))) cash.push({ date: x.at, code: o.code, partnerId: "", warehouseId: o.warehouseId, method: x.method, amount: -x.amount, type: x.type });
    }
    const sales = rows.filter((x) => x.kind === "SALE");
    return { rows, cash, debts, issues, revenue: sales.some((x) => x.net === null) ? null : sales.reduce((n, x) => n + x.net, 0), cogs: sales.some((x) => x.cost === null) ? null : sales.reduce((n, x) => n + x.cost, 0) };
  }
  function priceFor(d, pid, type = "retail", group = "", date = day((/* @__PURE__ */ new Date()).toISOString())) {
    const p = (d.commercialPrices || []).filter((x) => x.productId === pid && x.type === type && (type !== "group" || x.group === group) && x.from <= date && (!x.to || x.to >= date)).sort((a, b) => b.from.localeCompare(a.from))[0];
    return p?.price ?? d.products.find((x) => x.id === pid)?.salePrice ?? 0;
  }
  C.action = action;
  g.StorvexCommercial = { migrate, due, action, report, priceFor, day, allocation, exposure };
})(globalThis);

function setupCommercialV14_(ss, current) {
  if (current.data.commercialSchema === 14) return current;
  if (current.data.warehouseSchema !== 13) throw Error("Cần migration V1.3 trước");
  var d = current.data, payload = JSON.stringify({ version: "1.3.0", data: d, media: storageMedia_(ss), settings: storageSettings_(ss), extensions: bcBackupExtra_(ss), backupHistory: storageRows_(ss, "BackupV11"), restoreHistory: storageRows_(ss, "RestoreV11") });
  var f = storagePath_("Backups/Pre-Migration").createFile("Storvex-pre-v140-" + Date.now() + ".json", JSON.stringify({ payload, checksum: storageHash_(payload) }), MimeType.PLAIN_TEXT);
  ["Media/Purchase Documents", "Media/Sales Documents", "Media/Payment Documents", "Exports/Business Reports", "Exports/Debt Statements"].forEach(storagePath_);
  var next = StorvexCommercial.migrate(d);
  next.revision++;
  next.commercialMigration = { backupId: f.getId(), at: (/* @__PURE__ */ new Date()).toISOString() };
  return { data: next, row: snapshot_(ss, next, "migration-v130-v140") };
}
function setupCommercialV14() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID"));
    return setupCommercialV14_(ss, latest_(ss)).data.commercialSchema;
  });
}

(function(g) {
  const C = g.StorvexCore, M = g.StorvexCommercial, W = g.StorvexWarehouse, day = M.day, add = (s, n) => new Date(Date.parse(s + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const sum = (a, f) => a.some((x) => f(x) == null) ? null : a.reduce((n, x) => n + f(x), 0), safe = (a, b) => a == null || b == null ? null : a - b;
  function migrate(d) {
    return { ...M.migrate(d), analyticsSchema: 15 };
  }
  function group(rows, key) {
    const m = /* @__PURE__ */ new Map();
    for (const r of rows) {
      const k = r[key] || "unknown";
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(r);
    }
    return [...m].map(([id, rs]) => {
      const net = sum(rs, (x) => x.net), cost = sum(rs, (x) => x.cost);
      return { id, net, cost, quantity: sum(rs, (x) => x.quantity), profit: safe(net, cost) };
    }).sort((a, b) => (b.net || 0) - (a.net || 0));
  }
  function asOf(d, to, warehouseId = "") {
    return { ...d, ledger: d.ledger.filter((x) => (!to || day(x.createdAt || x.at) <= to) && (!warehouseId || W.whid(x) === warehouseId)) };
  }
  function fifo(d, to, warehouseId = "") {
    const bins = /* @__PURE__ */ new Map(), transit = /* @__PURE__ */ new Map();
    for (const l of [...d.ledger].filter((x) => !to || day(x.createdAt || x.at) <= to).sort((a, b) => String(a.createdAt || a.at).localeCompare(String(b.createdAt || b.at)))) {
      const key = W.whid(l) + ":" + l.productId, q = l.quantity;
      if (!bins.has(key)) bins.set(key, []);
      const lots = bins.get(key);
      if (q > 0) {
        let remaining = q, carry = l.transferId ? transit.get(l.transferId + ":" + l.productId) || [] : [];
        while (remaining && carry.length) {
          const lot = carry[0], take = Math.min(remaining, lot.quantity);
          lots.push({ quantity: take, date: lot.date });
          remaining -= take;
          lot.quantity -= take;
          if (!lot.quantity) carry.shift();
        }
        if (remaining) lots.push({ quantity: remaining, date: day(l.createdAt || l.at) });
      } else {
        let remaining = -q, removed = [];
        while (remaining && lots.length) {
          const lot = lots[0], take = Math.min(remaining, lot.quantity);
          removed.push({ quantity: take, date: lot.date });
          remaining -= take;
          lot.quantity -= take;
          if (!lot.quantity) lots.shift();
        }
        if (l.transferId) {
          const k = l.transferId + ":" + l.productId;
          transit.set(k, (transit.get(k) || []).concat(removed));
        }
      }
    }
    const result = [];
    for (const [key, lots] of bins) {
      const split = key.indexOf(":"), wh = key.slice(0, split), pid = key.slice(split + 1);
      if (warehouseId && wh !== warehouseId) continue;
      for (const lot of lots) if (lot.quantity > 0) {
        const age = Math.max(0, Math.floor((Date.parse(to) - Date.parse(lot.date)) / 864e5));
        result.push({ warehouseId: wh, productId: pid, receivedDate: lot.date, quantity: lot.quantity, ageDays: age, bucket: age <= 30 ? "0–30" : age <= 60 ? "31–60" : age <= 90 ? "61–90" : "90+" });
      }
    }
    return result;
  }
  function analyze(source, f = {}) {
    const d = migrate(source), to = f.to || day((/* @__PURE__ */ new Date()).toISOString()), from = f.from || add(to, -29);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw Error("Khoảng ngày không hợp lệ");
    const days = Math.floor((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
    if (days > 3660) throw Error("Khoảng báo cáo tối đa 10 năm");
    const r = M.report(d, { ...f, from, to }), sales = r.rows.filter((x) => x.kind === "SALE"), purchases = r.rows.filter((x) => x.kind === "PURCHASE"), end = asOf(d, to, f.warehouseId), opening = asOf(d, add(from, -1), f.warehouseId), byProduct = group(sales, "productId"), lookup = new Map(byProduct.map((x) => [x.id, x])), aging = fifo(d, to, f.warehouseId), first = /* @__PURE__ */ new Map(), last = /* @__PURE__ */ new Map();
    for (const l of end.ledger) {
      const t = day(l.createdAt || l.at);
      if (!first.has(l.productId) || t < first.get(l.productId)) first.set(l.productId, t);
      if (t > (last.get(l.productId) || "")) last.set(l.productId, t);
    }
    let cumulative = 0;
    const positive = byProduct.reduce((n, x) => n + Math.max(0, x.net || 0), 0);
    for (const x of byProduct) {
      x.abc = positive === 0 ? "N/A" : cumulative / positive < 0.8 ? "A" : cumulative / positive < 0.95 ? "B" : "C";
      cumulative += Math.max(0, x.net || 0);
    }
    const daily = /* @__PURE__ */ new Map();
    for (const x of sales) {
      if (!daily.has(x.productId)) daily.set(x.productId, /* @__PURE__ */ new Map());
      const m = daily.get(x.productId), t = day(x.date);
      m.set(t, (m.get(t) || 0) + x.quantity);
    }
    const stockout = [], inventory = d.products.filter((p) => !f.productId || p.id === f.productId).map((p) => {
      const quantity = C.stock(end, p.id), v = C.valuation(end, p.id), ov = C.valuation(opening, p.id), per = daily.get(p.id) || /* @__PURE__ */ new Map(), values = Array.from({ length: days }, (_, i) => Math.max(0, per.get(add(from, i)) || 0)), mean = values.reduce((n, x) => n + x, 0) / days, std = Math.sqrt(values.reduce((n, x) => n + (x - mean) ** 2, 0) / days), cv = mean ? std / mean : null;
      let level = values[0] || 0, trend2 = 0;
      for (const x of values.slice(1)) {
        const old = level;
        level = 0.3 * x + 0.7 * (level + trend2);
        trend2 = 0.1 * (level - old) + 0.9 * trend2;
      }
      const forecast30 = Math.max(0, Math.ceil(30 * level + 465 * trend2)), lead = Math.max(1, Number(f.leadDays) || 14), safety = Math.ceil(1.65 * std * Math.sqrt(lead));
      let balance = C.stock(opening, p.id), outDays = 0, observed = 0;
      const moves = /* @__PURE__ */ new Map();
      for (const l of end.ledger.filter((x) => x.productId === p.id && day(x.createdAt || x.at) >= from)) {
        const t = day(l.createdAt || l.at);
        moves.set(t, (moves.get(t) || 0) + l.quantity);
      }
      for (let i = 0; i < days; i++) {
        const t = add(from, i);
        balance += moves.get(t) || 0;
        if (first.has(p.id) && t >= first.get(p.id)) {
          observed++;
          if (balance <= 0) outDays++;
        }
      }
      stockout.push({ productId: p.id, name: p.name, observedDays: observed, stockoutDays: observed ? outDays : null, stockoutRate: observed ? outDays / observed : null });
      const cogs = lookup.has(p.id) ? lookup.get(p.id).cost : 0, avg = v.value == null || ov.value == null ? null : (v.value + ov.value) / 2, turnover = avg > 0 && cogs != null ? cogs / avg : null;
      return { id: p.id, name: p.name, quantity, value: v.unknown ? null : v.value, openingQuantity: C.stock(opening, p.id), openingValue: ov.unknown ? null : ov.value, lastMovement: last.get(p.id) || null, inactiveDays: last.has(p.id) ? Math.max(0, Math.floor((Date.parse(to) - Date.parse(last.get(p.id))) / 864e5)) : null, dailyDemand: mean, demandStd: std, coefficient: cv, xyz: cv == null ? "N/A" : cv <= 0.5 ? "X" : cv <= 1 ? "Y" : "Z", forecast30, safetyStock: safety, reorder: Math.max(0, Math.ceil(mean * lead + safety + (p.min || 0) - quantity)), stockout: quantity <= 0, abc: lookup.get(p.id)?.abc || "N/A", turnover, inventoryDays: turnover > 0 ? days / turnover : null };
    });
    const debts = r.debts.map((x) => ({ ...x, overdueDays: x.dueDate && x.balance > 0 ? Math.max(0, Math.floor((Date.parse(to) - Date.parse(x.dueDate)) / 864e5)) : 0 })), profit = safe(r.revenue, r.cogs), trend = group(sales.map((x) => ({ ...x, month: day(x.date).slice(0, 7) })), "month").sort((a, b) => a.id.localeCompare(b.id));
    const reports = { inventory, products: byProduct, customers: group(sales, "partnerId"), suppliers: group(purchases, "partnerId"), warehouses: group(sales, "warehouseId"), debts, trend, rows: r.rows, cash: r.cash, aging, turnover: inventory.map((x) => ({ id: x.id, name: x.name, turnover: x.turnover, inventoryDays: x.inventoryDays })), stockout, forecast: inventory.map((x) => ({ id: x.id, name: x.name, dailyDemand: x.dailyDemand, forecast30: x.forecast30, safetyStock: x.safetyStock, reorder: x.reorder, xyz: x.xyz })) };
    const commercialVisible = !d.access || d.access.grants.some((x) => (x.resource === "commercial" || x.resource === "*") && (x.actions.includes("read") || x.actions.includes("*")));
    if (!commercialVisible) {
      inventory.forEach((x) => {
        ["dailyDemand", "demandStd", "coefficient", "forecast30", "safetyStock", "reorder", "turnover", "inventoryDays"].forEach((k) => x[k] = null);
        x.abc = "N/A";
        x.xyz = "N/A";
      });
      reports.forecast = [];
      reports.turnover = [];
    }
    const previousFrom = add(from, -days), previousTo = add(from, -1), previous = M.report(d, { ...f, from: previousFrom, to: previousTo });
    reports.comparison = [{ metric: "Doanh thu", current: r.revenue, previous: previous.revenue, change: safe(r.revenue, previous.revenue) }, { metric: "Giá vốn", current: r.cogs, previous: previous.cogs, change: safe(r.cogs, previous.cogs) }, { metric: "Lợi nhuận", current: profit, previous: safe(previous.revenue, previous.cogs), change: safe(profit, safe(previous.revenue, previous.cogs)) }];
    return { from, to, revenue: r.revenue, cogs: r.cogs, profit, margin: r.revenue > 0 && profit != null ? profit / r.revenue : null, purchase: sum(purchases, (x) => x.net), cashIn: sum(r.cash, (x) => x.amount == null ? null : Math.max(0, x.amount)), cashOut: sum(r.cash, (x) => x.amount == null ? null : Math.max(0, -x.amount)), receivable: sum(debts.filter((x) => x.kind === "SALE"), (x) => x.balance == null ? null : Math.max(0, x.balance)), payable: sum(debts.filter((x) => x.kind === "PURCHASE"), (x) => x.balance == null ? null : Math.max(0, x.balance)), inventoryValue: sum(inventory, (x) => x.value), issues: r.issues, ...reports };
  }
  function buildReport(d, config = {}) {
    const a = analyze(d, config), rows = a[config.type || "inventory"];
    if (!Array.isArray(rows)) throw Error("Loại báo cáo không hợp lệ");
    const fields = new Set(rows.flatMap(Object.keys)), columns = config.columns?.length ? config.columns : [...fields];
    if (columns.some((k) => !fields.has(k)) && rows.length) throw Error("Cột báo cáo không hợp lệ");
    let filtered = rows.filter((r) => (config.filters || []).every((f) => {
      if (!fields.has(f.field)) throw Error("Trường lọc không hợp lệ");
      const v = r[f.field];
      return f.op === "eq" ? String(v) === String(f.value) : f.op === "gte" ? v != null && Number(v) >= Number(f.value) : f.op === "lte" ? v != null && Number(v) <= Number(f.value) : f.op === "contains" ? String(v ?? "").toLocaleLowerCase("vi").includes(String(f.value).toLocaleLowerCase("vi")) : false;
    }));
    if (config.sort && fields.has(config.sort.field)) {
      const dir = config.sort.desc ? -1 : 1, k = config.sort.field;
      filtered.sort((a2, b) => dir * (typeof a2[k] === "number" && typeof b[k] === "number" ? a2[k] - b[k] : String(a2[k] ?? "").localeCompare(String(b[k] ?? ""), "vi")));
    }
    return { columns, rows: filtered.map((r) => Object.fromEntries(columns.map((k) => [k, r[k] ?? null]))), total: filtered.length };
  }
  g.StorvexAnalytics = { migrate, analyze, asOf, fifo, buildReport, day, add };
})(globalThis);

function setupAnalyticsV15() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID")), current = latest_(ss);
    if (current.data.analyticsSchema === 15) return { status: "ALREADY_APPLIED" };
    if (current.data.commercialSchema !== 14) throw Error("Run setupCommercialV14 first");
    var payload = JSON.stringify({ version: "1.4.0", data: current.data, media: storageMedia_(ss), settings: storageSettings_(ss), extensions: bcBackupExtra_(ss), backupHistory: storageRows_(ss, "BackupV11"), restoreHistory: storageRows_(ss, "RestoreV11") });
    var f = storagePath_("Backups/Pre-Migration").createFile("Storvex-pre-v150-" + Date.now() + ".json", JSON.stringify({ payload, checksum: storageHash_(payload) }), MimeType.PLAIN_TEXT);
    storagePath_("Exports/Analytics");
    var next = StorvexAnalytics.migrate(current.data);
    StorvexCore.validateState(next);
    next.revision++;
    snapshot_(ss, next, "migration-v140-v150");
    return { status: "APPLIED", backupId: f.getId() };
  });
}

(function(g) {
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const resources = ["products", "categories", "units", "suppliers", "customers", "receipts", "issues", "inventory", "warehouses", "transfers", "commercial", "barcode", "stocktake", "files", "reports", "audit", "settings", "security", "cost", "salePrice", "contacts", "export"];
  const actions = ["read", "create", "update", "delete", "post", "cancel", "approve", "manage"];
  const scopes = ["all", "own", "assigned", "department", "team"];
  const WH = "warehouse-default";
  const policyCache = /* @__PURE__ */ new WeakMap();
  const defaults = () => [
    { id: "super", name: "Quản trị tối cao", system: true, grants: [{ resource: "*", actions: ["*"], scope: "all" }] },
    { id: "administrator", name: "Quản trị hệ thống", system: true, grants: [{ resource: "*", actions: ["*"], scope: "all" }] },
    { id: "manager", name: "Quản lý kho", system: true, grants: resources.filter((r) => !["security", "settings"].includes(r)).map((resource) => ({ resource, actions: ["*"], scope: "all" })) },
    { id: "operator", name: "Nhân viên kho", system: true, grants: ["products", "categories", "units", "warehouses", "inventory", "barcode", "reports"].map((resource) => ({ resource, actions: ["read"], scope: "all" })).concat(["receipts", "issues"].map((resource) => ({ resource, actions: ["read", "create", "update"], scope: "own" }))) },
    { id: "accountant", name: "Kế toán", system: true, grants: ["products", "categories", "units", "suppliers", "customers", "inventory", "warehouses", "receipts", "issues", "commercial", "reports", "cost", "salePrice", "contacts", "export"].map((resource) => ({ resource, actions: ["read"], scope: "all" })).concat([{ resource: "commercial", actions: ["create", "update"], scope: "all" }]) },
    { id: "viewer", name: "Chỉ xem", system: true, grants: ["products", "categories", "units", "warehouses", "inventory", "reports", "receipts", "issues"].map((resource) => ({ resource, actions: ["read"], scope: "all" })) }
  ];
  function publicUser(u) {
    return { id: u.id, username: u.username, name: u.name, email: u.email || "", active: u.active !== false, roleIds: u.roleIds || [], warehouseIds: u.warehouseIds || [], departmentId: u.departmentId || "", groupIds: u.groupIds || [], mustChange: !!u.mustChange, mfa: !!u.mfa, version: u.version || 0 };
  }
  function grants(u, s, now = Date.now()) {
    const ids = new Set(u.roleIds || []);
    for (const group of s.groups || []) if ((u.groupIds || []).includes(group.id) && group.active !== false) {
      for (const id of group.roleIds || []) if (id !== "super") ids.add(id);
    }
    let result = (s.roles || []).filter((r) => ids.has(r.id) && r.active !== false).flatMap((r) => r.grants || []);
    for (const d of s.delegations || []) if (d.to === u.id && d.active !== false && Date.parse(d.fromAt) <= now && Date.parse(d.until) > now) {
      const owner = (s.users || []).find((x) => x.id === d.from && x.active !== false);
      if (owner) {
        const own = (s.roles || []).filter((r) => (owner.roleIds || []).includes(r.id) && r.active !== false).flatMap((r) => r.grants || []);
        for (const grant of d.grants || []) if (!["*", "security", "settings"].includes(grant.resource) && own.some((x) => matchGrant(x, grant.resource, "read") && x.scope === "all" && (x.actions.includes("*") || grant.actions.every((a) => x.actions.includes(a))))) result.push({ ...grant, warehouseIds: (d.warehouseIds || []).filter((w) => (owner.warehouseIds || []).includes("*") || (owner.warehouseIds || []).includes(w)) });
      }
    }
    return result;
  }
  const matchGrant = (r, resource, action) => (r.resource === "*" || r.resource === resource) && (r.actions.includes("*") || r.actions.includes(action));
  function indexedGrants(u, s, resource, action) {
    let cache = policyCache.get(s);
    if (!cache) {
      cache = /* @__PURE__ */ new Map();
      policyCache.set(s, cache);
    }
    const now = Date.now();
    let entry = cache.get(u.id);
    if (!entry || entry.user !== u || entry.until <= now) {
      const index = /* @__PURE__ */ new Map();
      for (const grant of grants(u, s, now)) for (const a of grant.actions) {
        const key = grant.resource + ":" + a;
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(grant);
      }
      const transitions = (s.delegations || []).flatMap((d) => [Date.parse(d.fromAt), Date.parse(d.until)]).filter((t) => t > now);
      entry = { user: u, index, until: Math.min(now + 6e4, ...transitions) };
      cache.set(u.id, entry);
    }
    return [...entry.index.get(resource + ":" + action) || [], ...entry.index.get(resource + ":*") || [], ...entry.index.get("*:" + action) || [], ...entry.index.get("*:*") || []];
  }
  function warehouse(u, id) {
    return (u.warehouseIds || []).includes("*") || (u.warehouseIds || []).includes(id || WH);
  }
  function owns(u, r, scope) {
    if (scope === "all") return true;
    if (!r) return false;
    if (scope === "own") return r.createdBy ? r.createdBy === u.id : r.actor === u.id;
    if (scope === "assigned") return (r.assignedTo || []).includes(u.id);
    if (scope === "department") return !!u.departmentId && r.departmentId === u.departmentId;
    return (u.groupIds || []).some((id) => (r.groupIds || []).includes(id));
  }
  function can(u, s, resource, action, record, wh) {
    if (!u || u.active === false) return false;
    if (["security", "settings"].includes(resource) && action === "manage" && !(u.warehouseIds || []).includes("*")) return false;
    if (record?.approvalWarehouseIds?.some((id) => !warehouse(u, id))) return false;
    const w = wh || record?.warehouseId;
    if (w && !warehouse(u, w)) return false;
    return indexedGrants(u, s, resource, action).some((r) => (!r.warehouseIds || r.warehouseIds.includes("*") || !!w && r.warehouseIds.includes(w)) && owns(u, record, r.scope || "all"));
  }
  function validateRole(r) {
    if (!r || typeof r.name !== "string" || !r.name.trim() || r.name.length > 100 || !Array.isArray(r.grants) || r.grants.length > 2e3) throw Error("Vai trò không hợp lệ.");
    for (const x of r.grants) if (!resources.includes(x.resource) && x.resource !== "*" || !Array.isArray(x.actions) || !x.actions.length || !x.actions.every((a) => actions.includes(a) || a === "*") || !scopes.includes(x.scope) || x.warehouseIds && (!Array.isArray(x.warehouseIds) || x.warehouseIds.some((w) => typeof w !== "string"))) throw Error("Quyền không hợp lệ.");
  }
  const resourceFor = (r) => r.approvalResource || (r.kind === "IN" ? "receipts" : "issues");
  function enriched(s, kind, r) {
    return { ...r, ...(s.recordAccess || []).find((x) => !x.deleted && x.id === kind + ":" + r.id) };
  }
  function visible(u, s, resource, r) {
    return can(u, s, resource, "read", enriched(s, resource, r));
  }
  function project(d, u, s) {
    const out = { schema: d.schema, revision: d.revision, warehouseSchema: d.warehouseSchema, commercialSchema: d.commercialSchema, analyticsSchema: d.analyticsSchema, settings: { currency: "VND", lowDays: d.settings?.lowDays || 90 } };
    const rows = (k, r = k) => out[k] = (d[k] || []).filter((x) => visible(u, s, r, x)).map(copy);
    rows("products");
    rows("categories");
    rows("units");
    rows("suppliers");
    rows("customers");
    rows("warehouses");
    out.warehouses = out.warehouses.filter((x) => warehouse(u, x.id));
    out.locations = (d.locations || []).filter((x) => warehouse(u, x.warehouseId) && can(u, s, "warehouses", "read", x)).map(copy);
    out.documents = (d.documents || []).filter((x) => warehouse(u, x.warehouseId || WH) && visible(u, s, resourceFor(x), x)).map(copy);
    out.ledger = (d.ledger || []).filter((x) => can(u, s, "inventory", "read", x, x.warehouseId || WH)).map(copy);
    out.transfers = (d.transfers || []).filter((x) => warehouse(u, x.source) && warehouse(u, x.destination) && visible(u, s, "transfers", x)).map(copy);
    out.warehouseLimits = (d.warehouseLimits || []).filter((x) => can(u, s, "inventory", "read", x, x.warehouseId)).map(copy);
    rows("commercialOrders", "commercial");
    const orders = new Set(out.commercialOrders.map((x) => x.id));
    for (const k of ["commercialPayments", "commercialReturns", "commercialExpenses"]) out[k] = (d[k] || []).filter((x) => orders.has(x.orderId)).map(copy);
    out.commercialPrices = can(u, s, "commercial", "read") ? copy(d.commercialPrices || []) : [];
    out.commercialPartners = can(u, s, "commercial", "read") ? copy(d.commercialPartners || []) : [];
    out.commercialSettings = {};
    const targets = new Set([...out.documents, ...out.transfers, ...out.commercialOrders, ...out.products].map((x) => x.id));
    out.audit = can(u, s, "audit", "read") ? (d.audit || []).filter((x) => (u.warehouseIds || []).includes("*") || targets.has(x.target) || x.actor === u.id).map((x) => ({ id: x.id, at: x.at, actor: x.actor, action: x.action, target: x.target, summary: x.summary })) : [];
    const cost = can(u, s, "cost", "read"), price = can(u, s, "salePrice", "read"), contact = can(u, s, "contacts", "read");
    const orderKinds = new Map((d.commercialOrders || []).map((x) => [x.id, x.kind]));
    const costFields = ["unitCost", "totalCost", "cost", "returnCost", "receivedCost", "resolvedCost", "inventoryPrice", "value", "freightTotal", "freightRecognized", "returnedCost"];
    const priceFields = ["price", "unitPrice", "originalPrice", "discount", "recognized", "credited", "freight", "amount", "paid", "net"];
    function redact(x, kind = "", section = "", inheritedWh = "") {
      if (!x || typeof x !== "object") return;
      const type = x.kind || orderKinds.get(x.orderId) || kind, wh = x.warehouseId || inheritedWh, viewCost = wh ? can(u, s, "cost", "read", x, wh) : cost, viewPrice = wh ? can(u, s, "salePrice", "read", x, wh) : price;
      for (const k of Object.keys(x)) {
        const sales = type === "SALE" || type === "OUT" || section === "commercialPrices";
        if (costFields.includes(k) && !viewCost || priceFields.includes(k) && !(sales ? viewPrice : viewCost)) x[k] = null;
        else if (k === "salePrice" && !viewPrice) x[k] = null;
        else if (["bank", "creditLimit"].includes(k) && (!viewCost || !contact)) x[k] = typeof x[k] === "string" ? "" : null;
        else if (!contact && ["phone", "email", "address", "taxCode"].includes(k)) x[k] = "";
        else if (k === "fingerprint" || k === "snapshotRow") delete x[k];
        else redact(x[k], type, section || k, wh);
      }
    }
    for (const k of Object.keys(out)) redact(out[k], "", k);
    const visibleLedger=new Set(out.ledger.map(x=>x.id));
    out.inventoryLotTags=(d.inventoryLotTags||[]).filter(x=>visibleLedger.has(x.ledgerId)).map(copy);
    out.access = { user: publicUser(u), grants: grants(u, s), resources, actions, scopes };
    return out;
  }
  function commandRule(d, cmd, a) {
    const v = a.value || a;
    if (cmd === "list") return { resource: "inventory", action: "read", read: true };
    if (cmd === "master.save" || cmd === "import.master") return { resource: a.kind, action: cmd === "import.master" ? "create" : v.id ? "update" : "create", record: (d[a.kind] || []).find((x) => x.id === v.id), global: true };
    if (cmd.startsWith("document.")) {
      const r = d.documents.find((x) => x.id === v.id) || v;
      return { resource: resourceFor(r), action: cmd === "document.save" ? v.id ? "update" : "create" : cmd.split(".")[1], record: r, wh: r.warehouseId || WH };
    }
    if (cmd.startsWith("warehouse.transfer.")) {
      const r = (d.transfers || []).find((x) => x.id === v.id) || v;
      return { resource: "transfers", action: cmd.endsWith(".save") ? v.id ? "update" : "create" : cmd.endsWith(".cancel") ? "cancel" : "post", record: r, warehouses: [r.source, r.destination] };
    }
    if (cmd === "warehouse.location") {
      const r = (d.locations || []).find((x) => x.id === v.id) || v;
      return { resource: "warehouses", action: v.id ? "update" : "create", record: r, wh: r.warehouseId || v.warehouseId };
    }
    if (cmd === "warehouse.limit") return { resource: "warehouses", action: "update", record: (d.warehouses || []).find((x) => x.id === v.warehouseId), wh: v.warehouseId };
    if (cmd === "warehouse.save") return { resource: "warehouses", action: v.id ? "update" : "create", record: (d.warehouses || []).find((x) => x.id === v.id) || v, global: !v.id, wh: v.id };
    if (cmd.endsWith(".setup") || cmd === "backup") return { resource: "settings", action: "manage", global: true };
    if (cmd.startsWith("commercial.")) {
      const r = (d.commercialOrders || []).find((x) => x.id === v.id) || v;
      return { resource: "commercial", action: ["commercial.order", "commercial.pos"].includes(cmd) ? "create" : "update", record: r, wh: r.warehouseId, global: ["commercial.price", "commercial.partner"].includes(cmd) };
    }
    if (cmd.startsWith("barcode.stocktake.")) return { resource: "stocktake", action: cmd.endsWith(".get") ? "read" : cmd.endsWith(".create") ? "create" : cmd.endsWith(".complete") ? "post" : cmd.endsWith(".cancel") ? "cancel" : "update", record: v, wh: v.warehouseId };
    if (cmd.startsWith("barcode.")) {
      const action = ["barcode.list", "barcode.asset", "barcode.history", "barcode.export"].includes(cmd) ? "read" : ["barcode.generate", "barcode.logo"].includes(cmd) ? "create" : cmd === "barcode.disable" ? "delete" : cmd === "barcode.settings" ? "manage" : cmd === "barcode.save" || cmd === "barcode.template" ? v.id ? "update" : "create" : "update";
      return { resource: "barcode", action, record: v, global: !["barcode.list", "barcode.history", "barcode.export", "barcode.asset"].includes(cmd), read: cmd === "barcode.list" };
    }
    if (cmd.startsWith("storage.")) return { resource: ["storage.list", "storage.file", "storage.upload", "storage.edit"].includes(cmd) ? "files" : "settings", action: ["storage.list", "storage.file"].includes(cmd) ? "read" : ["storage.upload", "storage.edit"].includes(cmd) ? "update" : "manage", global: !["storage.list", "storage.file", "storage.upload", "storage.edit"].includes(cmd), read: cmd === "storage.list" };
    throw Error("Thao tác không hợp lệ.");
  }
  function authorize(d, u, s, cmd, a = {}) {
    const r = commandRule(d, cmd, a);
    if (cmd === "list") return r;
    if (cmd.startsWith("barcode.") && !cmd.startsWith("barcode.stocktake.")) return r;
    if (["storage.file", "storage.edit", "storage.upload"].includes(cmd) || cmd.startsWith("barcode.stocktake.")) return r;
    if (cmd === "storage.list" && grants(u, s).some((g2) => matchGrant(g2, "files", "read"))) return r;
    let rec = r.record && enriched(s, r.resource, r.record);
    if (r.action === "create") rec = { ...rec, createdBy: u.id, actor: u.id, departmentId: u.departmentId, groupIds: u.groupIds };
    if (r.global && !(u.warehouseIds || []).includes("*")) throw Error("Thao tác dùng chung yêu cầu quyền toàn bộ kho.");
    if (!can(u, s, r.resource, r.action, rec, r.wh) || r.warehouses && r.warehouses.some((w) => !w || !warehouse(u, w))) throw Error("Không có quyền thực hiện thao tác này.");
    const v = a.value || a;
    if (cmd === "master.save" && a.kind === "products") {
      if (Object.prototype.hasOwnProperty.call(v, "price") && !can(u, s, "cost", "read")) throw Error("Không có quyền ghi giá vốn.");
      if (Object.prototype.hasOwnProperty.call(v, "salePrice") && !can(u, s, "salePrice", "read")) throw Error("Không có quyền ghi giá bán.");
    }
    if (cmd === "document.save" && v.id && !d.documents.some((x) => x.id === v.id)) throw Error("Phiếu không tồn tại.");
    if (cmd === "master.save" && v.id && !(d[a.kind] || []).some((x) => x.id === v.id)) throw Error("Đối tượng không tồn tại.");
    if (cmd === "warehouse.transfer.save" && [v.source, v.destination].some((w) => !w || !warehouse(u, w))) throw Error("Không có quyền tại kho nguồn hoặc đích.");
    if (cmd === "document.save" && r.record?.warehouseId && v.warehouseId && v.warehouseId !== r.record.warehouseId && !warehouse(u, v.warehouseId)) throw Error("Không có quyền tại kho đích.");
    if (cmd === "commercial.allocate") for (const item of a.allocations || []) {
      const o = (d.commercialOrders || []).find((x) => x.id === item.id);
      if (!o || !can(u, s, "commercial", "update", enriched(s, "commercial", o), o.warehouseId)) throw Error("Đơn phân bổ ngoài phạm vi.");
    }
    if (!can(u, s, cmd === "document.save" && v.kind === "OUT" || cmd === "commercial.pos" || cmd === "commercial.order" && v.kind === "SALE" ? "salePrice" : "cost", "read", r.record, r.wh) && ["master.save", "document.save", "commercial.order", "commercial.pos", "commercial.price", "commercial.partner", "import.master"].includes(cmd)) {
      const sensitive = JSON.stringify(a);
      if (/"(?:price|salePrice|unitPrice|totalCost|unitCost|cost|creditLimit|bank)"\s*:/.test(sensitive)) throw Error("Không có quyền ghi thông tin giá; cần người có quyền giá thực hiện.");
    }
    return r;
  }
  g.StorvexSecurity = { resources, actions, scopes, defaults, publicUser, grants, can, warehouse, visible, enriched, project, authorize, validateRole, commandRule, resourceFor };
})(globalThis);

var SEC_TABLES_ = { users: "UsersV16", roles: "RolesV16", groups: "GroupsV16", departments: "DepartmentsV16", sessions: "SessionsV16", challenges: "ChallengesV16", attempts: "LoginAttemptsV16", delegations: "DelegationsV16", approvals: "ApprovalsV16", recordAccess: "RecordAccessV16", preferences: "PreferencesV16", settings: "SecuritySettingsV16", audit: "SecurityAuditV16", workflows: "WorkflowsV16", requests: "RequestsV16", views: "ReportViewsV16", operations: "OperationsV16", transports: "StateTransfersV16" };
function secTable_(ss, key) {
  var name = SEC_TABLES_[key];
  if (!name) throw Error("Security table invalid");
  var sh = ss.getSheetByName(name);
  if (!sh) throw Error("Chạy setupSecurityV16 trước khi đăng nhập.");
  return sh;
}
function secRows_(ss, key) {
  if (typeof AUTO_KEYS_!=="undefined" && AUTO_KEYS_[key]) return autoRows_(ss,key);
  var sh = secTable_(ss, key), groups = /* @__PURE__ */ Object.create(null), out = /* @__PURE__ */ Object.create(null);
  if (sh.getLastRow() < 2) return [];
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues();
  rows.forEach(function(r, index) {
    var id = r[1];
    if (!groups[id]) groups[id] = { id: r[0], total: Number(r[3]), parts: [], at: 0 };
    groups[id].parts[Number(r[2])] = String(r[4]).slice(1);
    groups[id].at++;
    if (groups[id].at === groups[id].total) {
      var x = JSON.parse(groups[id].parts.join(""));
      Object.defineProperty(x, "_row", { value: index + 2, enumerable: false });
      out[x.id] = x;
      delete groups[id];
    }
  });
  return Object.keys(out).map(function(k) {
    return out[k];
  });
}
function secWrite_(ss, key, obj) {
  if (typeof AUTO_KEYS_!=="undefined" && AUTO_KEYS_[key]) return autoPut_(ss,key,obj);
  var sh = secTable_(ss, key), s = JSON.stringify(obj), rev = Utilities.getUuid(), n = Math.max(1, Math.ceil(s.length / 25e3));
  for (var i = 0; i < n; i++) sh.appendRow([obj.id, rev, i, n, ":" + s.slice(i * 25e3, (i + 1) * 25e3), (/* @__PURE__ */ new Date()).toISOString()]);
  SpreadsheetApp.flush();
  return obj;
}
function secGet_(ss, key, id) {
  if (typeof AUTO_KEYS_!=="undefined" && AUTO_KEYS_[key]) return autoGet_(ss,key,id);
  return secRows_(ss, key).find(function(x) {
    return x.id === id;
  });
}
function secState_(ss) {
  var s = {};
  ["users", "roles", "groups", "departments", "delegations", "recordAccess", "settings"].forEach(function(k) {
    s[k] = secRows_(ss, k);
  });
  return s;
}
function secSafe_(v) {
  if (!v || typeof v !== "object") return v;
  var x = JSON.parse(JSON.stringify(v));
  function clean(o) {
    Object.keys(o).forEach(function(k) {
      if (/password|cipher|secret|digest|csrf|recovery|ticket|hash|pendingMfa/i.test(k)) delete o[k];
      else if (k === "mfa") o[k] = !!o[k];
      else if (o[k] && typeof o[k] === "object") clean(o[k]);
    });
  }
  clean(x);
  return x;
}
function secAudit_(ss, req, user, before, after, status) {
  return secAuditIndexed_(ss, req, user, before, after, status);
}
function setupSecurityV16() {
  return withLock_(function() {
    var p = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.openById(p.getProperty("SPREADSHEET_ID"));
    if (p.getProperty("SECURITY_SCHEMA_V16") === "16") return { status: "ALREADY_APPLIED", backupId: p.getProperty("SECURITY_BACKUP_V16") };
    latest_(ss);
    var backup = p.getProperty("SECURITY_BACKUP_V16");
    if (!backup) {
      var f = ss.copy("Storvex-pre-v160-" + Date.now());
      p.setProperty("SECURITY_BACKUP_V16", f.getId());
      backup = f.getId();
    }
    DriveApp.getFileById(backup).moveTo(DriveApp.getFolderById(p.getProperty("DRIVE_FOLDER_ID")));
    Object.keys(SEC_TABLES_).forEach(function(k) {
      var name = SEC_TABLES_[k], sh = ss.getSheetByName(name) || ss.insertSheet(name);
      if (!sh.getLastRow()) {
        sh.appendRow(["ID", "Revision", "Chunk", "Chunks", "JSON", "At"]);
        sh.setFrozenRows(1);
      }
    });
    StorvexSecurity.defaults().forEach(function(r) {
      if (!secGet_(ss, "roles", r.id)) secWrite_(ss, "roles", Object.assign({ version: 1, active: true }, r));
    });
    if (!secGet_(ss, "settings", "global")) secWrite_(ss, "settings", { id: "global", version: 1, approvalWarehouses: [], sessionHours: 8, requireMfa: false });
    p.setProperty("SECURITY_SCHEMA_V16", "16");
    return { status: "APPLIED", backupId: backup };
  });
}
function secSession_(ss, req, allowMustChange) {
  var session = secGet_(ss, "sessions", req.authDigest || "");
  if (!session || session.revoked || Date.parse(session.expires) <= Date.now()) throw Error("AUTH: Phiên đăng nhập đã hết hạn.");
  var s = secState_(ss), user = s.users.find(function(x) {
    return x.id === session.userId;
  });
  if (!user || user.active === false || session.epoch !== user.epoch) throw Error("AUTH: Tài khoản hoặc phiên không còn hiệu lực.");
  if (req.command !== "auth.session" && !equal_(session.csrf, String(req.csrf || ""))) throw Error("CSRF: Yêu cầu không hợp lệ.");
  if (user.mustChange && !allowMustChange) throw Error("PASSWORD_CHANGE_REQUIRED: Cần đổi mật khẩu tạm trước khi dùng hệ thống.");
  return { user, session, state: s };
}
function secPublicSession_(ctx) {
  return { ok: true, user: StorvexSecurity.publicUser(ctx.user), csrf: ctx.session.csrf, grants: StorvexSecurity.grants(ctx.user, ctx.state), resources: StorvexSecurity.resources, actions: StorvexSecurity.actions, scopes: StorvexSecurity.scopes };
}
function secAuth_(ss, req) {
  var a = req.data || {}, cmd = req.command, now = Date.now();
  if (cmd === "auth.bootstrap") {
    if (secRows_(ss, "users").length) return { ok: true, exists: true };
    if (!a.passwordHash || !/^scrypt:/.test(a.passwordHash)) throw Error("Invalid password material");
    var u = { id: "user-root", username: "admin", name: "Quản trị tối cao", active: true, roleIds: ["super"], warehouseIds: ["*"], groupIds: [], departmentId: "", passwordHash: a.passwordHash, epoch: 1, credentialVersion: 1, version: 1, mustChange: true };
    secAudit_(ss, req, u, null, StorvexSecurity.publicUser(u), "INTENT");
    secWrite_(ss, "users", u);
    secAudit_(ss, req, u, null, StorvexSecurity.publicUser(u));
    return { ok: true };
  }
  if (cmd === "auth.challenge") {
    var username = String(a.username || "").trim().toLowerCase(), keys = ["u:" + signature_(username, PropertiesService.getScriptProperties().getProperty("GAS_SECRET")), "i:" + req.clientIp];
    keys.forEach(function(id) {
      var r = secGet_(ss, "attempts", id);
      if (r && r.until > now && r.count >= (id.indexOf("i:") === 0 ? 100 : 10)) throw Error("RATE: Quá nhiều lần thử. Vui lòng thử sau 15 phút.");
      if (!r || r.until <= now) r = { id, count: 0, until: now + 9e5 };
      r.count++;
      secWrite_(ss, "attempts", r);
    });
    var user = secRows_(ss, "users").find(function(x) {
      return x.username === username && x.active !== false;
    }), ticket = { id: Utilities.getUuid(), userId: user ? user.id : "", credentialVersion: user ? user.credentialVersion : 0, until: now + 6e4, used: false, keys };
    secWrite_(ss, "challenges", ticket);
    return { ok: true, ticket: ticket.id, user: user ? { id: user.id, passwordHash: user.passwordHash, mfa: user.mfa || null, recovery: user.recovery || [], credentialVersion: user.credentialVersion } : null };
  }
  if (cmd === "auth.finish") {
    var ticket = secGet_(ss, "challenges", a.ticket);
    if (!ticket || ticket.used || ticket.until <= now) throw Error("AUTH: Đăng nhập không thành công.");
    ticket.used = true;
    secWrite_(ss, "challenges", ticket);
    var user = secGet_(ss, "users", ticket.userId), valid = a.success && user && user.active !== false && user.credentialVersion === ticket.credentialVersion;
    if (valid && user.mfa) {
      if (a.recoveryDigest) {
        var idx = (user.recovery || []).indexOf(a.recoveryDigest);
        if (idx < 0) valid = false;
        else user.recovery.splice(idx, 1);
      } else if (!Number.isInteger(a.mfaCounter) || a.mfaCounter < Math.floor(now / 3e4) - 1 || a.mfaCounter > Math.floor(now / 3e4) + 1 || a.mfaCounter <= (user.mfaCounter || 0)) valid = false;
      else user.mfaCounter = a.mfaCounter;
    }
    if (!valid) {
      secAudit_(ss, req, user || null, null, { usernameAttempt: true }, "LOGIN_FAILED");
      throw Error("AUTH: Tài khoản, mật khẩu hoặc mã xác thực không đúng.");
    }
    var settings = secGet_(ss, "settings", "global");
    if (settings.requireMfa && !user.mfa && (user.roleIds || []).indexOf("super") < 0) throw Error("AUTH: Tài khoản cần được quản trị viên hỗ trợ đăng ký MFA.");
    if (!/^[a-f0-9]{64}$/.test(a.digest || "") || !a.csrf) throw Error("Session material invalid");
    secWrite_(ss, "users", user);
    var session = { id: a.digest, userId: user.id, epoch: user.epoch, csrf: a.csrf, createdAt: new Date(now).toISOString(), expires: new Date(now + (settings.sessionHours || 8) * 36e5).toISOString(), device: String(req.device || "").slice(0, 200), ip: req.clientIp, revoked: false };
    secWrite_(ss, "sessions", session);
    secAudit_(ss, req, user, null, { userId: user.id }, "LOGIN_SUCCESS");
    return secPublicSession_({ user, session, state: secState_(ss) });
  }
  var ctx = secSession_(ss, req, true), u = ctx.user;
  if (cmd === "auth.session") return secPublicSession_(ctx);
  if (cmd === "auth.logout") {
    ctx.session.revoked = true;
    secWrite_(ss, "sessions", ctx.session);
    secAudit_(ss, req, u, null, { revoked: true });
    return { ok: true };
  }
  if (cmd === "auth.material") {
    var attempt = secGet_(ss, "attempts", "reauth:" + u.id);
    if (attempt && attempt.until > now && attempt.count >= 10) throw Error("RATE: Quá nhiều lần xác thực lại. Thử sau 15 phút.");
    if (!attempt || attempt.until <= now) attempt = { id: "reauth:" + u.id, count: 0, until: now + 9e5 };
    attempt.count++;
    secWrite_(ss, "attempts", attempt);
    return { ok: true, passwordHash: u.passwordHash, mfa: u.mfa || null, pendingMfa: u.pendingMfa || null, recovery: u.recovery || [], credentialVersion: u.credentialVersion, userId: u.id };
  }
  if (cmd === "auth.password") {
    if (a.credentialVersion !== u.credentialVersion || !a.verified || !/^scrypt:/.test(a.passwordHash || "")) throw Error("AUTH: Xác thực lại mật khẩu không thành công.");
    var before = StorvexSecurity.publicUser(u);
    u.passwordHash = a.passwordHash;
    u.mustChange = false;
    u.epoch++;
    u.credentialVersion++;
    u.version++;
    secAudit_(ss, req, u, before, StorvexSecurity.publicUser(u), "INTENT");
    secWrite_(ss, "users", u);
    secAudit_(ss, req, u, before, StorvexSecurity.publicUser(u));
    return { ok: true, relogin: true };
  }
  if (cmd === "auth.mfa.stage") {
    if (!a.verified || a.credentialVersion !== u.credentialVersion) throw Error("AUTH: Cần xác thực lại mật khẩu.");
    u.pendingMfa = { cipher: a.cipher, until: now + 6e5 };
    secWrite_(ss, "users", u);
    secAudit_(ss, req, u, null, { staged: true });
    return { ok: true };
  }
  if (cmd === "auth.mfa.confirm") {
    if (!u.pendingMfa || u.pendingMfa.until < now || !a.verified || a.cipher !== u.pendingMfa.cipher) throw Error("Mã xác thực không đúng hoặc đã hết hạn.");
    u.mfa = u.pendingMfa.cipher;
    u.pendingMfa = null;
    u.recovery = a.recovery;
    u.mfaCounter = a.mfaCounter;
    u.epoch++;
    u.credentialVersion++;
    u.version++;
    secWrite_(ss, "users", u);
    secAudit_(ss, req, u, null, { mfa: true });
    return { ok: true, relogin: true };
  }
  if (cmd === "auth.mfa.disable") {
    if (!a.verified || a.credentialVersion !== u.credentialVersion) throw Error("AUTH: Cần mật khẩu và mã MFA hợp lệ.");
    u.mfa = null;
    u.pendingMfa = null;
    u.recovery = [];
    u.epoch++;
    u.credentialVersion++;
    u.version++;
    secWrite_(ss, "users", u);
    secAudit_(ss, req, u, null, { mfa: false });
    return { ok: true, relogin: true };
  }
  throw Error("Unknown auth command");
}
function secValidId_(id) {
  if (typeof id !== "string" || !/^[\w-]{1,100}$/.test(id)) throw Error("ID không hợp lệ.");
  return id;
}
function secVersion_(old, a) {
  if (old && a.version !== old.version) throw Error("CONFLICT: Dữ liệu đã thay đổi, hãy tải lại trước khi lưu.");
}
function secCommand_(ss, req, ctx, d) {
  var a = req.data || {}, cmd = req.command, u = ctx.user, s = ctx.state, P = StorvexSecurity;
  var applied = secRequest_(ss, req.requestId);
  if (applied && applied.status === "APPLIED" && applied.fingerprint) {
    if (applied.fingerprint !== (req.inputFingerprint || storageHash_(cmd + JSON.stringify(a) + u.id)) || applied.actor !== u.id || applied.command !== cmd) throw Error("Mã yêu cầu đã dùng với dữ liệu khác.");
    return { ok: true, duplicate: true };
  }
  if (applied && applied.status === "INTENT" && applied.actor === u.id) {
    var committed = null;
    ["users", "roles", "groups", "departments", "delegations", "approvals", "recordAccess", "preferences", "settings", "workflows"].some(function(key2) {
      committed = secRows_(ss, key2).find(function(x2) {
        return x2.requestId === req.requestId;
      });
      return !!committed;
    });
    if (committed) {
      if (applied.fingerprint !== (req.inputFingerprint || storageHash_(cmd + JSON.stringify(a) + u.id))) throw Error("Mã yêu cầu đã dùng với dữ liệu khác.");
      secAudit_(ss, req, u, null, committed);
      return { ok: true, duplicate: true };
    }
  }
  function manage() {
    if (!P.can(u, s, "security", "manage")) throw Error("Không có quyền quản trị người dùng.");
  }
  function save(key2, value2, old2) {
    secVersion_(old2, a);
    value2.version = (old2 ? old2.version : 0) + 1;
    value2.requestId = req.requestId;
    var prior = secRequest_(ss, req.requestId), fingerprint = req.inputFingerprint || storageHash_(cmd + JSON.stringify(a) + u.id);
    if (prior && prior.fingerprint && prior.fingerprint !== fingerprint) throw Error("Mã yêu cầu đã dùng.");
    secAudit_(ss, req, u, old2, value2, "INTENT");
    secWrite_(ss, key2, value2);
    var event = secAudit_(ss, req, u, old2, value2);
    return { ok: true, value: key2 === "users" ? P.publicUser(value2) : secSafe_(value2) };
  }
  if (cmd === "security.overview") {
    manage();
    return { ok: true, users: s.users.map(P.publicUser), recordAccess: s.recordAccess, roles: s.roles, groups: s.groups, departments: s.departments, delegations: s.delegations, settings: s.settings[0], warehouses: d.warehouses || [], workflows: secRows_(ss, "workflows"), resources: P.resources, actions: P.actions, scopes: P.scopes };
  }
  if (cmd === "security.user.save") {
    manage();
    var id = a.id ? secValidId_(a.id) : Utilities.getUuid(), old = s.users.find(function(x2) {
      return x2.id === id;
    }), value = old ? JSON.parse(JSON.stringify(old)) : { id, epoch: 1, credentialVersion: 1 };
    var name = String(a.name || "").trim(), username = String(a.username || "").trim().toLowerCase();
    if (!name || name.length > 120 || !/^[a-z0-9._-]{3,60}$/.test(username) || s.users.some(function(x2) {
      return x2.id !== id && x2.username === username;
    })) throw Error("Tên hoặc tài khoản không hợp lệ/trùng.");
    if (!Array.isArray(a.roleIds) || !a.roleIds.length || a.roleIds.some(function(r2) {
      return !s.roles.some(function(x2) {
        return x2.id === r2 && x2.active !== false;
      });
    }) || !Array.isArray(a.warehouseIds) || a.warehouseIds.some(function(w) {
      return w !== "*" && !(d.warehouses || []).some(function(x2) {
        return x2.id === w;
      });
    })) throw Error("Vai trò hoặc kho không hợp lệ.");
    var root = (u.roleIds || []).includes("super");
    if (!root && (old && old.roleIds.includes("super") || a.roleIds.includes("super") || a.roleIds.includes("administrator") || a.warehouseIds.includes("*"))) throw Error("Chỉ quản trị tối cao được cấp quyền này.");
    if (a.roleIds.includes("super") && !a.warehouseIds.includes("*")) throw Error("Quản trị tối cao cần phạm vi toàn bộ kho.");
    if (a.departmentId && !s.departments.some(function(x2) {
      return x2.id === a.departmentId && x2.active !== false;
    }) || !Array.isArray(a.groupIds) || a.groupIds.some(function(g) {
      return !s.groups.some(function(x2) {
        return x2.id === g && x2.active !== false;
      });
    })) throw Error("Nhóm hoặc phòng ban không hợp lệ.");
    Object.assign(value, { username, name, email: String(a.email || "").slice(0, 160), active: a.active !== false, roleIds: a.roleIds, warehouseIds: a.warehouseIds, departmentId: a.departmentId || "", groupIds: a.groupIds });
    if (old && old.roleIds.includes("super") && (!value.roleIds.includes("super") || !value.active) && !s.users.some(function(x2) {
      return x2.id !== id && x2.active !== false && x2.roleIds.includes("super");
    })) throw Error("Phải giữ ít nhất một quản trị tối cao đang hoạt động.");
    if (!old && !a.passwordHash) throw Error("Cần mật khẩu tạm cho tài khoản mới.");
    if (a.passwordHash) {
      if (!/^scrypt:/.test(a.passwordHash)) throw Error("Password material invalid");
      value.passwordHash = a.passwordHash;
      value.mustChange = true;
      value.credentialVersion++;
    }
    if (old) value.epoch++;
    return save("users", value, old);
  }
  if (cmd === "security.role.save") {
    manage();
    if (!(u.roleIds || []).includes("super")) throw Error("Chỉ quản trị tối cao được sửa quyền.");
    var id = a.id ? secValidId_(a.id) : Utilities.getUuid(), old = s.roles.find(function(x2) {
      return x2.id === id;
    });
    if (old && old.system) throw Error("Vai trò hệ thống được bảo vệ; hãy tạo vai trò riêng.");
    var value = { id, name: String(a.name || "").trim(), grants: a.grants, active: a.active !== false, system: false };
    P.validateRole(value);
    return save("roles", value, old);
  }
  if (cmd === "security.group.save" || cmd === "security.department.save") {
    manage();
    var key = cmd === "security.group.save" ? "groups" : "departments", id = a.id ? secValidId_(a.id) : Utilities.getUuid(), old = s[key].find(function(x2) {
      return x2.id === id;
    }), value = { id, name: String(a.name || "").trim().slice(0, 120), active: a.active !== false };
    if (!value.name) throw Error("Cần nhập tên.");
    if (key === "groups") {
      if (!(u.roleIds || []).includes("super") && (a.roleIds || []).length) throw Error("Chỉ quản trị tối cao được cấp vai trò qua nhóm.");
      if (!Array.isArray(a.roleIds) || a.roleIds.some(function(r2) {
        return ["super", "administrator"].includes(r2) || !s.roles.some(function(x2) {
          return x2.id === r2;
        });
      })) throw Error("Vai trò nhóm không hợp lệ.");
      value.roleIds = a.roleIds;
    }
    return save(key, value, old);
  }
  if (cmd === "security.settings.save") {
    manage();
    if (!(u.roleIds || []).includes("super")) throw Error("Chỉ quản trị tối cao được sửa bảo mật.");
    if (![1, 2, 4, 8, 12].includes(a.sessionHours) || !Array.isArray(a.approvalWarehouses) || a.approvalWarehouses.some(function(w) {
      return !(d.warehouses || []).some(function(x2) {
        return x2.id === w;
      });
    })) throw Error("Cấu hình không hợp lệ.");
    if (a.requireMfa && s.users.some(function(x2) {
      return x2.active !== false && !x2.roleIds.includes("super") && !x2.mfa;
    })) throw Error("Cần đăng ký MFA cho tất cả tài khoản thường đang hoạt động trước.");
    return save("settings", { id: "global", sessionHours: a.sessionHours, approvalWarehouses: a.approvalWarehouses, requireMfa: !!a.requireMfa }, s.settings[0]);
  }
  if (cmd === "security.audit") {
    manage();
    var page = secAuditPage_(ss, a);
    if (!P.can(u, s, "cost", "read") || !P.can(u, s, "salePrice", "read") || !P.can(u, s, "contacts", "read")) page.rows.forEach(function(x2) {
      delete x2.before;
      delete x2.after;
      x2.redacted = true;
    });
    return page;
  }
  if (cmd === "security.loginHistory" || cmd === "security.activity") {
    var page = secAuditPage_(ss, a), admin = P.can(u, s, "security", "manage");
    page.rows = page.rows.filter(function(x2) {
      return (admin || x2.actor === u.id) && (cmd === "security.loginHistory" ? x2.status === "LOGIN_SUCCESS" || x2.status === "LOGIN_FAILED" : x2.command.indexOf("auth.") !== 0);
    }).map(function(x2) {
      return { id: x2.id, at: x2.at, actor: x2.actor, command: x2.command, status: x2.status, device: x2.device, ip: x2.ip };
    });
    return page;
  }
  if (cmd === "security.devices") {
    var all = secRows_(ss, "sessions").filter(function(x2) {
      return x2.userId === u.id;
    }), devices = {};
    all.forEach(function(x2) {
      var id2 = signature_((x2.device || "") + "|" + (x2.ip || ""), PropertiesService.getScriptProperties().getProperty("GAS_SECRET"));
      if (!devices[id2]) devices[id2] = { id: id2, name: x2.device, latest: x2.createdAt, count: 0, active: 0, current: false };
      var dev = devices[id2];
      dev.count++;
      if (!x2.revoked && Date.parse(x2.expires) > Date.now()) dev.active++;
      if (Date.parse(x2.createdAt) > Date.parse(dev.latest)) dev.latest = x2.createdAt;
      if (x2.id === ctx.session.id) dev.current = true;
    });
    return { ok: true, rows: Object.keys(devices).map(function(id2) {
      return devices[id2];
    }) };
  }
  if (cmd === "security.device.revoke") {
    var all = secRows_(ss, "sessions").filter(function(x2) {
      return x2.userId === u.id && !x2.revoked;
    }), count = 0;
    secAudit_(ss, req, u, null, { device: a.id }, "INTENT");
    all.forEach(function(x2) {
      var id2 = signature_((x2.device || "") + "|" + (x2.ip || ""), PropertiesService.getScriptProperties().getProperty("GAS_SECRET"));
      if (id2 === a.id) {
        x2.revoked = true;
        secWrite_(ss, "sessions", x2);
        count++;
      }
    });
    secAudit_(ss, req, u, null, { revoked: count });
    return { ok: true };
  }
  if (cmd === "security.sessions") {
    var all = secRows_(ss, "sessions"), admin = P.can(u, s, "security", "manage");
    return { ok: true, rows: all.filter(function(x2) {
      return admin || x2.userId === u.id;
    }).map(function(x2) {
      return { id: x2.id, userId: x2.userId, createdAt: x2.createdAt, expires: x2.expires, device: x2.device, ip: x2.ip, revoked: x2.revoked, current: x2.id === ctx.session.id };
    }) };
  }
  if (cmd === "security.session.revoke") {
    var x = secGet_(ss, "sessions", a.id);
    if (!x || x.userId !== u.id && !P.can(u, s, "security", "manage")) throw Error("Không có quyền.");
    if (x.userId !== u.id) {
      var target = s.users.find(function(z) {
        return z.id === x.userId;
      });
      if (target && target.roleIds.includes("super") && !u.roleIds.includes("super")) throw Error("Không có quyền thu hồi phiên quản trị tối cao.");
    }
    x.revoked = true;
    secAudit_(ss, req, u, null, { revoked: true, userId: x.userId }, "INTENT");
    secWrite_(ss, "sessions", x);
    secAudit_(ss, req, u, null, { revoked: true, userId: x.userId });
    return { ok: true };
  }
  if (cmd === "profile.save") {
    var value = JSON.parse(JSON.stringify(u));
    value.name = String(a.name || "").trim().slice(0, 120);
    value.email = String(a.email || "").slice(0, 160);
    if (!value.name) throw Error("Cần nhập họ tên.");
    return save("users", value, u);
  }
  if (cmd === "preferences.get") {
    return { ok: true, value: secGet_(ss, "preferences", u.id) || { id: u.id, version: 0, desktop: {}, mobile: {} } };
  }
  if (cmd === "preferences.save") {
    var old = secGet_(ss, "preferences", u.id);
    if (!["light", "dark"].includes(a.theme) || !Array.isArray(a.pins) || a.pins.length > 4 || a.pins.some(function(x2) {
      return typeof x2 !== "string" || x2.length > 40;
    })) throw Error("Tùy chọn không hợp lệ.");
    var value = old ? JSON.parse(JSON.stringify(old)) : { id: u.id, desktop: {}, mobile: {} };
    value.shared = { theme: a.theme };
    value[a.device === "mobile" ? "mobile" : "desktop"] = { theme: a.theme, pins: a.pins };
    return save("preferences", value, old);
  }
  if (cmd === "security.assign") {
    manage();
    if (!["receipts", "issues", "transfers", "commercial"].includes(a.resource)) throw Error("Loại đối tượng không hợp lệ.");
    var list = a.resource === "transfers" ? d.transfers : a.resource === "commercial" ? d.commercialOrders : d.documents, r = (list || []).find(function(x2) {
      return x2.id === a.recordId;
    });
    if (!r || a.resource === "receipts" && r.kind !== "IN" || a.resource === "issues" && r.kind !== "OUT") throw Error("Không tìm thấy chứng từ.");
    if (!Array.isArray(a.assignedTo) || a.assignedTo.some(function(x2) {
      return !s.users.some(function(y) {
        return y.id === x2;
      });
    }) || a.departmentId && !s.departments.some(function(x2) {
      return x2.id === a.departmentId;
    }) || !Array.isArray(a.groupIds) || a.groupIds.some(function(x2) {
      return !s.groups.some(function(y) {
        return y.id === x2;
      });
    })) throw Error("Phân công không hợp lệ.");
    var id = a.resource + ":" + r.id, old = secGet_(ss, "recordAccess", id);
    return save("recordAccess", { id, createdBy: old ? old.createdBy : r.actor || "user-root", assignedTo: a.assignedTo, departmentId: a.departmentId || "", groupIds: a.groupIds }, old);
  }
  if (cmd === "delegation.list") {
    return { ok: true, rows: (s.delegations || []).filter(function(x2) {
      return x2.from === u.id || x2.to === u.id || P.can(u, s, "security", "manage");
    }), users: P.can(u, s, "security", "manage") ? s.users.map(P.publicUser) : s.users.filter(function(x2) {
      return x2.active !== false;
    }).map(function(x2) {
      return { id: x2.id, name: x2.name };
    }) };
  }
  if (cmd === "delegation.save") {
    var id = a.id ? secValidId_(a.id) : Utilities.getUuid(), old = secGet_(ss, "delegations", id);
    if (old && old.from !== u.id) throw Error("Chỉ người ủy quyền được thay đổi.");
    var target = s.users.find(function(x2) {
      return x2.id === a.to && x2.active !== false;
    });
    if (!target || target.id === u.id || !Number.isFinite(Date.parse(a.fromAt)) || !Number.isFinite(Date.parse(a.until)) || Date.parse(a.until) <= Date.parse(a.fromAt) || Date.parse(a.until) - Date.parse(a.fromAt) > 31 * 864e5) throw Error("Người nhận/thời gian không hợp lệ (tối đa 31 ngày).");
    var value = { id, from: u.id, to: a.to, fromAt: a.fromAt, until: a.until, grants: a.grants, warehouseIds: a.warehouseIds, active: a.active !== false };
    P.validateRole({ name: "delegation", grants: value.grants });
    if (!Array.isArray(a.warehouseIds) || !a.warehouseIds.length || a.warehouseIds.some(function(w) {
      return w === "*" || !P.warehouse(u, w) || !(d.warehouses || []).some(function(x2) {
        return x2.id === w;
      });
    }) || a.grants.some(function(gr) {
      return ["*", "security", "settings"].includes(gr.resource) || gr.scope !== "all" || gr.actions.includes("*") || gr.actions.some(function(ac) {
        return !P.can(u, s, gr.resource, ac);
      });
    })) throw Error("Không được ủy quyền vượt quyền hiện có.");
    return save("delegations", value, old);
  }
  if (cmd === "approval.list") {
    return { ok: true, rows: secRows_(ss, "approvals").filter(function(x2) {
      var doc = approvalDocument_(ss, d, x2.documentId);
      return doc && (x2.requestedBy === u.id || P.can(u, s, P.resourceFor(doc), "approve", P.enriched(s, P.resourceFor(doc), doc), doc.warehouseId));
    }) };
  }
  if (cmd === "workflow.save") return secWorkflowSave_(ss, req, ctx, d);
  if (cmd === "approval.request") return secApprovalRequest_(ss, req, ctx, d);
  if (cmd === "approval.decide") return secApprovalDecide_(ss, req, ctx, d);
  throw Error("Thao tác bảo mật không hợp lệ.");
}
function secOwner_(d, kind, id) {
  var key = kind === "product" ? "products" : kind === "warehouse" ? "warehouses" : kind === "transfer" ? "transfers" : "documents";
  return (d[key] || []).find(function(x) {
    return x.id === id;
  });
}
function secOwnerVisible_(d, u, s, kind, id) {
  var r = secOwner_(d, kind, id);
  if (!r) return false;
  var res = kind === "document" ? StorvexSecurity.resourceFor(r) : kind === "product" ? "products" : kind === "warehouse" ? "warehouses" : "transfers";
  if (kind === "warehouse" && !StorvexSecurity.warehouse(u, r.id)) return false;
  if (kind === "transfer" && (!StorvexSecurity.warehouse(u, r.source) || !StorvexSecurity.warehouse(u, r.destination))) return false;
  return StorvexSecurity.visible(u, s, res, r);
}
function secFileRecord_(d, m) {
  var owner = secOwner_(d, m.kind, m.ownerId);
  return owner ? Object.assign({}, owner, { createdBy: m.createdBy || m.actor || owner.createdBy || owner.actor, warehouseId: m.kind === "warehouse" ? owner.id : owner.warehouseId }) : null;
}
function secCheckAux_(ss, d, req, ctx) {
  var cmd = req.command, a = req.data || {}, P = StorvexSecurity, u = ctx.user, s = ctx.state;
  if (["barcode.export", "backup", "storage.backup"].includes(cmd) && !P.can(u, s, "export", "read")) throw Error("Không có quyền xuất dữ liệu.");
  if (cmd === "storage.restore") {
    var restoreBackup = storageRows_(ss, "BackupV11").find(function(x) {
      return x.id === a.id;
    });
    if (restoreBackup && restoreBackup.format === 16 && !u.roleIds.includes("super")) throw Error("Chỉ quản trị tối cao được khôi phục toàn bộ cấu hình bảo mật.");
  }
  if (["storage.file", "storage.edit", "storage.upload"].includes(cmd)) {
    var m = cmd === "storage.upload" ? a : storageMedia_(ss).find(function(x) {
      return x.id === a.id;
    });
    var record = m && secFileRecord_(d, m);
    if (cmd === "storage.upload" && record) record.createdBy = u.id;
    if (!m || !record || !secOwnerVisible_(d, u, s, m.kind, m.ownerId) || !P.can(u, s, "files", cmd === "storage.file" ? "read" : cmd === "storage.upload" ? "create" : "update", record, record.warehouseId)) throw Error("Không có quyền truy cập tệp này.");
  }
  if (cmd.indexOf("barcode.") === 0 && cmd.indexOf("barcode.stocktake.") !== 0) {
    var rule = P.commandRule(d, cmd, a), record = Object.assign({}, a, { createdBy: u.id, actor: u.id });
    if (["barcode.save", "barcode.disable"].includes(cmd) && a.id) record = bcLatest_(ss, "product_barcodes").find(function(x) {
      return x.id === a.id;
    });
    if (cmd === "barcode.template" && a.id) record = bcLatest_(ss, "label_templates").find(function(x) {
      return x.id === a.id;
    });
    if (!record) throw Error("Không tìm thấy đối tượng mã vạch");
    if (rule.global && !u.warehouseIds.includes("*")) throw Error("Cấu hình/mã dùng chung yêu cầu phạm vi toàn bộ kho");
    if (cmd === "barcode.list") {
      if (!P.grants(u, s).some(function(g) {
        return (g.resource === "barcode" || g.resource === "*") && (g.actions.includes("read") || g.actions.includes("*"));
      })) throw Error("Không có quyền xem barcode");
    } else if (!P.can(u, s, "barcode", rule.action, record)) throw Error("Không có quyền thao tác barcode");
  }
  if (cmd.indexOf("barcode.stocktake.") === 0) {
    var st = cmd === "barcode.stocktake.create" ? Object.assign({}, a, { actor: u.id, createdBy: u.id, departmentId: u.departmentId, groupIds: u.groupIds }) : bcLatest_(ss, "stocktake_sessions").find(function(x) {
      return x.id === a.id;
    });
    if (!st || !st.warehouseId || !P.warehouse(u, st.warehouseId)) throw Error("Cần chỉ định kho được phép kiểm kê.");
    var rule = P.commandRule(d, cmd, a);
    if (!P.can(u, s, "stocktake", rule.action, st, st.warehouseId)) throw Error("Không có quyền kiểm kê.");
  }
  if (cmd === "barcode.asset") {
    var job = bcRows_(ss, "label_print_jobs").find(function(x) {
      return x.id === a.id;
    });
    if (!job || job.kind !== "logo" && job.actor !== u.id && !P.can(u, s, "settings", "manage")) throw Error("Không có quyền truy cập file xuất.");
  }
  if (cmd === "document.post") {
    var doc = d.documents.find(function(x) {
      return x.id === a.id;
    }), settings = s.settings[0] || {};
    if (doc && doc.status === "DRAFT" && ((settings.approvalWarehouses || []).includes(doc.warehouseId) || secRows_(ss, "workflows").some(function(w) {
      var estimate = approvalValueV16_(d, doc), total = estimate.amount;
      return w.active !== false && w.warehouseId === doc.warehouseId && (estimate.unknown || total >= w.min && (w.max === null || total < w.max));
    }))) {
      var approval = secGet_(ss, "approvals", "approval-" + doc.id);
      if (!approval || approval.status !== "APPROVED" || approval.hash !== approvalHash_(ss, doc, d)) throw Error("APPROVAL_REQUIRED: Phiếu cần được duyệt trước khi xác nhận.");
      var votes = (approval.steps || []).reduce(function(all, step) {
        return all.concat(step.votes || []);
      }, []);
      if (!votes.length) votes = [{ userId: approval.decidedBy, decision: "APPROVED" }];
      votes.filter(function(v) {
        return v.decision === "APPROVED";
      }).forEach(function(v) {
        var approver = s.users.find(function(x) {
          return x.id === v.userId;
        });
        if (!P.can(approver, s, P.resourceFor(doc), "approve", P.enriched(s, P.resourceFor(doc), doc), doc.warehouseId)) throw Error("Người duyệt không còn quyền.");
      });
    }
  }
}
function secProjectAux_(ss, d, req, ctx, result) {
  var P = StorvexSecurity, u = ctx.user, s = ctx.state;
  if (result.data) result.data = P.project(result.data, u, s);
  if (result.result && result.result.id) {
    var projected = P.project(d, u, s);
    var keys = ["documents", "transfers", "products", "commercialOrders", "suppliers", "customers", "warehouses", "locations"];
    var safeResult = null;
    for (var i = 0; i < keys.length; i++) {
      var r = (projected[keys[i]] || []).find(function(x) {
        return x.id === result.result.id;
      });
      if (r) {
        safeResult = r;
        break;
      }
    }
    result.result = safeResult || { id: result.result.id };
  }
  if (req.command === "storage.list") {
    result.media = (result.media || []).filter(function(x) {
      return secOwnerVisible_(d, u, s, x.kind, x.ownerId) && P.can(u, s, "files", "read", secFileRecord_(d, x));
    }).map(function(x) {
      var v = JSON.parse(JSON.stringify(x));
      delete v.fileId;
      return v;
    });
    if (!P.can(u, s, "settings", "manage")) {
      result.backups = [];
      result.settings = { auto: false, frequency: "daily", hour: 2, retention: 0 };
    }
  }
  if (req.command === "barcode.list") {
    result.sessions = (result.sessions || []).filter(function(x) {
      return x.warehouseId && P.warehouse(u, x.warehouseId) && P.can(u, s, "stocktake", "read", x, x.warehouseId);
    });
    result.history = (result.history || []).filter(function(x) {
      return x.actor === u.id || P.can(u, s, "audit", "read") && (u.warehouseIds || []).includes("*");
    });
    result.jobs = (result.jobs || []).filter(function(x) {
      return x.actor === u.id || P.can(u, s, "settings", "manage");
    }).map(function(x) {
      var y = Object.assign({}, x);
      delete y.fileId;
      return y;
    });
    result.rows = (result.rows || []).filter(function(row) {
      return P.can(u, s, "barcode", "read", row) && P.visible(u, s, "products", (d.products || []).find(function(p) {
        return p.id === row.productId;
      }) || {});
    });
  }
  if (result.row) {
    delete result.row.fileId;
    delete result.row.fingerprint;
  }
  if (result.backup) delete result.backup.fileId;
  if (result.session) delete result.session.snapshotRow;
  ["rows", "sessions", "history", "jobs"].forEach(function(k) {
    if (Array.isArray(result[k])) result[k].forEach(function(x) {
      delete x.fingerprint;
      delete x.snapshotRow;
    });
  });
  if (result.media && !Array.isArray(result.media)) delete result.media.fileId;
  return result;
}

function secWorkflowSave_(ss, req, ctx, d) {
  var P = StorvexSecurity, a = req.data || {}, s = ctx.state, u = ctx.user;
  if (!P.can(u, s, "security", "manage") || !u.roleIds.includes("super")) throw Error("Chỉ quản trị tối cao được cấu hình luồng duyệt.");
  var old = a.id ? secGet_(ss, "workflows", a.id) : null;
  secVersion_(old, a);
  var v = { id: a.id || Utilities.getUuid(), name: String(a.name || "").trim().slice(0, 120), warehouseId: a.warehouseId, min: Number(a.min), max: a.max === "" || a.max === null ? null : Number(a.max), mode: a.mode, steps: a.steps, active: a.active !== false, version: (old ? old.version : 0) + 1, requestId: req.requestId };
  if (!v.name || !(d.warehouses || []).some(function(x) {
    return x.id === v.warehouseId;
  }) || !Number.isSafeInteger(v.min) || v.min < 0 || v.max !== null && (!Number.isSafeInteger(v.max) || v.max <= v.min) || !["sequential", "parallel"].includes(v.mode) || !Array.isArray(v.steps) || !v.steps.length || v.steps.length > 10) throw Error("Cấu hình luồng duyệt không hợp lệ.");
  v.steps.forEach(function(x) {
    if (!x.name || !["all", "any"].includes(x.mode) || !Array.isArray(x.approvers) || !x.approvers.length || x.approvers.length > 50 || new Set(x.approvers).size !== x.approvers.length || x.approvers.some(function(id) {
      return !s.users.some(function(z) {
        return z.id === id && z.active !== false;
      });
    })) throw Error("Mỗi cấp cần tên, cách duyệt và danh sách người duyệt đang hoạt động.");
  });
  if (v.active && secRows_(ss, "workflows").some(function(x) {
    return x.id !== v.id && x.active !== false && x.warehouseId === v.warehouseId && v.min < (x.max === null ? Infinity : x.max) && x.min < (v.max === null ? Infinity : v.max);
  })) throw Error("Ngưỡng tiền trùng với luồng duyệt khác tại kho.");
  secAudit_(ss, req, u, old, v, "INTENT");
  secWrite_(ss, "workflows", v);
  secAudit_(ss, req, u, old, v);
  return { ok: true, value: v };
}
function secApprovalRequest_(ss, req, ctx, d) {
  var P = StorvexSecurity, a = req.data || {}, u = ctx.user, s = ctx.state, doc = approvalDocument_(ss, d, a.documentId);
  if (!doc || doc.status !== "DRAFT" || !P.can(u, s, P.resourceFor(doc), "read", P.enriched(s, P.resourceFor(doc), doc), doc.warehouseId)) throw Error("Không có quyền yêu cầu duyệt.");
  var hash = approvalHash_(ss, doc, d), id = "approval-" + doc.id, old = secGet_(ss, "approvals", id);
  if (old && old.status === "PENDING" && old.hash === hash) return { ok: true, value: old };
  var estimate = approvalValueV16_(d, doc), amount = estimate.amount, rules = secRows_(ss, "workflows"), matches = rules.filter(function(x) {
    return x.active !== false && (doc.approvalWarehouseIds || [doc.warehouseId]).includes(x.warehouseId) && (estimate.unknown || amount >= x.min && (x.max === null || amount < x.max));
  }), rule = matches[0], steps = matches.length ? JSON.parse(JSON.stringify(matches.flatMap(function(x) {
    return x.steps;
  }))) : [{ name: "Phê duyệt", mode: "any", approvers: [] }];
  steps.forEach(function(step) {
    step.votes = [];
    step.status = "PENDING";
    if (step.approvers.length && step.approvers.some(function(id2) {
      var user = s.users.find(function(x) {
        return x.id === id2;
      });
      return id2 === u.id || !P.can(user, s, P.resourceFor(doc), "approve", P.enriched(s, P.resourceFor(doc), doc), doc.warehouseId);
    })) throw Error("Người duyệt phải có quyền, đang hoạt động và khác người yêu cầu.");
  });
  var value = { id, documentId: doc.id, operationId: doc.operationId || null, code: doc.code, hash, amount, workflowId: rule ? rule.id : "default", workflowMode: matches.length > 1 ? "sequential" : rule ? rule.mode : "sequential", steps, requestedBy: u.id, status: "PENDING", at: (/* @__PURE__ */ new Date()).toISOString(), version: (old ? old.version : 0) + 1, requestId: req.requestId };
  secAudit_(ss, req, u, old, value, "INTENT");
  secWrite_(ss, "approvals", value);
  secAudit_(ss, req, u, old, value);
  return { ok: true, value };
}
function secApprovalDecide_(ss, req, ctx, d) {
  var P = StorvexSecurity, a = req.data || {}, u = ctx.user, s = ctx.state, old = secGet_(ss, "approvals", a.id), doc = old && approvalDocument_(ss, d, old.documentId);
  if (!old || old.status !== "PENDING" || !doc || doc.status !== "DRAFT" || old.hash !== approvalHash_(ss, doc, d)) throw Error("Yêu cầu đã thay đổi, cần gửi duyệt lại.");
  secVersion_(old, a);
  var v = JSON.parse(JSON.stringify(old));
  if (a.decision === "RECALLED") {
    if (old.requestedBy !== u.id) throw Error("Chỉ người gửi được thu hồi yêu cầu.");
    v.status = "RECALLED";
  } else {
    if (old.requestedBy === u.id || !P.can(u, s, P.resourceFor(doc), "approve", P.enriched(s, P.resourceFor(doc), doc), doc.warehouseId)) throw Error("Cần người có quyền duyệt khác người yêu cầu.");
    if (!["APPROVED", "REJECTED", "RETURNED", "NEEDS_INFO"].includes(a.decision)) throw Error("Quyết định không hợp lệ.");
    var steps = v.steps || [{ name: "Phê duyệt", mode: "any", approvers: [], votes: [], status: "PENDING" }], first = steps.findIndex(function(x) {
      return x.status === "PENDING";
    }), index = a.stepIndex === void 0 ? first : Number(a.stepIndex), step = steps[index];
    if (!Number.isInteger(index) || !step || step.status !== "PENDING" || v.workflowMode === "sequential" && index !== first || step.approvers.length && !step.approvers.includes(u.id)) throw Error("Không được duyệt cấp này.");
    if (step.votes.some(function(x) {
      return x.userId === u.id;
    })) throw Error("Đã ghi nhận quyết định của tài khoản ở cấp này.");
    if (a.decision !== "APPROVED" && !String(a.reason || "").trim()) throw Error("Cần nhập lý do.");
    step.votes.push({ userId: u.id, decision: a.decision, reason: String(a.reason || "").slice(0, 500), at: (/* @__PURE__ */ new Date()).toISOString() });
    if (a.decision !== "APPROVED") {
      step.status = a.decision;
      v.status = a.decision;
    } else {
      if (step.mode === "any" || step.approvers.every(function(id) {
        return step.votes.some(function(x) {
          return x.userId === id && x.decision === "APPROVED";
        });
      })) step.status = "APPROVED";
      v.status = steps.every(function(x) {
        return x.status === "APPROVED";
      }) ? "APPROVED" : "PENDING";
    }
    v.steps = steps;
  }
  v.decidedBy = u.id;
  v.reason = String(a.reason || "").slice(0, 500);
  v.decidedAt = (/* @__PURE__ */ new Date()).toISOString();
  v.version++;
  v.requestId = req.requestId;
  secAudit_(ss, req, u, old, v, "INTENT");
  secWrite_(ss, "approvals", v);
  secAudit_(ss, req, u, old, v);
  return { ok: true, value: v };
}

function secRequest_(ss, id) {
  if (!id) return null;
  var sh = secTable_(ss, "requests"), n = sh.getLastRow();
  if (n < 2) return null;
  var cell = sh.getRange(2, 1, n - 1, 1).createTextFinder(id).matchEntireCell(true).useRegularExpression(false).findNext();
  if (!cell) return null;
  var row = cell.getRow(), value = JSON.parse(String(sh.getRange(row, 2).getValues()[0][0]).slice(1));
  Object.defineProperty(value, "_row", { value: row, enumerable: false });
  return value;
}
function secRequestWrite_(ss, value) {
  var sh = secTable_(ss, "requests"), old = secRequest_(ss, value.id), raw = ":" + JSON.stringify(value);
  if (old) sh.getRange(old._row, 2).setValue(raw);
  else sh.appendRow([value.id, raw]);
  SpreadsheetApp.flush();
  return value;
}
function secAuditIndexed_(ss, req, user, before, after, status) {
  var state = status || "APPLIED", requestId = req.requestId || Utilities.getUuid(), fingerprint = req.inputFingerprint || storageHash_(req.command + JSON.stringify(req.data || {}) + (user ? user.id : "")), prior = secRequest_(ss, requestId);
  if (prior && (prior.fingerprint !== fingerprint || prior.actor !== (user ? user.id : "anonymous") || prior.command !== req.command)) throw Error("Mã yêu cầu đã dùng với dữ liệu khác.");
  var event = { id: requestId + ":" + state + ":" + Utilities.getUuid(), requestId, at: (/* @__PURE__ */ new Date()).toISOString(), actor: user ? user.id : "anonymous", command: req.command, target: (req.data || {}).id || "", status: state, before: secSafe_(before || null), after: secSafe_(after || null), ip: req.clientIp || "", device: String(req.device || "").slice(0, 200) };
  secWrite_(ss, "audit", event);
  if(typeof autoSecurityEvent_==="function"&&state==="APPLIED")autoSecurityEvent_(ss,event);
  secRequestWrite_(ss, { id: requestId, fingerprint, actor: event.actor, command: req.command, status: state, at: event.at });
  return event;
}
function secAuditPage_(ss, a) {
  var sh = secTable_(ss, "audit"), end = a.cursor === void 0 ? sh.getLastRow() : Number(a.cursor), limit = Math.max(1, Math.min(100, Number(a.limit) || 50));
  if (!Number.isInteger(end) || end < 1 || end > sh.getLastRow()) throw Error("Cursor không hợp lệ.");
  if (end < 2) return { ok: true, rows: [], nextCursor: null };
  var start = Math.max(2, end - limit + 1), first = sh.getRange(start, 1, 1, 6).getValues()[0];
  start = Math.max(2, start - Number(first[2] || 0));
  var raw = sh.getRange(start, 1, end - start + 1, 6).getValues(), groups = /* @__PURE__ */ Object.create(null), out = [];
  raw.forEach(function(r, index) {
    var rev = r[1];
    if (!groups[rev]) groups[rev] = { parts: [], n: 0, total: Number(r[3]), start: start + index };
    var group = groups[rev];
    group.parts[Number(r[2])] = String(r[4]).slice(1);
    group.n++;
    if (group.n === group.total) {
      var x = JSON.parse(group.parts.join(""));
      Object.defineProperty(x, "_startRow", { value: group.start, enumerable: false });
      out.push(x);
      delete groups[rev];
    }
  });
  out.reverse();
  var page = out.slice(0, limit), next = page.length ? page[page.length - 1]._startRow - 1 : start - 1;
  return { ok: true, rows: page, nextCursor: next >= 2 ? next : null };
}

function partitionSheet_(ss) {
  var sh = ss.getSheetByName("SnapshotPartsV16") || ss.insertSheet("SnapshotPartsV16");
  if (!sh.getLastRow()) {
    sh.appendRow(["Commit", "Field", "Chunk", "Chunks", "JSON", "SHA256"]);
    sh.setFrozenRows(1);
  }
  return sh;
}
function partitionChunks_(raw) {
  var chunks = [];
  for (var i = 0; i < raw.length; ) {
    var end = Math.min(i + 25e3, raw.length);
    if (end < raw.length && /[\uD800-\uDBFF]/.test(raw[end - 1])) end--;
    chunks.push(":" + raw.slice(i, end));
    i = end;
  }
  return chunks.length ? chunks : [":"];
}
function snapshot_(ss, d, requestId) {
  StorvexCore.validateState(d);
  var sh = ss.getSheetByName("StateV1");
  if (!sh) throw Error("StateV1 chưa được cấu hình");
  var parts = partitionSheet_(ss), commit = Utilities.getUuid(), manifest = { format: 16, commit, fields: {} }, rows = [];
  Object.keys(d).forEach(function(key) {
    if (d[key] === void 0) return;
    var raw = JSON.stringify(d[key]), chunks = partitionChunks_(raw), start = parts.getLastRow() + 1 + rows.length, hash = storageHash_(raw);
    manifest.fields[key] = { start, count: chunks.length, hash, length: Array.isArray(d[key]) ? d[key].length : null };
    chunks.forEach(function(chunk, i) {
      rows.push([commit, key, i, chunks.length, chunk, i === 0 ? hash : ""]);
    });
  });
  if (rows.length) {
    var range = parts.getRange(parts.getLastRow() + 1, 1, rows.length, 6);
    if (typeof range.setValues === "function") range.setValues(rows);
    else rows.forEach(function(r) {
      parts.appendRow(r);
    });
  }
  SpreadsheetApp.flush();
  sh.appendRow(["PENDING", requestId, (/* @__PURE__ */ new Date()).toISOString(), "PARTS16:" + JSON.stringify(manifest)]);
  SpreadsheetApp.flush();
  var row = sh.getLastRow();
  sh.getRange(row, 1).setValue("COMMITTED");
  SpreadsheetApp.flush();
  return row;
}
function readSnapshotFields_(ss, row, keys) {
  var sh = ss.getSheetByName("StateV1"), cell = sh.getRange(row, 1, 1, 4).getValues()[0];
  if (cell[0] !== "COMMITTED") throw Error("Snapshot chưa commit");
  var raw = cell[3];
  if (typeof raw !== "string" || raw.indexOf("PARTS16:") !== 0) {
    var legacy = readSnapshotLegacy_(ss, row);
    if (!keys) return legacy;
    var subset = {};
    keys.forEach(function(k) {
      if (legacy[k] !== void 0) subset[k] = legacy[k];
    });
    return subset;
  }
  var manifest = JSON.parse(raw.slice(8)), parts = ss.getSheetByName("SnapshotPartsV16"), out = {};
  if (manifest.format !== 16 || !parts) throw Error("Thiếu partition manifest");
  (keys || Object.keys(manifest.fields)).forEach(function(key) {
    var f = manifest.fields[key];
    if (!f) return;
    if (!Number.isInteger(f.start) || !Number.isInteger(f.count) || f.start < 2 || f.count < 1 || f.start + f.count - 1 > parts.getLastRow()) throw Error("Partition reference không hợp lệ");
    var rows = parts.getRange(f.start, 1, f.count, 6).getValues(), chunks = [];
    rows.forEach(function(r, i) {
      if (r[0] !== manifest.commit || r[1] !== key || Number(r[2]) !== i || Number(r[3]) !== f.count || String(r[4])[0] !== ":") throw Error("Thiếu hoặc sai partition");
      chunks.push(String(r[4]).slice(1));
    });
    var text = chunks.join("");
    if (storageHash_(text) !== f.hash) throw Error("Partition checksum không khớp");
    out[key] = JSON.parse(text);
  });
  return out;
}
function readSnapshotRow_(ss, row) {
  var d = readSnapshotFields_(ss, row);
  StorvexCore.validateState(d);
  return d;
}
function setupPartitionsV16() {
  return withLock_(function() {
    var p = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.openById(p.getProperty("SPREADSHEET_ID"));
    if (p.getProperty("PARTITION_SCHEMA_V16") === "16") return { status: "ALREADY_APPLIED" };
    var backup = p.getProperty("PARTITION_BACKUP_V16");
    if (!backup) {
      var f = ss.copy("Storvex-pre-partitions-v160-" + Date.now());
      backup = f.getId();
      p.setProperty("PARTITION_BACKUP_V16", backup);
    }
    DriveApp.getFileById(backup).moveTo(DriveApp.getFolderById(p.getProperty("DRIVE_FOLDER_ID")));
    var current = latest_(ss);
    partitionSheet_(ss);
    var row = snapshot_(ss, current.data, "migration-partitions-v160");
    if (JSON.stringify(readSnapshotRow_(ss, row)) !== JSON.stringify(current.data)) throw Error("Đối chiếu migration partition không khớp");
    p.setProperty("PARTITION_SCHEMA_V16", "16");
    return { status: "APPLIED", backupId: backup };
  });
}

function workspaceCommand_(ss, d, req, ctx) {
  var a = req.data || {}, P = StorvexSecurity, u = ctx.user, s = ctx.state, cmd = req.command;
  function allow(resource, action) {
    if (!P.can(u, s, resource, action)) throw Error("Không có quyền " + resource + "/" + action);
  }
  if (cmd === "query.page") {
    var collections = { products: "products", categories: "categories", units: "units", suppliers: "suppliers", customers: "customers", warehouses: "warehouses", locations: "warehouses", documents: "inventory", ledger: "inventory", transfers: "transfers", commercialOrders: "commercial", audit: "audit" };
    if (!collections[a.collection]) throw Error("Loại danh sách không hợp lệ");
    var p = P.project(d, u, s), list = p[a.collection] || [], cursor = a.cursor || {}, offset = Number(cursor.offset || 0), limit = Math.max(1, Math.min(200, Number(a.limit) || 50));
    if (!Number.isInteger(offset) || offset < 0) throw Error("Cursor không hợp lệ");
    if (cursor.revision !== void 0 && cursor.revision !== d.revision) throw Error("CONFLICT: Danh sách đã thay đổi, tải lại từ đầu.");
    var filter = JSON.stringify({ collection: a.collection, q: a.q || "", warehouseId: a.warehouseId || "", status: a.status || "", kind: a.kind || "" });
    if (cursor.filter !== void 0 && cursor.filter !== filter) throw Error("Cursor không khớp bộ lọc");
    var q = String(a.q || "").toLocaleLowerCase("vi");
    list = list.filter(function(r) {
      return (!q || [r.name, r.code, r.sku, r.note].some(function(x) {
        return String(x || "").toLocaleLowerCase("vi").includes(q);
      })) && (!a.status || r.status === a.status) && (!a.kind || r.kind === a.kind) && (!a.warehouseId || r.warehouseId === a.warehouseId || r.id === a.warehouseId);
    });
    var rows = list.slice(offset, offset + limit);
    return { ok: true, rows, total: list.length, revision: d.revision, nextCursor: offset + limit < list.length ? { offset: offset + limit, revision: d.revision, filter } : null };
  }
  if (cmd === "report.run") {
    allow("reports", "read");
    if (["inventory", "aging", "stockout"].includes(a.type || "inventory")) allow("inventory", "read");
    else allow("commercial", "read");
    var projected = P.project(d, u, s), report = StorvexAnalytics.buildReport(projected, a), limit = Math.max(1, Math.min(200, Number(a.limit) || 100)), offset = Number(a.offset || 0);
    if (!Number.isInteger(offset) || offset < 0) throw Error("Offset không hợp lệ");
    if (a.revision !== void 0 && a.revision !== d.revision) throw Error("CONFLICT: Báo cáo đã thay đổi, tải lại.");
    return { ok: true, columns: report.columns, rows: report.rows.slice(offset, offset + limit), total: report.total, revision: d.revision, nextOffset: offset + limit < report.total ? offset + limit : null };
  }
  if (cmd === "report.views") {
    allow("reports", "read");
    return { ok: true, rows: secRows_(ss, "views").filter(function(v) {
      return v.userId === u.id && !v.deleted;
    }) };
  }
  if (cmd === "report.view.save" || cmd === "dashboard.save") {
    allow("reports", "read");
    if(a.id&&String(a.id).indexOf(u.id+":")!==0)throw Error("Mẫu không thuộc tài khoản");var id = a.id || u.id+":"+req.requestId, old = secGet_(ss, "views", id);
    var fingerprint=storageHash_(cmd+JSON.stringify(a));if(old&&old.requestId===req.requestId){if(old.fingerprint!==fingerprint)throw Error("Mã yêu cầu đã dùng với cấu hình khác");return {ok:true,value:old,duplicate:true};}
    secVersion_(old, a);
    if (typeof a.name !== "string" || !a.name.trim() || a.name.length > 100 || JSON.stringify(a.config || {}).length > 2e4) throw Error("Cấu hình báo cáo không hợp lệ");
    var value = { id, userId: u.id, name: a.name.trim(), kind: cmd === "dashboard.save" ? "dashboard" : "report", config: a.config || {}, version: (old ? old.version : 0) + 1, deleted: !!a.deleted,requestId:req.requestId,fingerprint:fingerprint };
    secAudit_(ss, req, u, old, value, "INTENT");
    secWrite_(ss, "views", value);
    secAudit_(ss, req, u, old, value);
    return { ok: true, value };
  }
  throw Error("Thao tác workspace không hợp lệ");
}
function setupStorvexV160() {
  var p = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.openById(p.getProperty("SPREADSHEET_ID"));
  if (!ss.getSheetByName("StateV1")) throw Error("Cần cấu hình baseline StateV1 trước, không đặt lại dữ liệu hiện có.");
  var releaseBackup = p.getProperty("RELEASE_BACKUP_V160");
  if (!releaseBackup) {
    releaseBackup = ss.copy("Storvex-before-v160-" + Date.now()).getId();
    p.setProperty("RELEASE_BACKUP_V160", releaseBackup);
  }
  DriveApp.getFileById(releaseBackup).moveTo(DriveApp.getFolderById(p.getProperty("DRIVE_FOLDER_ID")));
  setupStorageV11();
  setupBarcodeV12();
  if (latest_(ss).data.warehouseSchema !== 13) setupWarehouseV13();
  if (latest_(ss).data.commercialSchema !== 14) setupCommercialV14();
  if (latest_(ss).data.analyticsSchema !== 15) setupAnalyticsV15();
  var security = setupSecurityV16(), partitions = setupPartitionsV16();
  return withLock_(function() {
    Object.keys(SEC_TABLES_).forEach(function(key) {
      var name = SEC_TABLES_[key], sh = ss.getSheetByName(name) || ss.insertSheet(name);
      if (!sh.getLastRow()) {
        sh.appendRow(["ID", "Revision", "Chunk", "Chunks", "JSON", "At"]);
        sh.setFrozenRows(1);
      }
    });
    p.setProperty("STORVEX_RELEASE", "1.6.0");
    return { status: "APPLIED_OR_VERIFIED", version: "1.6.0", security, partitions };
  });
}

function fullBackup_(ss, d, type, requestId) {
  var existing = storageRows_(ss, "BackupV11").find(function(x) {
    return x.id === requestId;
  });
  if (existing) return existing;
  var release=d.advanced?.schema===18?"1.8.0":"1.6.0", label=d.advanced?.schema===18?"Storvex-v180-":"Storvex-v160-";
  var folder = storagePath_("Backups/" + type).createFolder(label + requestId), manifest = { format: 16, version: release, at: (/* @__PURE__ */ new Date()).toISOString(), revision: d.revision, data: {}, tables: {}, security: {}, binaries: {} };
  function save(section, key, value) {
    var text = JSON.stringify(value), f = folder.createFile(section + "-" + key + ".json", text, MimeType.PLAIN_TEXT);
    manifest[section][key] = { fileId: f.getId(), hash: storageHash_(text) };
  }
  Object.keys(d).forEach(function(k) {
    save("data", k, d[k]);
  });
  var media = storageMedia_(ss), extensions = bcBackupExtra_(ss);
  save("tables", "MediaV11", media);
  save("tables", "StorageSettingsV11", storageRows_(ss, "StorageSettingsV11"));
  Object.keys(extensions).forEach(function(k) {
    save("tables", k, extensions[k]);
  });
  Object.keys(SEC_TABLES_).filter(function(k) {
    return !["sessions", "challenges", "attempts", "requests", "operations", "transports", "auJobs", "auNotifications", "auSubscriptions", "auSignals", "auProposals", "auState", "auReports"].includes(k);
  }).forEach(function(k) {
    save("security", k, secRows_(ss, k));
  });
  if(typeof AUTO_KEYS_!=="undefined"&&PropertiesService.getScriptProperties().getProperty('AUTOMATION_SCHEMA_V17')==='17')save('security','auState',[autoGet_(ss,'auState','settings')]);
  var fileIds = media.filter(function(m) {
    return !m.deleted;
  }).map(function(m) {
    return m.fileId;
  });
  Object.keys(extensions).forEach(function(k) {
    extensions[k].forEach(function(x) {
      if (x.fileId) fileIds.push(x.fileId);
    });
  });
  Array.from(new Set(fileIds)).forEach(function(id) {
    var file2 = DriveApp.getFileById(id);
    if (file2.isTrashed()) throw Error("Tệp đang bị xóa: " + id);
    var copy = file2.makeCopy(file2.getName(), folder);
    manifest.binaries[id] = { fileId: copy.getId(), name: copy.getName(), size: copy.getSize() };
  });
  var raw = JSON.stringify(manifest), file = folder.createFile("manifest.json", JSON.stringify({ payload: raw, checksum: storageHash_(raw) }), MimeType.PLAIN_TEXT), record = { id: requestId, fileId: file.getId(), name: label + type + "-" + manifest.at + ".json", at: manifest.at, type, size: file.getSize(), revision: d.revision, format: 16, folderId: folder.getId(), files: Object.keys(manifest.binaries).length };
  storageAppend_(ss, "BackupV11", record);
  return record;
}
function fullReadBackup_(fileId) {
  var wrap = JSON.parse(DriveApp.getFileById(fileId).getBlob().getDataAsString());
  if (storageHash_(wrap.payload) !== wrap.checksum) throw Error("Checksum backup không khớp");
  var m = JSON.parse(wrap.payload);
  if (m.format !== 16) return { legacy: true, saved: m };
  var allowedTables = ["MediaV11", "StorageSettingsV11"].concat(BC_TABLES);
  if (Object.keys(m.tables).some(function(k) {
    return !allowedTables.includes(k);
  }) || Object.keys(m.security).some(function(k) {
    return !SEC_TABLES_[k] || ["sessions", "challenges", "attempts", "requests", "operations", "transports", "auJobs", "auNotifications", "auSubscriptions", "auSignals", "auProposals", "auReports"].includes(k);
  })) throw Error("Bảng trong backup không hợp lệ");
  var out = { manifest: m, data: {}, tables: {}, security: {} };
  ["data", "tables", "security"].forEach(function(section) {
    Object.keys(m[section]).forEach(function(k) {
      var ref = m[section][k], raw = DriveApp.getFileById(ref.fileId).getBlob().getDataAsString();
      if (storageHash_(raw) !== ref.hash) throw Error("Checksum sai tại " + section + "/" + k);
      out[section][k] = JSON.parse(raw);
    });
  });
  if(out.security.auState&&out.security.auState.some(function(x){return !x||x.id!=='settings';}))throw Error('Không được restore runtime automation state');
  StorvexCore.validateState(out.data);
  return out;
}
function fullRestore_(ss, d, req) {
  var a = req.data || {}, backup = storageRows_(ss, "BackupV11").find(function(x) {
    return x.id === a.id;
  });
  if (!backup) throw Error("Không tìm thấy backup");
  var saved = fullReadBackup_(backup.fileId);
  if (saved.legacy) return null;
  var diff = saved.data.products.map(function(p) {
    return { sku: p.sku, before: StorvexCore.stock(d, p.id), after: StorvexCore.stock(saved.data, p.id) };
  });
  if (req.command === "storage.preview") return { ok: true, revision: d.revision, products: saved.data.products.length, documents: saved.data.documents.length, stock: diff, full: true, files: Object.keys(saved.manifest.binaries).length };
  if (a.confirm !== "RESTORE" || a.revision !== d.revision) throw Error("CONFLICT: Cần xem trước lại trước khi khôi phục");
  if(typeof autoPauseForRestore_==="function")autoPauseForRestore_(ss);
  var props = PropertiesService.getScriptProperties(), pre = fullBackup_(ss, d, "Pre-Restore", "pre-" + req.requestId), folder = storagePath_("Media/Restored-v160").createFolder(req.requestId), mapped = {};
  Object.keys(saved.manifest.binaries).forEach(function(oldId) {
    var ref = saved.manifest.binaries[oldId], file = DriveApp.getFileById(ref.fileId);
    if (file.isTrashed()) throw Error("Thiếu bản sao tệp");
    mapped[oldId] = file.makeCopy(ref.name, folder).getId();
  });
  Object.keys(saved.tables).forEach(function(k) {
    saved.tables[k].forEach(function(row) {
      if (row.fileId && mapped[row.fileId]) row.fileId = mapped[row.fileId];
    });
  });
  var rollback = {};
  Object.keys(saved.tables).forEach(function(k) {
    rollback[k] = storageRows_(ss, k);
  });
  var oldSecurity = {};
  Object.keys(saved.security).forEach(function(k) {
    oldSecurity[k] = secRows_(ss, k);
  });
  var job = { id: req.requestId, status: "PENDING", backup: a.id, preBackup: pre.id, at: (/* @__PURE__ */ new Date()).toISOString() };
  secWrite_(ss, "operations", job);
  props.setProperty("RESTORE_IN_PROGRESS_V16", req.requestId);
  function rewrite(k, rows) {
    var sh = ss.getSheetByName(k) || ss.insertSheet(k);
    sh.clearContents();
    sh.appendRow(["JSON"]);
    rows.forEach(function(r) {
      sh.appendRow([JSON.stringify(r)]);
    });
  }
  try {
    Object.keys(saved.tables).forEach(function(k) {
      rewrite(k, saved.tables[k]);
    });
    Object.keys(saved.security).filter(function(k) {
      return !["audit", "users"].includes(k);
    }).forEach(function(k) {
      var desired = saved.security[k];
      if(k==='auState'){desired=desired.map(function(x){return Object.assign({},x,{paused:true,version:(x.version||0)+1});});desired.forEach(function(x){secWrite_(ss,k,x);});return;}
      if(k==="auRules")desired=desired.map(function(x){return Object.assign({},x,{active:false,version:x.version+1});});
      secRows_(ss, k).filter(function(old) {
        return !desired.some(function(row) {
          return row.id === old.id;
        });
      }).forEach(function(old) {
        secWrite_(ss, k, Object.assign({}, old, { active: false, deleted: true, status: "REVOKED" }));
      });
      desired.forEach(function(row) {
        secWrite_(ss, k, row);
      });
    });
    var savedAudit = saved.security.audit || [], currentAudit = new Set(secRows_(ss, "audit").map(function(x) {
      return x.id;
    }));
    savedAudit.filter(function(x) {
      return !currentAudit.has(x.id);
    }).forEach(function(x) {
      secWrite_(ss, "audit", x);
    });
    var users = saved.security.users || [], nowUsers = secRows_(ss, "users");
    if (!users.some(function(u) {
      return u.active !== false && u.roleIds.includes("super");
    })) throw Error("Backup không có quản trị tối cao hoạt động");
    nowUsers.forEach(function(u) {
      var restored = users.find(function(x) {
        return x.id === u.id;
      });
      var value = restored || Object.assign({}, u, { active: false });
      value.epoch = Math.max(u.epoch || 0, value.epoch || 0) + 1;
      value.version = Math.max(u.version || 0, value.version || 0) + 1;
      secWrite_(ss, "users", value);
    });
    users.filter(function(u) {
      return !nowUsers.some(function(x) {
        return x.id === u.id;
      });
    }).forEach(function(u) {
      u.epoch = (u.epoch || 0) + 1;
      secWrite_(ss, "users", u);
    });
    var next = saved.data;
    next.revision = d.revision + 1;
    next.audit = d.audit.concat([{ id: req.requestId, at: (/* @__PURE__ */ new Date()).toISOString(), actor: req.actor, action: "FULL_RESTORE", target: a.id, summary: "Khôi phục dữ liệu, cấu hình, tệp; thu hồi phiên" }]);
    snapshot_(ss, next, req.requestId);
    job.status = "APPLIED";
    secWrite_(ss, "operations", job);
    storageAppend_(ss, "RestoreV11", { id: req.requestId, backup: a.id, preBackup: pre.id, full: true, at: (/* @__PURE__ */ new Date()).toISOString() });
    props.deleteProperty("RESTORE_IN_PROGRESS_V16");
    return { ok: true, data: next, relogin: true };
  } catch (error) {
    try {
      Object.keys(rollback).forEach(function(k) {
        rewrite(k, rollback[k]);
      });
      Object.keys(oldSecurity).forEach(function(k) {
        oldSecurity[k].forEach(function(row) {
          secWrite_(ss, k, row);
        });
      });
      snapshot_(ss, d, "rollback-" + req.requestId);
      job.status = "ROLLED_BACK";
      job.error = String(error.message);
      secWrite_(ss, "operations", job);
      props.deleteProperty("RESTORE_IN_PROGRESS_V16");
    } catch (rollbackError) {
      job.status = "RECOVERY_REQUIRED";
      job.error = String(rollbackError.message);
      secWrite_(ss, "operations", job);
    }
    throw error;
  }
}
function recoverFullRestoreV160() {
  return withLock_(function() {
    var props = PropertiesService.getScriptProperties(), id = props.getProperty("RESTORE_IN_PROGRESS_V16");
    if (!id) return { status: "NO_PENDING_RESTORE" };
    var ss = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID")), job = secGet_(ss, "operations", id);
    if (!job) throw Error("Thiếu nhật ký khôi phục");
    var current = latest_(ss).data;
    return fullRestore_(ss, current, { command: "storage.restore", requestId: "recovery-" + Utilities.getUuid(), actor: "script-owner", data: { id: job.preBackup, revision: current.revision, confirm: "RESTORE" } });
  });
}
function storageMaintenanceV16_(ss, d, req) {
  var days = Math.max(90, Math.min(3650, Number(req.data.days) || 90)), cutoff = Date.now() - days * 864e5, sh = ss.getSheetByName("scan_history"), rows = sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : [], remove = [];
  rows.forEach(function(r, i2) {
    var item = JSON.parse(r[0]);
    if (Number.isFinite(Date.parse(item.at)) && Date.parse(item.at) < cutoff) remove.push(i2 + 2);
  });
  var token = signature_(JSON.stringify({ rows: remove, days, user: req.actor }), PropertiesService.getScriptProperties().getProperty("GAS_SECRET"));
  if (req.command === "storage.maintenance.preview") return { ok: true, count: remove.length, days, token };
  if (req.data.confirm !== "CLEANUP" || !equal_(req.data.token, token)) throw Error("CONFLICT: Cần xem trước lại trước khi dọn lịch sử");
  if (!remove.length) return { ok: true, removed: 0 };
  var backup = fullBackup_(ss, d, "Pre-Maintenance", "maintenance-" + req.requestId);
  for (var i = remove.length - 1; i >= 0; i--) sh.deleteRows(remove[i], 1);
  return { ok: true, removed: remove.length, backupId: backup.id };
}

var APPROVAL_COMMANDS_V16_ = ["document.cancel", "commercial.pos", "commercial.fulfill", "commercial.return", "warehouse.transfer.confirm", "warehouse.transfer.dispatch", "warehouse.transfer.receive", "warehouse.transfer.return", "warehouse.transfer.loss", "barcode.stocktake.complete"];
function approvalValueV16_(d, doc) {
  if (doc.operationId) return { amount: doc.estimatedValue, unknown: !!doc.unknownValue };
  var amount = 0, unknown = false;
  (doc.lines || []).forEach(function(l) {
    var qty = l.quantity * (l.ratio || 1), value = l.totalCost ?? qty * (l.unitPrice || 0);
    if (doc.kind === "OUT") {
      var cost = StorvexCore.valuation(StorvexWarehouse.scope(d, doc.warehouseId, l.locationId), l.productId);
      if (cost.unknown || cost.average === null) unknown = true;
      else value = Math.max(value, qty * cost.average);
    }
    amount += value;
  });
  return { amount: unknown ? Number.MAX_SAFE_INTEGER : amount, unknown };
}
function approvalTarget_(ss, d, command, data) {
  var a = data.value || data, r, resource, warehouses = [], amount = 0, unknown = false;
  if (command.indexOf("commercial.") === 0) {
    r = (d.commercialOrders || []).find(function(x) {
      return x.id === a.id;
    }) || a;
    resource = "commercial";
    warehouses = [r.warehouseId];
    amount = (r.lines || []).reduce(function(n, l) {
      return n + (l.quantity || 0) * (l.price || 0);
    }, 0) + (r.freight || 0);
  } else if (command.indexOf("warehouse.transfer.") === 0) {
    r = (d.transfers || []).find(function(x) {
      return x.id === a.id;
    });
    resource = "transfers";
    if (r) {
      warehouses = [r.source, r.destination];
      r.items.forEach(function(l) {
        var v2 = StorvexCore.valuation(StorvexWarehouse.scope(d, r.source, l.from), l.productId), unit = l.dispatched > 0 && l.cost != null ? l.cost / l.dispatched : v2.average;
        if (unit == null) unknown = true;
        else amount += Math.ceil(l.quantity * unit);
      });
    }
  } else if (command === "barcode.stocktake.complete") {
    r = bcLatest_(ss, "stocktake_sessions").find(function(x) {
      return x.id === a.id;
    });
    resource = "stocktake";
    if (r) {
      warehouses = [r.warehouseId];
      r = Object.assign({}, r, { counts: bcLatest_(ss, "stocktake_items").filter(function(x) {
        return x.sessionId === a.id;
      }) });
      r.counts.forEach(function(l) {
        var scoped = StorvexWarehouse.scope(d, r.warehouseId, r.locationId), delta = Math.abs(l.counted - StorvexCore.stock(scoped, l.productId)), v2 = StorvexCore.valuation(scoped, l.productId), reference = v2.average ?? d.products.find(function(p) {
          return p.id === l.productId;
        })?.price;
        if (delta && reference == null) unknown = true;
        else amount += delta * (reference || 0);
      });
    }
  } else {
    r = d.documents.find(function(x) {
      return x.id === a.id;
    });
    resource = r ? StorvexSecurity.resourceFor(r) : "issues";
    if (r) {
      warehouses = [r.warehouseId];
      var v = approvalValueV16_(d, r);
      amount = v.amount;
      unknown = v.unknown;
    }
  }
  if (!r || warehouses.some(function(w) {
    return !w;
  })) throw Error("Không xác định được chứng từ/kho cho phê duyệt");
  if (unknown) amount = Number.MAX_SAFE_INTEGER;
  return { record: r, resource, warehouses, amount, unknown, hash: storageHash_(JSON.stringify({ record: r, amount, unknown })) };
}
function approvalDocument_(ss, d, id) {
  var doc = d.documents.find(function(x) {
    return x.id === id;
  });
  if (doc) return doc;
  var op = secGet_(ss, "operations", id);
  if (!op || !op.command) return null;
  var target = approvalTarget_(ss, d, op.command, op.data);
  return { id: op.id, code: op.code, status: op.status === "APPLIED" ? "POSTED" : "DRAFT", warehouseId: target.warehouses[0], approvalWarehouseIds: target.warehouses, approvalResource: target.resource, financialKind: target.record.kind, recordHash: target.hash, createdBy: op.userId, lines: [{ quantity: 1, unitPrice: target.amount }], operationId: op.id, estimatedValue: target.amount, unknownValue: target.unknown };
}
function operationRequest_(ss, d, req, ctx) {
  var a = req.data || {};
  if (!APPROVAL_COMMANDS_V16_.includes(a.command)) throw Error("Thao tác không hỗ trợ kế hoạch phê duyệt");
  StorvexSecurity.authorize(d, ctx.user, ctx.state, a.command, a.data || {});
  var target = approvalTarget_(ss, d, a.command, a.data || {});
  if (target.warehouses.some(function(w) {
    return !StorvexSecurity.warehouse(ctx.user, w);
  })) throw Error("Không có quyền tại kho");
  var id = "operation-" + req.requestId, old = secGet_(ss, "operations", id);
  if (old && (old.command !== a.command || JSON.stringify(old.data) !== JSON.stringify(a.data || {}))) throw Error("Mã kế hoạch đã dùng với dữ liệu khác");
  if (!old) {
    old = { id, code: "DUYET-" + String(req.requestId).slice(0, 8), userId: ctx.user.id, command: a.command, data: a.data || {}, status: "PENDING", at: (/* @__PURE__ */ new Date()).toISOString() };
    secWrite_(ss, "operations", old);
  }
  var request = Object.assign({}, req, { command: "approval.request", data: { documentId: id } }), out = secApprovalRequest_(ss, request, ctx, d);
  out.value.operationId = id;
  return out;
}
function approvalRequired_(ss, ctx, target) {
  var settings = ctx.state.settings[0] || {}, rules = secRows_(ss, "workflows");
  return target.warehouses.some(function(w) {
    return (settings.approvalWarehouses || []).includes(w) || rules.some(function(r) {
      return r.active !== false && r.warehouseId === w && (target.unknown || target.amount >= r.min && (r.max === null || target.amount < r.max));
    });
  });
}
function operationGate_(ss, d, req, ctx) {
  if (!APPROVAL_COMMANDS_V16_.includes(req.command)) return;
  var target = approvalTarget_(ss, d, req.command, req.data || {});
  if (!approvalRequired_(ss, ctx, target)) return;
  if (req.approvalOperationId) {
    var doc = approvalDocument_(ss, d, req.approvalOperationId), approval = secGet_(ss, "approvals", "approval-" + req.approvalOperationId);
    if (!doc || !approval || approval.status !== "APPROVED" || approval.hash !== approvalHash_(ss, doc, d)) throw Error("APPROVAL_REQUIRED: Kế hoạch chưa được duyệt hoặc dữ liệu đã thay đổi");
    (approval.steps || []).forEach(function(step) {
      (step.votes || []).filter(function(v) {
        return v.decision === "APPROVED";
      }).forEach(function(v) {
        var user = ctx.state.users.find(function(u) {
          return u.id === v.userId;
        });
        if (!StorvexSecurity.can(user, ctx.state, target.resource, "approve", doc, doc.warehouseId)) throw Error("Người duyệt không còn quyền");
      });
    });
    return;
  }
  var out = operationRequest_(ss, d, Object.assign({}, req, { data: { command: req.command, data: req.data } }), ctx);
  throw Error("APPROVAL_REQUIRED: Đã tạo " + out.value.code + "; vào Tài khoản & quyền → Phê duyệt để theo dõi.");
}
function approvalHash_(ss, doc, d) {
  var rules = secRows_(ss, "workflows").filter(function(r) {
    return r.active !== false && (doc.approvalWarehouseIds || [doc.warehouseId]).includes(r.warehouseId);
  }).map(function(r) {
    return { id: r.id, version: r.version };
  }).sort(function(a, b) {
    return a.id.localeCompare(b.id);
  });
  return storageHash_(JSON.stringify({ doc, rules, value: approvalValueV16_(d, doc) }));
}
function publicApprovalResult_(ss, d, ctx, result) {
  var rows = result.rows || [result.value];
  rows.filter(Boolean).forEach(function(x) {
    delete x.hash;
    var doc = approvalDocument_(ss, d, x.documentId), field = doc && (doc.kind === "OUT" || doc.kind === "SALE" || doc.financialKind === "SALE") ? "salePrice" : "cost";
    if (!doc || !StorvexSecurity.can(ctx.user, ctx.state, field, "read", doc, doc.warehouseId)) x.amount = null;
  });
  return result;
}
function finalizeOperationV16_(ss, id) {
  if (!id) return;
  var plan = secGet_(ss, "operations", id);
  if (!plan) return;
  if (plan.status !== "APPLIED") {
    plan.status = "APPLIED";
    plan.appliedRequestId = id;
    secWrite_(ss, "operations", plan);
  }
  var approval = secGet_(ss, "approvals", "approval-" + id);
  if (approval && approval.status !== "EXECUTED") {
    approval.status = "EXECUTED";
    approval.version++;
    secWrite_(ss, "approvals", approval);
  }
}

function statePolicyFingerprint_(ctx) {
  return storageHash_(JSON.stringify({ user: StorvexSecurity.publicUser(ctx.user), roles: ctx.state.roles, groups: ctx.state.groups, departments: ctx.state.departments, delegations: ctx.state.delegations, recordAccess: ctx.state.recordAccess, effective: StorvexSecurity.grants(ctx.user, ctx.state) }));
}
function stateChunks_(raw) {
  var parts = [];
  for (var i = 0; i < raw.length; ) {
    var end = Math.min(i + 22e3, raw.length);
    if (end < raw.length && /[\uD800-\uDBFF]/.test(raw[end - 1])) end--;
    parts.push(raw.slice(i, end));
    i = end;
  }
  return parts;
}
function stateTransport_(ss, req, ctx, result) {
  if (result.relogin) {
    delete result.data;
    return result;
  }
  if (!result.data) return result;
  var raw = JSON.stringify(result.data);
  if (raw.length < 7e5) return result;
  var id = Utilities.getUuid(), sh = ss.getSheetByName("StateV1"), row = sh.getLastRow();
  while (row >= 2 && sh.getRange(row, 1).getValues()[0][0] !== "COMMITTED") row--;
  if (row < 2) throw Error("Không có snapshot để truyền dữ liệu");
  var chunks = stateChunks_(raw), count = chunks.length, record = { id, userId: ctx.user.id, sessionId: req.authDigest, policy: statePolicyFingerprint_(ctx), snapshotRow: row, expires: Date.now() + 18e4, count, length: raw.length, hash: storageHash_(raw) };
  secWrite_(ss, "transports", record);
  try {
    var cache = CacheService.getScriptCache(), values = {};
    for (var i = 0; i < count; i++) values["s16:" + id + ":" + i] = chunks[i];
    cache.putAll(values, 180);
  } catch (ignore) {
  }
  delete result.data;
  result.stateTransfer = { id, count, length: record.length, hash: record.hash };
  return result;
}
function statePart_(ss, d, req, ctx) {
  var a = req.data || {}, t = secGet_(ss, "transports", a.id), index = Number(a.index);
  if (!t || t.userId !== ctx.user.id || t.sessionId !== req.authDigest || t.expires < Date.now()) throw Error("CONFLICT: Phiên tải dữ liệu đã hết hạn, thử lại cùng mã giao dịch.");
  if (!Number.isInteger(index) || index < 0 || index >= t.count || t.policy !== statePolicyFingerprint_(ctx)) throw Error("CONFLICT: Quyền đã thay đổi hoặc phần dữ liệu không hợp lệ");
  var text = null;
  try {
    text = CacheService.getScriptCache().get("s16:" + t.id + ":" + index);
  } catch (ignore) {
  }
  if (text === null) {
    var state = StorvexSecurity.project(readSnapshotRow_(ss, t.snapshotRow), ctx.user, ctx.state), raw = JSON.stringify(state);
    if (storageHash_(raw) !== t.hash) throw Error("CONFLICT: Snapshot hoặc phạm vi quyền đã thay đổi");
    text = stateChunks_(raw)[index];
  }
  return { ok: true, text, index, count: t.count };
}

(function(g) {
  const C = g.StorvexCore, W = g.StorvexWarehouse, M = g.StorvexCommercial, A = g.StorvexAnalytics;
  const types = ["inventory", "expiry", "slow", "debt", "approval", "event", "schedule"];
  const fields = ["quantity", "min", "max", "projected", "days", "balance", "amount", "kind", "action", "status", "productId", "warehouseId"];
  const actions = ["notify", "reorder", "report", "backup"];
  const fail = (s) => {
    throw Error(s);
  }, copy = (x) => JSON.parse(JSON.stringify(x));
  const date = (x) => new Date(new Date(x).getTime() + 7 * 36e5).toISOString().slice(0, 10);
  function schedule(s) {
    if (!s || !["hourly", "daily", "weekly", "monthly"].includes(s.frequency) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.time || "")) fail("Lịch không hợp lệ");
    if (s.frequency === "weekly" && (!Number.isInteger(s.weekday) || s.weekday < 0 || s.weekday > 6)) fail("Thứ không hợp lệ");
    if (s.frequency === "monthly" && (!Number.isInteger(s.day) || s.day < 1 || s.day > 31)) fail("Ngày không hợp lệ");
    return { ...s, timezone: "Asia/Ho_Chi_Minh" };
  }
  function slot(s, now) {
    const x = new Date(new Date(now).getTime() + 7 * 36e5), day = x.toISOString().slice(0, 10), hm = x.toISOString().slice(11, 16);
    if (s.frequency === "hourly") return hm.slice(3) >= s.time.slice(3) ? day + "T" + hm.slice(0, 2) : null;
    if (hm < s.time) return null;
    if (s.frequency === "weekly" && x.getUTCDay() !== s.weekday) return null;
    const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
    if (s.frequency === "monthly" && x.getUTCDate() !== Math.min(s.day, last)) return null;
    return day;
  }
  function quiet(p, now) {
    if (!p?.quiet?.enabled) return false;
    const hm = new Date(new Date(now).getTime() + 7 * 36e5).toISOString().slice(11, 16), { from, to } = p.quiet;
    return from === to || (from < to ? hm >= from && hm < to : hm >= from || hm < to);
  }
  function preferences(p = {}) {
    const q = p.quiet || { enabled: false, from: "22:00", to: "07:00" };
    if (![q.from, q.to].every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x || ""))) fail("Giờ không làm phiền không hợp lệ");
    const channels = {};
    for (const t of [...types, "system"]) channels[t] = { app: p.channels?.[t]?.app !== false, email: !!p.channels?.[t]?.email, push: !!p.channels?.[t]?.push };
    return { channels, quiet: { enabled: !!q.enabled, from: q.from, to: q.to } };
  }
  function rule(v) {
    if (typeof v.name !== "string" || !v.name.trim() || v.name.length > 100 || !types.includes(v.type)) fail("Tên hoặc loại quy tắc không hợp lệ");
    if (!Array.isArray(v.actions) || !v.actions.length || v.actions.length > 4 || v.actions.some((x) => !actions.includes(x))) fail("Hành động không hợp lệ");
    const conditions = v.conditions || [];
    if (conditions.length > 20 || conditions.some((x) => !fields.includes(x.field) || !["eq", "ne", "gt", "gte", "lt", "lte", "contains"].includes(x.op) || !["string", "number", "boolean"].includes(typeof x.value))) fail("Điều kiện không hợp lệ");
    if (v.actions.includes("reorder") && v.type !== "inventory") fail("Đề xuất nhập chỉ dùng cho quy tắc tồn kho");
    const nums = { days: 30, min: 0, target: 50, near: 0, remindHours: 24, approvalHours: 24, escalateHours: 72, priority: 5, ...v.options };
    for (const k of ["days", "min", "target", "near", "remindHours", "approvalHours", "escalateHours", "priority"]) if (!Number.isFinite(Number(nums[k])) || Number(nums[k]) < 0 || Number(nums[k]) > 1e6) fail("Ngưỡng không hợp lệ");
    else nums[k] = Number(nums[k]);
    if (nums.priority > 9 || nums.remindHours < 1) fail("Chu kỳ nhắc tối thiểu 1 giờ; ưu tiên 0–9");
    const report = v.report || { type: "inventory", format: "xlsx", period: "current" };
    if (!["xlsx", "pdf"].includes(report.format) || !["current", "yesterday", "previousMonth", "last7"].includes(report.period || "current")) fail("Cấu hình báo cáo không hợp lệ");
    if (v.actions.includes("report") && !["inventory", "products", "customers", "suppliers", "warehouses", "debts", "trend", "rows", "cash", "aging", "turnover", "stockout", "forecast", "comparison"].includes(report.type)) fail("Loại báo cáo không hợp lệ");
    return { ...copy(v), name: v.name.trim(), active: v.active !== false, conditions, logic: v.logic === "OR" ? "OR" : "AND", options: nums, schedule: schedule(v.schedule || { frequency: "daily", time: "07:00" }), report, channels: { app: v.channels?.app !== false, email: !!v.channels?.email, push: !!v.channels?.push }, recipients: { userIds: [], roleIds: [], groupIds: [], departmentIds: [], ...v.recipients } };
  }
  function matches(v, cs, logic = "AND") {
    const rs = cs.map((c) => {
      const x = v[c.field], y = c.value;
      switch (c.op) {
        case "eq":
          return String(x) === String(y);
        case "ne":
          return String(x) !== String(y);
        case "contains":
          return String(x ?? "").includes(String(y));
        default:
          if (x == null || !Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return false;
          return { gt: Number(x) > Number(y), gte: Number(x) >= Number(y), lt: Number(x) < Number(y), lte: Number(x) <= Number(y) }[c.op];
      }
    });
    return !rs.length || (logic === "OR" ? rs.some(Boolean) : rs.every(Boolean));
  }
  function reorderIndex(d){
    const map=new Map(),get=(w,p)=>{const k=w+"|"+p;if(!map.has(k))map.set(k,{physical:0,incoming:0,reserved:0});return map.get(k);};
    for(const b of W.balances(d).values())get(b.warehouseId,b.productId).physical+=b.qty;
    for(const o of d.commercialOrders||[])if(o.status!=="CANCELLED")for(const l of o.lines){const b=get(o.warehouseId,l.productId),n=Math.max(0,l.quantity-l.fulfilled);if(o.kind==="PURCHASE")b.incoming+=n;else b.reserved+=n;}
    const advanced=d.advanced?.schema===18&&globalThis.StorvexAdvanced?globalThis.StorvexAdvanced.atpIndex(d):null;
    return {get,advanced};
  }
  function reorder(d, pid, wh, target, index=reorderIndex(d)) {
    const {physical,incoming,reserved}=index.get(wh,pid);
    if(index.advanced&&globalThis.StorvexAdvanced.config(d,wh).mode!=="Standard"){
      const b=index.advanced.get(wh,pid);
      return {physical,incoming:b.incoming+b.inTransit,reserved:b.reserved+b.unreservedDemand,projected:b.projected,reorder:Math.max(0,target-b.projected)};
    }
    const projected=physical+incoming-reserved;
    return {physical,incoming,reserved,projected,reorder:Math.max(0,target-projected)};
  }
  function lotBalances(d) {
    if(d.advanced?.schema===18)return d.advanced.stock.map(b=>({...b,ledgerId:b.originId}));
    const meta = new Map((d.inventoryLotTags || []).map((x) => [x.ledgerId, x])), bins = /* @__PURE__ */ new Map(), transit = /* @__PURE__ */ new Map(), removedByDoc = /* @__PURE__ */ new Map();
    for (const l of d.ledger || []) {
      const wh = W.whid(l), key = wh + ":" + l.productId;
      let arr = bins.get(key) || [];
      bins.set(key, arr);
      if (l.quantity > 0) {
        const doc = (d.documents || []).find((x) => x.id === l.docId);
        let left = l.quantity, carried = l.transferId ? transit.get(l.transferId + ":" + l.productId) || [] : doc?.reverseOf ? (removedByDoc.get(doc.reverseOf + ":" + l.productId) || []).map((x) => ({ ...x })) : [];
        while (left > 0 && carried.length) {
          const x = carried[0], take = Math.min(left, x.quantity);
          arr.push({ ...x, warehouseId: wh, locationId: W.locid(l), quantity: take });
          x.quantity -= take;
          left -= take;
          if (!x.quantity) carried.shift();
        }
        if (left) {
          const t = meta.get(l.id) || {};
          arr.push({ id: l.id, ledgerId: l.id, productId: l.productId, warehouseId: wh, locationId: W.locid(l), lotCode: t.lotCode || "", expiry: t.expiry || "", receivedAt: l.createdAt || l.at, quantity: left });
        }
      } else {
        let left = -l.quantity, removed = [];
        const reversal = (d.documents || []).find((x) => x.id === l.docId)?.reverseOf;
        arr.sort((a, b) => (reversal ? Number((d.ledger.find((z) => z.id === b.ledgerId) || {}).docId === reversal) - Number((d.ledger.find((z) => z.id === a.ledgerId) || {}).docId === reversal) : 0) || (a.expiry || "9999").localeCompare(b.expiry || "9999") || String(a.receivedAt).localeCompare(String(b.receivedAt)));
        for (const x of arr) {
          if (W.locid(l) !== x.locationId) continue;
          const take = Math.min(left, x.quantity);
          if (take) {
            removed.push({ ...x, quantity: take });
            x.quantity -= take;
            left -= take;
          }
          if (!left) break;
        }
        if (left > 1e-6) fail("Lịch sử lô không khớp ledger/vị trí");
        removedByDoc.set(l.docId + ":" + l.productId, (removedByDoc.get(l.docId + ":" + l.productId) || []).concat(removed));
        if (l.transferId) transit.set(l.transferId + ":" + l.productId, (transit.get(l.transferId + ":" + l.productId) || []).concat(removed));
      }
    }
    return [...bins.values()].flat().filter((x) => x.quantity > 0);
  }
  function candidates(d, r, now, extra = {}) {
    const day = date(now), out = [], whs = (d.warehouses || []).filter((w) => w.active !== false && (!r.warehouseId || w.id === r.warehouseId));
    const reorderBalances=r.type==="inventory"?reorderIndex(d):null;
    if (r.type === "inventory") for (const w of whs) for (const p of d.products.filter((p2) => p2.active !== false)) {
      const lim = (d.warehouseLimits || []).find((x) => x.productId === p.id && x.warehouseId === w.id) || p, b = reorder(d, p.id, w.id, r.options.target,reorderBalances), min = lim.min ?? r.options.min, max = lim.max ?? null;
      const status = b.physical === 0 ? "OUT" : b.physical < min ? "LOW" : max != null && max > 0 && b.physical > max ? "HIGH" : b.projected <= min ? "COMMITTED_LOW" : b.physical <= min + r.options.near ? "NEAR" : "OK";
      out.push({ key: p.id + ":" + w.id, productId: p.id, warehouseId: w.id, quantity: b.physical, min, max, ...b, status, title: p.name + " · " + w.name, text: "Tồn " + b.physical + "; dự kiến " + b.projected + "; ngưỡng " + min });
    }
    if (r.type === "expiry") for (const x of lotBalances(d)) {
      if (r.warehouseId && x.warehouseId !== r.warehouseId || !x.expiry) continue;
      const days = Math.round((Date.parse(x.expiry) - Date.parse(day)) / 864e5);
      if (days <= r.options.days) out.push({ ...x, key: x.id + ":" + x.warehouseId + ":" + x.locationId, days, status: days < 0 ? "EXPIRED" : "EXPIRING", title: "Lô " + x.lotCode + " · " + (d.products.find((p) => p.id === x.productId)?.name || x.productId), text: "Hạn " + x.expiry + " · còn " + x.quantity });
    }
    if (r.type === "slow") for (const x of A.fifo(d, day, r.warehouseId || "")) {
      const last = d.ledger.filter((l) => l.quantity < 0 && l.productId === x.productId && W.whid(l) === x.warehouseId).map((l) => date(l.createdAt || l.at)).sort().at(-1) || x.receivedDate;
      const idleDays = Math.max(0, (Date.parse(day) - Date.parse(last)) / 864e5);
      if (x.ageDays >= r.options.days && idleDays >= r.options.days) out.push({ ...x, key: x.productId + ":" + x.warehouseId + ":" + x.receivedDate, days: idleDays, status: "SLOW", title: "Hàng chậm luân chuyển", text: (d.products.find((p) => p.id === x.productId)?.name || x.productId) + " · tuổi tồn " + x.ageDays + " ngày" });
    }
    if (r.type === "debt") for (const x of M.report(d, { to: day, warehouseId: r.warehouseId || "" }).debts) {
      if (!x.dueDate || x.balance == null || x.balance <= 0) continue;
      const days = Math.round((Date.parse(day) - Date.parse(x.dueDate)) / 864e5);
      if (days >= -r.options.days) out.push({ ...x, key: x.orderId, days, status: days > 0 ? "OVERDUE" : "DUE", warehouseId: d.commercialOrders.find((o) => o.id === x.orderId)?.warehouseId, title: "Công nợ " + x.code, text: "Còn " + x.balance + " VND · hạn " + x.dueDate });
    }
    if (r.type === "approval") for (const x of extra.approvals || []) {
      const days = (new Date(now) - new Date(x.at)) / 864e5;
      out.push({ key: x.id, id: x.id, documentId: x.documentId, warehouseId: x.warehouseId || "", days, amount: x.amount, status: days * 24 >= r.options.escalateHours ? "ESCALATE" : days * 24 >= r.options.approvalHours ? "OVERDUE" : "PENDING", title: "Chờ duyệt " + (x.code || ""), text: "Yêu cầu đang chờ xử lý", page: "approvals" });
    }
    if (r.type === "event") for (const x of extra.events || []) out.push({ ...x, key: x.id, title: "Sự kiện " + x.action, text: x.code || x.target || "", status: "EVENT" });
    if (r.type === "schedule") out.push({ key: slot(r.schedule, now) || day, status: "SCHEDULE", title: r.name, text: "Tác vụ định kỳ" });
    return out.filter((x) => !(r.type === "inventory" && x.status === "OK") && matches(x, r.conditions, r.logic));
  }
  const vars = ["title", "text", "code", "name", "quantity", "balance", "days", "warehouseId", "status", "reorder"];
  function template(s, values) {
    return String(s).replace(/\{\{([a-zA-Z]+)\}\}/g, (_, k) => vars.includes(k) ? String(values[k] ?? "") : "");
  }
  function reportConfig(r, now) {
    const d = date(now), v = { ...r.report, to: d, warehouseId: r.warehouseId || "" };
    delete v.format;
    delete v.period;
    const sub = (n) => new Date(Date.parse(d) - n * 864e5).toISOString().slice(0, 10);
    if (r.report.period === "yesterday") v.from = v.to = sub(1);
    if (r.report.period === "last7") v.from = sub(6);
    if (r.report.period === "previousMonth") {
      const x = /* @__PURE__ */ new Date(d + "T00:00:00Z");
      v.from = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
      v.to = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), 0)).toISOString().slice(0, 10);
    }
    return v;
  }
  g.StorvexAutomation = { types, fields, actions, date, schedule, slot, quiet, preferences, rule, matches, reorder, lotBalances, candidates, template, vars, reportConfig };
})(globalThis);
(function(g) {
  const C = g.StorvexCore, W = g.StorvexWarehouse, A = g.StorvexAutomation, old = C.action;
  C.action = function(source, cmd, input, ctx = {}) {
    const ret = old(source, cmd, input, ctx); if(source.advanced?.schema===18)return ret; const added = ret.data.ledger.slice(source.ledger.length), warnings = [];
    if (!["document.post", "commercial.pos", "commercial.fulfill", "warehouse.transfer.dispatch"].includes(cmd)) return ret;
    for (const l of added.filter((x) => x.quantity < 0)) {
      const before = { ...ret.data, ledger: ret.data.ledger.slice(0, ret.data.ledger.indexOf(l)) };
      let q = -l.quantity;
      const lots = A.lotBalances(before).filter((x) => x.productId === l.productId && x.warehouseId === W.whid(l) && x.locationId === W.locid(l)).sort((a, b) => (a.expiry || "9999").localeCompare(b.expiry || "9999") || String(a.receivedAt).localeCompare(String(b.receivedAt)));
      for (const x of lots) {
        const take = Math.min(q, x.quantity);
        if (take && x.expiry && x.expiry < A.date(ctx.now || (/* @__PURE__ */ new Date()).toISOString())) warnings.push("Lô " + x.lotCode + " đã hết hạn " + x.expiry);
        q -= take;
        if (q <= 0) break;
      }
    }
    if (warnings.length && ctx.expiryPolicy === "block") throw Error("EXPIRED: " + warnings.join("; "));
    ret.warnings = warnings;
    return ret;
  };
})(globalThis);

var AUTO_KEYS_ = { auRules: "AutomationRulesV17", auTemplates: "NotificationTemplatesV17", auPrefs: "NotificationPrefsV17", auJobs: "AutomationJobsV17", auNotifications: "NotificationsV17", auSubscriptions: "PushSubscriptionsV17", auSignals: "AutomationSignalsV17", auProposals: "ReorderProposalsV17", auState: "AutomationStateV17", auReports: "AutomationReportsV17" };
Object.keys(AUTO_KEYS_).forEach(function(k) {
  SEC_TABLES_[k] = AUTO_KEYS_[k];
});
function autoRows_(ss, key) {
  var sh = secTable_(ss, key);
  return sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().filter(function(r) {
    return String(r[1]).charAt(0) === ":";
  }).map(function(r) {
    return JSON.parse(String(r[1]).slice(1));
  });
}
function autoGet_(ss, key, id) {
  var sh = secTable_(ss, key);
  if (sh.getLastRow() < 2) return null;
  var f = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(id).matchEntireCell(true).useRegularExpression(false).findNext();
  if (!f) return null;
  var v = JSON.parse(String(sh.getRange(f.getRow(), 2).getValues()[0][0]).slice(1));
  Object.defineProperty(v, "_autoRow", { value: f.getRow(), enumerable: false });
  return v;
}
function autoPut_(ss, key, v) {
  var raw = ":" + JSON.stringify(v);
  if (raw.length > 24e3) throw Error("Bản ghi tự động hóa quá lớn");
  var sh = secTable_(ss, key), old = autoGet_(ss, key, v.id);
  if (old) sh.getRange(old._autoRow, 1, 1, 3).setValues([[v.id, raw, (/* @__PURE__ */ new Date()).toISOString()]]);
  else sh.appendRow([v.id, raw, (/* @__PURE__ */ new Date()).toISOString()]);
  SpreadsheetApp.flush();
  return v;
}
function autoNow_() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
function autoId_(v) {
  return storageHash_(JSON.stringify(v));
}
function autoManager_(ctx) {
  return StorvexSecurity.can(ctx.user, ctx.state, "security", "manage");
}
function autoRequire_(ss) {
  if (PropertiesService.getScriptProperties().getProperty("AUTOMATION_SCHEMA_V17") !== "17") throw Error("Chạy setupStorvexV170 trước khi dùng tự động hóa");
}
function autoContext_(ss, userId) {
  var s = secState_(ss), u = s.users.find(function(x) {
    return x.id === userId && x.active !== false && !x.mustChange;
  });
  if (!u) throw Error("PERMISSION: Tài khoản thực thi không còn hiệu lực");
  return { user: u, state: s };
}
function autoReadRule_(r, u, s) {
  var P = StorvexSecurity;
  if (r.warehouseId && !P.warehouse(u, r.warehouseId)) return false;
  var required = { inventory: "inventory", expiry: "inventory", slow: "inventory", debt: "commercial", approval: "inventory", event: "inventory", schedule: "reports" }[r.type];
  return P.can(u, s, required, "read", null, r.warehouseId || void 0);
}
function autoRecipients_(ss, r, s) {
  var a = r.recipients || {};
  return s.users.filter(function(u) {
    return u.active !== false && !u.mustChange && ((a.userIds || []).includes(u.id) || (a.emailList || []).includes(String(u.email || "").toLowerCase()) || (a.roleIds || []).some(function(id) {
      return (u.roleIds || []).includes(id);
    }) || (a.groupIds || []).some(function(id) {
      return (u.groupIds || []).includes(id);
    }) || (a.departmentIds || []).includes(u.departmentId));
  });
}
function autoApprovals_(ss, d, u, s, r) {
  return secRows_(ss, "approvals").filter(function(v) {
    if (v.status !== "PENDING") return false;
    var doc = approvalDocument_(ss, d, v.documentId), P = StorvexSecurity;
    if (!doc || !P.can(u, s, P.resourceFor(doc), "read", P.enriched(s, P.resourceFor(doc), doc), doc.warehouseId)) return false;
    if (r && (Date.now() - Date.parse(v.at)) / 36e5 >= r.options.escalateHours && v.requestedBy !== u.id && ((u.roleIds || []).includes("manager") || P.can(u, s, "security", "manage")) && P.can(u, s, P.resourceFor(doc), "approve", P.enriched(s, P.resourceFor(doc), doc), doc.warehouseId)) return true;
    var first = (v.steps || []).findIndex(function(x) {
      return x.status === "PENDING";
    });
    return (v.steps || []).some(function(x, i) {
      return x.status === "PENDING" && (v.workflowMode === "parallel" || i === first) && (!x.approvers.length || x.approvers.includes(u.id)) && v.requestedBy !== u.id && P.can(u, s, P.resourceFor(doc), "approve", P.enriched(s, P.resourceFor(doc), doc), doc.warehouseId);
    });
  }).map(function(v) {
    var doc = approvalDocument_(ss, d, v.documentId);
    return { id: v.id, documentId: v.documentId, code: v.code, at: v.at, warehouseId: doc.warehouseId };
  });
}
function autoVisibleEvents_(d, u, s, events) {
  var p = StorvexSecurity.project(d, u, s), ids = new Set([].concat(p.documents, p.transfers, p.commercialOrders, p.products).map(function(x) {
    return x.id;
  }));
  return events.filter(function(x) {
    return ids.has(x.target);
  }).map(function(x) {
    return { id: x.id, action: x.action, target: x.target, at: x.at, code: x.code || "" };
  });
}
function autoCandidates_(ss, d, r, u, s, events, now) {
  if (!autoReadRule_(r, u, s)) return [];
  var p = StorvexSecurity.project(d, u, s);
  p.inventoryLotTags = (d.inventoryLotTags || []).filter(function(t) {
    return p.ledger.some(function(l) {
      return l.id === t.ledgerId;
    });
  });
  return StorvexAutomation.candidates(p, r, now, { approvals: autoApprovals_(ss, d, u, s, r), events: autoVisibleEvents_(d, u, s, events || []) });
}
function autoPref_(ss, id) {
  return StorvexAutomation.preferences(autoGet_(ss, "auPrefs", id) || {});
}
function autoTemplate_(ss, r, c) {
  var t = autoGet_(ss, "auTemplates", r.templateId || "default") || { title: "{{title}}", body: "{{text}}" }, A = StorvexAutomation;
  return { title: A.template(t.title, c).slice(0, 180), body: A.template(t.body, c).slice(0, 1500) };
}
function autoJob_(ss, v) {
  var old = autoGet_(ss, "auJobs", v.id);
  if (old) return old;
  if (autoRows_(ss, "auJobs").filter(function(j) {
    return ["PENDING", "RUNNING", "WAITING", "SENDING"].includes(j.status);
  }).length >= 2e3) throw Error("RATE: Hàng đợi đầy, xử lý hoặc dọn tác vụ trước");
  return autoPut_(ss, "auJobs", Object.assign({ status: "PENDING", attempts: 0, nextAt: autoNow_(), at: autoNow_(), priority: 5 }, v));
}
function autoEmit_(ss, r, u, c, now, manual) {
  var signalId = autoId_([r.id, u.id, c.key]), old = autoGet_(ss, "auSignals", signalId), sig = autoId_([c.status]), due = !old || old.signature !== sig || new Date(now) - new Date(old.at) >= r.options.remindHours * 36e5;
  if (!due && !manual) return 0;
  var generation = manual || (old && old.generation || 0) + 1, id = autoId_([signalId, generation]), template = autoTemplate_(ss, r, c);
  var candidate = JSON.parse(JSON.stringify(c));
  delete candidate.amount;
  delete candidate.cost;
  delete candidate.value;
  for (var i = 0; i < r.actions.length; i++) autoJob_(ss, { id: id + "-" + i, kind: r.actions[i], ruleId: r.id, ruleVersion: r.version, userId: u.id, runAs: r.runAs, candidate, channels: r.channels, message: template, priority: r.options.priority, at: now, signalId, generation });
  autoPut_(ss, "auSignals", { id: signalId, ruleId: r.id, signature: sig, generation: manual ? old?.generation || 0 : generation, at: now, active: true });
  return r.actions.length;
}
function autoResolve_(ss, r, seen, now) {
  autoRows_(ss, "auSignals").filter(function(x) {
    return x.ruleId === r.id && x.active && !seen.has(x.id);
  }).forEach(function(x) {
    x.active = false;
    x.signature = "RESOLVED";
    autoPut_(ss, "auSignals", x);
  });
}
function autoRuleRun_(ss, d, r, events, now, manual) {
  var ctx = autoContext_(ss, r.runAs);
  if (!autoManager_(ctx)) throw Error("PERMISSION: Người tạo quy tắc đã mất quyền quản trị");
  var slot = StorvexAutomation.slot(r.schedule, now);
  if (!manual && r.type !== "event" && !slot) return 0;
  var n = 0, seen = /* @__PURE__ */ new Set();
  autoRecipients_(ss, r, ctx.state).forEach(function(u) {
    var cs = autoCandidates_(ss, d, r, u, ctx.state, events, now);
    cs.forEach(function(c) {
      seen.add(autoId_([r.id, u.id, c.key]));
    });
    var cursorKey = "cursor-" + autoId_([r.id, u.id]), cursor = autoGet_(ss, "auState", cursorKey) || { id: cursorKey, offset: 0 };
    var start = cursor.offset < cs.length ? cursor.offset : 0;
    cs.slice(start, start + 100).forEach(function(c) {
      var signalId = autoId_([r.id, u.id, c.key]);
      seen.add(signalId);
      if (r.type === "schedule") {
        c.key = slot || "manual-" + manual;
        c.status = c.key;
      }
      n += autoEmit_(ss, r, u, c, now, manual);
    });
    cursor.offset = start + 100 < cs.length ? start + 100 : 0;
    autoPut_(ss, "auState", cursor);
  });
  if (!["event", "schedule"].includes(r.type)) autoRows_(ss, "auSignals").filter(function(x) {
    return x.ruleId === r.id && x.active && !seen.has(x.id);
  }).forEach(function(x) {
    x.signature = "RESOLVED";
    x.active = false;
    autoPut_(ss, "auSignals", x);
  });
  return n;
}
function autoRevalidate_(ss, d, j) {
  var ctx = autoContext_(ss, j.userId), r = autoGet_(ss, "auRules", j.ruleId);
  if (!r || !r.active || r.version !== j.ruleVersion) throw Error("STALE: Quy tắc đã thay đổi hoặc tắt");
  var owner = autoContext_(ss, r.runAs);
  if (!autoManager_(owner) || !autoRecipients_(ss, r, ctx.state).some(function(u) {
    return u.id === ctx.user.id;
  })) throw Error("PERMISSION: Quy tắc hoặc người nhận không còn hợp lệ");
  var cs = autoCandidates_(ss, d, r, ctx.user, ctx.state, j.kind === "event" ? [j.candidate] : [], autoNow_()), c = cs.find(function(x) {
    return x.key === j.candidate.key;
  });
  if (!c && r.type !== "event" && r.type !== "schedule") throw Error("STALE: Điều kiện đã được giải quyết");
  if (r.type === "event" && !autoVisibleEvents_(d, ctx.user, ctx.state, [j.candidate]).length) throw Error("PERMISSION: Không còn quyền sự kiện");
  return { ctx, rule: r, candidate: c || j.candidate };
}
function autoPerform_(ss, d, j) {
  var v = autoRevalidate_(ss, d, j), u = v.ctx.user, r = v.rule, c = v.candidate, P = StorvexSecurity, pref = autoPref_(ss, u.id), channels = pref.channels[r.type] || pref.channels.system;
  if (j.kind === "notify") {
    var t = autoTemplate_(ss, r, c), id = j.id + "-notice";
    if (r.channels.app && channels.app && !autoGet_(ss, "auNotifications", id)) autoPut_(ss, "auNotifications", { id, userId: u.id, ruleId: r.id, ruleVersion: r.version, kind: r.type, title: t.title, body: t.body, at: autoNow_(), read: false, page: r.type === "approval" ? "approvals" : r.type === "debt" ? "commerce-payments" : r.type === "expiry" ? "automation-lots" : "stock", target: c.documentId || c.orderId || c.productId || c.target || "", warehouseId: c.warehouseId || "", candidate: c });
    for (var k of ["email", "push"]) if (r.channels[k] && channels[k]) autoJob_(ss, { id: j.id + "-" + k, kind: k, ruleId: r.id, ruleVersion: r.version, userId: u.id, runAs: r.runAs, candidate: c, notificationId: id, priority: j.priority });
  } else if (j.kind === "reorder") {
    if (c.projected > c.min || !c.reorder) return;
    if (!P.can(u, v.ctx.state, "commercial", "create", null, c.warehouseId)) throw Error("PERMISSION: Thiếu quyền tạo đề xuất mua");
    var key = autoId_([r.id, u.id, c.productId, c.warehouseId]), prior = autoGet_(ss, "auProposals", key);
    if (!prior || prior.status !== "OPEN") autoPut_(ss, "auProposals", { id: key, ruleId: r.id, userId: u.id, productId: c.productId, warehouseId: c.warehouseId, quantity: c.reorder, physical: c.physical, incoming: c.incoming, reserved: c.reserved, status: "OPEN", at: autoNow_(), version: (prior?.version || 0) + 1 });
  } else if (j.kind === "backup") {
    if (!P.can(u, v.ctx.state, "files", "manage") || !u.warehouseIds.includes("*")) throw Error("PERMISSION: Thiếu quyền sao lưu toàn bộ");
    fullBackup_(ss, d, "Scheduled", j.id);
  } else if (j.kind === "report") {
    if (!P.can(u, v.ctx.state, "reports", "read") || !P.can(u, v.ctx.state, "export", "read")) throw Error("PERMISSION: Thiếu quyền báo cáo/xuất");
    j.status = "WAITING";
    j.nextAt = autoNow_();
    autoPut_(ss, "auJobs", j);
    return "WAITING";
  } else if (j.kind === "email") {
    if (!channels.email || !r.channels.email) return;
    if (StorvexAutomation.quiet(pref, autoNow_())) throw Error("DEFER: Không làm phiền");
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(u.email || "")) throw Error("PERMANENT: Người nhận chưa có email hợp lệ");
    if (MailApp.getRemainingDailyQuota() < 1) throw Error("QUOTA: Hết hạn mức email");
    var m = j.reportReady ? { title: "Báo cáo đã sẵn sàng", body: "Mở mục Báo cáo tự động trong Storvex để tải bản xuất riêng của bạn." } : autoTemplate_(ss, r, c), appUrl = autoAppUrl_(), escape = function(x) {
      return String(x).replace(/[&<>"']/g, function(ch) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
      });
    };
    j.status = "SENDING";
    j.startedAt = autoNow_();
    autoPut_(ss, "auJobs", j);
    try {
      MailApp.sendEmail({ to: u.email, subject: "Storvex · " + m.title, body: m.body + "\nMở Storvex để xem theo quyền hiện tại. " + appUrl, htmlBody: "<h2>Storvex</h2><h3>" + escape(m.title) + "</h3><p>" + escape(m.body) + "</p><p>" + (appUrl ? '<a href="' + escape(appUrl) + '">Mở Storvex</a>' : "Mở Storvex để xem theo quyền hiện tại.") + "</p>", name: "Storvex" });
    } catch (e) {
      throw Error("UNKNOWN: Chưa xác định email đã gửi; kiểm tra thủ công trước khi gửi lại");
    }
  } else if (j.kind === "push") {
    if (!channels.push || !r.channels.push) return;
    if (StorvexAutomation.quiet(pref, autoNow_())) throw Error("DEFER: Không làm phiền");
    j.status = "WAITING";
    j.nextAt = autoNow_();
    autoPut_(ss, "auJobs", j);
    return "WAITING";
  }
  return "DONE";
}
function autoProcess_(ss, d, max) {
  var now = Date.now(), jobs = autoRows_(ss, "auJobs").filter(function(j) {
    return ["PENDING", "RETRY", "RUNNING", "SENDING"].includes(j.status) && Date.parse(j.nextAt) <= now && (!["RUNNING","SENDING"].includes(j.status)||Date.parse(j.leaseUntil)<=now);
  }).sort(function(a, b) {
    return b.priority - a.priority || a.at.localeCompare(b.at);
  }).slice(0, max || 8), done = 0;
  jobs.forEach(function(j) {
    if (["RUNNING", "SENDING"].includes(j.status) && Date.parse(j.leaseUntil) > Date.now()) return;
    if (j.status === "SENDING") {
      j.status = "UNKNOWN";
      j.error = "Chưa xác định kết quả gửi sau gián đoạn";
      autoPut_(ss, "auJobs", j);
      return;
    }
    try {
      j.status = "RUNNING";
      j.attempts++;
      j.leaseUntil = new Date(Date.now() + 18e4).toISOString();
      autoPut_(ss, "auJobs", j);
      var st = autoPerform_(ss, d, j);
      j.status = st || "DONE";
      j.completedAt = autoNow_();
      j.error = "";
      done++;
    } catch (e) {
      j.error = String(e.message || e).slice(0, 250);
      var permanent = /^(PERMISSION|PERMANENT|STALE):/.test(j.error);
      if(/^(QUOTA|DEFER):/.test(j.error))j.attempts=Math.max(0,j.attempts-1);
      j.status = j.error.indexOf("UNKNOWN:") === 0 ? "UNKNOWN" : permanent ? "CANCELLED" : j.attempts >= 5 ? "FAILED" : "RETRY";
      j.nextAt = new Date(Date.now() + (/^(QUOTA|DEFER):/.test(j.error) ? 36e5 : Math.min(36e5, 3e4 * Math.pow(2, j.attempts)))).toISOString();
    }
    autoPut_(ss, "auJobs", j);
  });
  return done;
}
function autoSweep_(ss, d) {
  var state = autoGet_(ss, "auState", "scheduler") || { id: "scheduler", auditOffset: d.audit.length }, events = d.audit.slice(state.auditOffset, state.auditOffset + 100);
  var rules = autoRows_(ss, "auRules").filter(function(r2) {
    return r2.active && !r2.testOnly;
  }).slice(0, 100), now = autoNow_(), n = 0;
  var startRule = state.ruleOffset || 0, deadline = Date.now() + 18e3, processedRules = 0;
  for (var ri = startRule; ri < rules.length; ri++) {
    var r = rules[ri];
    try {
      n += autoRuleRun_(ss, d, r, events, now, false);
    } catch (e) {
      autoPut_(ss, "auState", { id: "error-" + r.id, at: now, error: String(e.message || e).slice(0, 250) });
    }
    processedRules++;
    if (Date.now() > deadline) break;
  }
  state.ruleOffset = startRule + processedRules < rules.length ? startRule + processedRules : 0;
  state.auditOffset = state.ruleOffset ? state.auditOffset : Math.min(d.audit.length, state.auditOffset + events.length);
  state.at = now;
  state.enqueued = n;
  autoPut_(ss, "auState", state);
  return n;
}
function runStorvexAutomation() {
  var result = withLock_(function() {
    var p2 = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.openById(p2.getProperty("SPREADSHEET_ID"));
    autoRequire_(ss);
    if (p2.getProperty("RESTORE_IN_PROGRESS_V16")) return { paused: true };
    var setting = autoGet_(ss, "auState", "settings") || {};
    if (setting.paused) return { paused: true };
    var d = latest_(ss).data;
    var queued = autoSweep_(ss, d), done = autoProcess_(ss, d, 8);
    return { queued, processed: done };
  });
  if (result.paused) return result;
  var p = PropertiesService.getScriptProperties(), url = p.getProperty("AUTOMATION_DISPATCH_URL"), key = p.getProperty("AUTOMATION_DISPATCH_SECRET");
  if (url && key && /^https:\/\//.test(url)) try {
    UrlFetchApp.fetch(url, { method: "post", headers: { Authorization: "Bearer " + key }, muteHttpExceptions: true });
  } catch (e) {
    console.error("Automation dispatcher unavailable");
  }
  return result;
}
function installStorvexAutomationTrigger() {
  var all = ScriptApp.getProjectTriggers().filter(function(t) {
    return t.getHandlerFunction() === "runStorvexAutomation";
  });
  for (var i = 1; i < all.length; i++) ScriptApp.deleteTrigger(all[i]);
  if (!all.length) ScriptApp.newTrigger("runStorvexAutomation").timeBased().everyMinutes(1).create();
  return "Automation trigger installed (every minute, Google timing/quota applies)";
}
function removeStorvexAutomationTrigger() {
  ScriptApp.getProjectTriggers().filter(function(t) {
    return t.getHandlerFunction() === "runStorvexAutomation";
  }).forEach(ScriptApp.deleteTrigger);
  return "Removed automation triggers only";
}
function setupStorvexV170() {
  withLock_(function() {
    var p = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.openById(p.getProperty("SPREADSHEET_ID"));
    if (!p.getProperty("RELEASE_BACKUP_V170")) {
      var f = ss.copy("Storvex-before-v170-" + Date.now());
      DriveApp.getFileById(f.getId()).moveTo(DriveApp.getFolderById(p.getProperty("DRIVE_FOLDER_ID")));
      p.setProperty("RELEASE_BACKUP_V170", f.getId());
    }
  });
  setupStorvexV160();
  return withLock_(function() {
    var p = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.openById(p.getProperty("SPREADSHEET_ID"));
    Object.keys(AUTO_KEYS_).forEach(function(k) {
      var sh = ss.getSheetByName(AUTO_KEYS_[k]) || ss.insertSheet(AUTO_KEYS_[k]);
      if (!sh.getLastRow()) {
        sh.appendRow(["ID", "JSON", "UpdatedAt"]);
        sh.setFrozenRows(1);
      }
    });
    if (!autoGet_(ss, "auTemplates", "default")) autoPut_(ss, "auTemplates", { id: "default", name: "Mặc định", title: "{{title}}", body: "{{text}}", version: 1 });
    if (!autoGet_(ss, "auRules", "builtin-approval")) autoPut_(ss, "auRules", Object.assign(StorvexAutomation.rule({ name: "Chứng từ chờ duyệt", type: "approval", actions: ["notify"], channels: { app: true }, schedule: { frequency: "daily", time: "00:00" }, recipients: { roleIds: ["super", "administrator", "manager", "operator", "accountant", "viewer"] }, options: { remindHours: 24 } }), { id: "builtin-approval", active: true, runAs: "user-root", createdBy: "user-root", version: 1 }));
    if (!autoGet_(ss, "auState", "scheduler")) autoPut_(ss, "auState", { id: "scheduler", auditOffset: latest_(ss).data.audit.length });
    if (!autoGet_(ss, "auState", "settings")) autoPut_(ss, "auState", { id: "settings", paused: false, expiryPolicy: "warn", version: 1 });
    p.setProperty("AUTOMATION_SCHEMA_V17", "17");
    p.setProperty("STORVEX_RELEASE", "1.7.0");
    return { status: "APPLIED_OR_VERIFIED", version: "1.7.0", backupId: p.getProperty("RELEASE_BACKUP_V170") };
  });
}
function autoPolicy_(u, s) {
  return autoId_([StorvexSecurity.grants(u, s), u.warehouseIds, u.departmentId, u.groupIds, s.recordAccess]);
}
function autoPauseForRestore_(ss) {
  if (PropertiesService.getScriptProperties().getProperty("AUTOMATION_SCHEMA_V17") !== "17") return;
  autoRows_(ss, "auJobs").filter(function(j) {
    return !["DONE", "CANCELLED"].includes(j.status);
  }).forEach(function(j) {
    j.status = "CANCELLED";
    j.error = "Hủy tác vụ trước restore để không gửi lại";
    autoPut_(ss, "auJobs", j);
  });
  var setting = autoGet_(ss, "auState", "settings") || { id: "settings", version: 0 };
  setting.paused = true;
  setting.version++;
  autoPut_(ss, "auState", setting);
}
function autoSecurityEvent_(ss, event) {
  if (PropertiesService.getScriptProperties().getProperty("AUTOMATION_SCHEMA_V17") !== "17") return;
  if (event.command === "approval.decide" && event.after && event.after.requestedBy && autoPref_(ss, event.after.requestedBy).channels.approval.app) {
    var a = event.after, id = "approval-result-" + event.requestId;
    if (!autoGet_(ss, "auNotifications", id)) autoPut_(ss, "auNotifications", { id, userId: a.requestedBy, system: true, kind: "approval", title: "Cập nhật yêu cầu phê duyệt", body: "Trạng thái: " + a.status, approvalId: a.id, page: "approvals", target: a.documentId, at: autoNow_(), read: false });
  }
}
function autoAppUrl_() {
  var url = PropertiesService.getScriptProperties().getProperty("AUTOMATION_DISPATCH_URL") || "", m = url.match(/^(https:\/\/[^/]+)\//);
  return m ? m[1] + "/?notification=1" : "";
}

function autoCommand_(ss, d, req, ctx) {
  autoRequire_(ss);
  var a = req.data || {}, cmd = req.command, A = StorvexAutomation, P = StorvexSecurity, u = ctx.user, s = ctx.state, manager = autoManager_(ctx), now = autoNow_();
  function admin() {
    if (!manager) throw Error("PERMISSION: Chỉ quản trị được cấu hình tự động hóa");
  }
  function page(rows2) {
    var offset = Number(a.offset || 0), limit = Math.min(100, Math.max(1, Number(a.limit) || 50));
    if (!Number.isInteger(offset) || offset < 0) throw Error("Offset không hợp lệ");
    return { ok: true, rows: rows2.slice(offset, offset + limit), total: rows2.length, nextOffset: offset + limit < rows2.length ? offset + limit : null };
  }
  function save(key, value) {
    value.id = value.id || "auto-" + req.requestId;
    var old2 = value.id ? autoGet_(ss, key, value.id) : null, fingerprint = autoId_([cmd, a]);
    if (old2?.requestId === req.requestId) {
      if (old2.fingerprint !== fingerprint) throw Error("Mã yêu cầu đã dùng với dữ liệu khác");
      return { ok: true, value: old2, duplicate: true };
    }
    secVersion_(old2, value);
    value.id = value.id || Utilities.getUuid();
    value.version = (old2?.version || 0) + 1;
    value.requestId = req.requestId;
    value.fingerprint = fingerprint;
    secAudit_(ss, req, u, old2, value, "INTENT");
    autoPut_(ss, key, value);
    secAudit_(ss, req, u, old2, value);
    return { ok: true, value };
  }
  if(cmd==="automation.diagnostics"){
    admin();
    var jobs=autoRows_(ss,"auJobs"), counts={}, channels={};
    jobs.forEach(j=>{counts[j.status]=(counts[j.status]||0)+1;var k=j.kind+":"+j.status;channels[k]=(channels[k]||0)+1;});
    var quota=null,trigger=null;try{quota=MailApp.getRemainingDailyQuota();}catch(ignore){}
    try{trigger=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==="runStorvexAutomation").length;}catch(ignore){}
    return {ok:true,counts,channels,quota,trigger,scheduler:autoGet_(ss,"auState","scheduler"),dispatcherConfigured:!!PropertiesService.getScriptProperties().getProperty("AUTOMATION_DISPATCH_URL"),unknown:jobs.filter(j=>j.status==="UNKNOWN").map(j=>({id:j.id,kind:j.kind,at:j.at})),checkedAt:now};
  }
  if (cmd === "automation.overview") return { ok: true, manager, settings: manager ? autoGet_(ss, "auState", "settings") : null, scheduler: manager ? autoGet_(ss, "auState", "scheduler") : null, users: manager ? s.users.filter(function(x) {
    return x.active !== false;
  }).map(P.publicUser) : [], roles: manager ? s.roles.map(function(x) {
    return { id: x.id, name: x.name };
  }) : [], groups: manager ? s.groups : [], departments: manager ? s.departments : [], warehouses: P.project(d, u, s).warehouses, rules: manager ? autoRows_(ss, "auRules").filter(function(r2) {
    return !r2.testOnly;
  }) : [], templates: manager ? autoRows_(ss, "auTemplates") : [], preferences: autoPref_(ss, u.id), preferenceVersion: autoGet_(ss, "auPrefs", u.id)?.version || 0, channels: { email: typeof MailApp !== "undefined", dispatcher: !!PropertiesService.getScriptProperties().getProperty("AUTOMATION_DISPATCH_URL") } };
  if (cmd === "automation.rule.save") {
    admin();
    if (autoRows_(ss, "auRules").length >= 100 && !a.id) throw Error("Tối đa 100 quy tắc");
    var v = A.rule(a);
    if (v.warehouseId && !d.warehouses.some(function(w) {
      return w.id === v.warehouseId && P.warehouse(u, w.id);
    })) throw Error("Kho không hợp lệ");
    for (var k of ["userIds", "roleIds", "groupIds", "departmentIds"]) if (!Array.isArray(v.recipients[k]) || v.recipients[k].length > 100) throw Error("Người nhận không hợp lệ");
    if (!Array.isArray(v.recipients.emailList || []) || (v.recipients.emailList || []).length > 50) throw Error("Danh sách email không hợp lệ");
    v.recipients.emailList = (v.recipients.emailList || []).map(function(x) {
      return String(x).trim().toLowerCase();
    });
    if (v.recipients.emailList.some(function(email) {
      return !s.users.some(function(x) {
        return x.active !== false && String(x.email || "").toLowerCase() === email;
      });
    })) throw Error("Email cần thuộc tài khoản đang hoạt động để áp dụng đúng quyền");
    if (!Object.values(v.recipients).some(function(x) {
      return x.length;
    })) throw Error("Chọn ít nhất một người nhận");
    if (v.actions.includes("backup") && (!u.roleIds.includes("super") || !u.warehouseIds.includes("*"))) throw Error("Chỉ super admin được lập lịch backup");
    v.runAs = u.id;
    v.createdBy = u.id;
    return save("auRules", v);
  }
  if (cmd === "automation.rule.preview") {
    admin();
    var r = A.rule(a), rows = autoCandidates_(ss, d, r, u, s, d.audit.slice(-20), now);
    return { ok: true, rows: rows.slice(0, 100), total: rows.length, dryRun: true };
  }
  if (cmd === "automation.rule.run") {
    admin();
    var r = autoGet_(ss, "auRules", a.id);
    if (!r || !r.active) throw Error("Quy tắc không hoạt động");
    var seen = autoGet_(ss, "auState", "manual-" + req.requestId);
    if (seen) {
      if (seen.ruleId !== r.id || seen.actor !== u.id) throw Error("Mã yêu cầu đã dùng cho quy tắc khác");
      return { ok: true, queued: seen.queued, duplicate: true };
    }
    var n = autoRuleRun_(ss, d, r, d.audit.slice(-20), now, req.requestId);
    autoPut_(ss, "auState", { id: "manual-" + req.requestId, ruleId: r.id, actor: u.id, queued: n, at: now });
    return { ok: true, queued: n };
  }
  if (cmd === "automation.tick") {
    admin();
    return { ok: true, queued: autoSweep_(ss, d), processed: autoProcess_(ss, d, 5) };
  }
  if (cmd === "automation.settings.save") {
    admin();
    if (!["warn", "block"].includes(a.expiryPolicy)) throw Error("Chính sách hạn dùng không hợp lệ");
    return save("auState", { id: "settings", paused: !!a.paused, expiryPolicy: a.expiryPolicy, version: a.version });
  }
  if (cmd === "automation.template.save") {
    admin();
    if (!a.name || String(a.title).length > 180 || String(a.body).length > 1500) throw Error("Mẫu quá dài hoặc thiếu tên");
    var unknown = (String(a.title) + " " + String(a.body)).match(/\{\{([^}]+)\}\}/g) || [];
    if (unknown.some(function(x) {
      return !A.vars.includes(x.slice(2, -2));
    })) throw Error("Biến mẫu không hỗ trợ");
    return save("auTemplates", { id: a.id, name: String(a.name).slice(0, 100), title: String(a.title), body: String(a.body), version: a.version });
  }
  if (cmd === "automation.template.test") {
    admin();
    if (!autoGet_(ss, "auTemplates", a.templateId)) throw Error("Không có mẫu");
    var r = Object.assign(A.rule({ name: "Gửi thử mẫu", type: "schedule", actions: ["notify"], templateId: a.templateId, recipients: { userIds: [u.id] }, channels: { app: true, email: true, push: true }, schedule: { frequency: "daily", time: "00:00" } }), { id: "test-template-" + u.id, runAs: u.id, version: 1, testOnly: true });
    autoPut_(ss, "auRules", r);
    var n = autoRuleRun_(ss, d, r, [], now, req.requestId);
    return { ok: true, queued: n };
  }
  if (cmd === "notifications.preferences.save") {
    var pref = A.preferences(a);
    pref.id = u.id;
    pref.version = a.version;
    return save("auPrefs", pref);
  }
  if (cmd === "notifications.list") {
    var rs = autoRows_(ss, "auNotifications").filter(function(n2) {
      return n2.userId === u.id;
    }).map(function(n2) {
      if (n2.reportReady) {
        var report2 = autoGet_(ss, "auReports", n2.target);
        if (!report2 || report2.userId !== u.id || report2.policy !== autoPolicy_(u, s)) return null;
        return { id: n2.id, title: "Báo cáo đã sẵn sàng", body: "Mở Báo cáo tự động để tải bản xuất riêng của bạn.", kind: n2.kind, at: n2.at, read: n2.read, page: "automation-reports", target: n2.target };
      }
      if (n2.system) {
        var ap = secGet_(ss, "approvals", n2.approvalId), doc = ap && approvalDocument_(ss, d, ap.documentId);
        if (!doc || !P.can(u, s, P.resourceFor(doc), "read", P.enriched(s, P.resourceFor(doc), doc), doc.warehouseId)) return null;
        return { id: n2.id, title: n2.title, body: "Trạng thái: " + ap.status, kind: n2.kind, at: n2.at, read: n2.read, page: n2.page, target: n2.target };
      }
      var r2 = autoGet_(ss, "auRules", n2.ruleId);
      if (!r2 || !autoReadRule_(r2, u, s)) return null;
      var cs = autoCandidates_(ss, d, r2, u, s, r2.type === "event" ? [n2.candidate] : [], now), c = cs.find(function(x) {
        return x.key === n2.candidate.key;
      }), msg = c ? autoTemplate_(ss, r2, c) : { title: "Thông báo đã xử lý hoặc dữ liệu đã thay đổi", body: "Mở màn hình nghiệp vụ để xem thông tin hiện tại." };
      return { id: n2.id, title: msg.title, body: msg.body, kind: n2.kind, at: n2.at, read: n2.read, page: n2.page, target: n2.target, warehouseId: n2.warehouseId };
    }).filter(Boolean).sort(function(x, y) {
      return y.at.localeCompare(x.at);
    });
    var unread = rs.filter(function(n2) {
      return !n2.read;
    }).length;
    rs = rs.filter(function(n2) {
      return (!a.unread || !n2.read) && (!a.kind || n2.kind === a.kind) && (!a.from || n2.at.slice(0, 10) >= a.from) && (!a.to || n2.at.slice(0, 10) <= a.to) && (!a.q || (n2.title + " " + n2.body).toLocaleLowerCase("vi").includes(String(a.q).toLocaleLowerCase("vi")));
    });
    return Object.assign(page(rs), { unread });
  }
  if (cmd === "notifications.read") {
    var rows = a.all ? autoRows_(ss, "auNotifications").filter(function(n2) {
      return n2.userId === u.id;
    }) : [autoGet_(ss, "auNotifications", a.id)];
    rows.forEach(function(n2) {
      if (!n2 || n2.userId !== u.id) throw Error("Thông báo không thuộc tài khoản");
      n2.read = true;
      autoPut_(ss, "auNotifications", n2);
    });
    return { ok: true };
  }
  if (cmd === "automation.jobs") {
    var rs = autoRows_(ss, "auJobs").filter(function(j2) {
      return manager || j2.userId === u.id;
    }).sort(function(x, y) {
      return y.at.localeCompare(x.at);
    }).map(function(j2) {
      return { id: j2.id, kind: j2.kind, status: j2.status, at: j2.at, userId: j2.userId, ruleId: j2.ruleId, attempts: j2.attempts, nextAt: j2.nextAt, completedAt: j2.completedAt || "", startedAt: j2.startedAt || "", error: j2.error || "", pushAccepted:j2.pushAccepted??null, pushExpired:j2.pushExpired??null, priority: j2.priority };
    });
    return page(rs.filter(function(j2) {
      return !a.status || j2.status === a.status;
    }));
  }
  if (cmd === "automation.job.control") {
    admin();
    var j = autoGet_(ss, "auJobs", a.id);
    if (!j) throw Error("Không có tác vụ");
    if (["RUNNING", "SENDING", "DISPATCHING"].includes(j.status) && Date.parse(j.leaseUntil) > Date.now()) throw Error("Tác vụ đang thực thi, không được thay đổi");
    if (a.control === "cancel" && ["PENDING","RETRY","WAITING","PAUSED","FAILED"].includes(j.status)) j.status = "CANCELLED";
    else if (a.control === "pause" && ["PENDING", "RETRY", "WAITING"].includes(j.status)) j.status = "PAUSED";
    else if (a.control === "retry" && ["FAILED", "PAUSED", "UNKNOWN"].includes(j.status)) {
      if (j.status === "UNKNOWN" && a.confirm !== "RESEND") throw Error("Cần xác nhận RESEND sau khi kiểm tra kết quả gửi");
      j.status = "PENDING";
      j.attempts = 0;
      j.nextAt = now;
    } else throw Error("Không thể chuyển trạng thái này");
    autoPut_(ss, "auJobs", j);
    secAudit_(ss, req, u, null, { id: j.id, status: j.status });
    return { ok: true };
  }
  if (cmd === "automation.cleanup") {
    admin();
    if (a.confirm !== "CLEANUP") throw Error("Cần xác nhận CLEANUP");
    var cutoff = Date.now() - 90 * 864e5, n = 0;
    ["auJobs", "auNotifications", "auSignals"].forEach(function(key) {
      var sh = secTable_(ss, key), rows2 = autoRows_(ss, key);
      for (var i = rows2.length - 1; i >= 0; i--) {
        var v2 = rows2[i];
        if (Date.parse(v2.at) < cutoff && (key === "auNotifications" ? v2.read : key === "auSignals" ? !v2.active : ["DONE", "CANCELLED"].includes(v2.status))) {
          sh.deleteRows(i + 2, 1);
          n++;
        }
      }
    });
    secAudit_(ss, req, u, null, { removed: n });
    return { ok: true, removed: n };
  }
  if (cmd === "automation.reports") return page(autoRows_(ss, "auReports").filter(function(x) {
    return x.userId === u.id;
  }).map(function(x) {
    return { id: x.id, name: x.name, at: x.at };
  }));
  if (cmd === "automation.report.file") {
    var report = autoGet_(ss, "auReports", a.id), policy = autoPolicy_(u, s);
    if (!report || report.userId !== u.id || report.policy !== policy || !P.can(u, s, "export", "read") || !P.can(u, s, "reports", "read")) throw Error("PERMISSION: Báo cáo không thuộc tài khoản hoặc quyền đã thay đổi; tạo lại báo cáo");
    var media = storageMedia_(ss).find(function(m) {
      return m.id === report.mediaId && !m.deleted;
    });
    if (!media) throw Error("File không còn tồn tại");
    return { ok: true, name: media.name, mime: media.mime, base64: Utilities.base64Encode(DriveApp.getFileById(media.fileId).getBlob().getBytes()) };
  }
  if (cmd === "automation.proposals") {
    var rs = autoRows_(ss, "auProposals").filter(function(v2) {
      return v2.userId === u.id && P.can(u, s, "commercial", "read", v2, v2.warehouseId) && P.can(u, s, "inventory", "read", v2, v2.warehouseId);
    });
    return page(rs.map(function(v2) {
      if (v2.status !== "OPEN") return v2;
      var r2 = autoGet_(ss, "auRules", v2.ruleId);
      if (!r2 || !r2.active) return Object.assign({}, v2, { status: "STALE" });
      var b = A.reorder(P.project(d, u, s), v2.productId, v2.warehouseId, r2.options.target);
      return Object.assign({}, v2, { quantity: b.reorder, physical: b.physical, incoming: b.incoming, reserved: b.reserved });
    }));
  }
  if (cmd === "automation.proposal.close") {
    var v = autoGet_(ss, "auProposals", a.id);
    if (!v || v.userId !== u.id || !P.can(u, s, "commercial", "create", null, v.warehouseId)) throw Error("Không có quyền đề xuất");
    secVersion_(v, a);
    v.status = "CLOSED";
    v.version++;
    autoPut_(ss, "auProposals", v);
    secAudit_(ss, req, u, null, { id: v.id, status: v.status });
    return { ok: true };
  }
  if (cmd === "automation.subscription.save") {
    var sub = a.subscription || {}, url = String(sub.endpoint || "");
    if (!/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\//.test(url) || url.length > 2e3 || !sub.keys || !/^[-_a-zA-Z0-9]{80,160}$/.test(sub.keys.p256dh || "") || !/^[-_a-zA-Z0-9]{16,64}$/.test(sub.keys.auth || "")) throw Error("Push subscription không hợp lệ hoặc endpoint không được hỗ trợ");
    var id = autoId_(url), old = autoGet_(ss, "auSubscriptions", id);
    autoPut_(ss, "auSubscriptions", { id, userId: u.id, subscription: sub, active: true, device: String(req.device || "").slice(0, 120), at: now });
    return { ok: true, id };
  }
  if (cmd === "automation.subscriptions") return { ok: true, rows: autoRows_(ss, "auSubscriptions").filter(function(x) {
    return x.userId === u.id;
  }).map(function(x) {
    return { id: x.id, active: x.active, device: x.device, at: x.at };
  }) };
  if (cmd === "automation.subscription.revoke") {
    var v = autoGet_(ss, "auSubscriptions", a.id);
    if (!v || v.userId !== u.id) throw Error("Thiết bị không thuộc tài khoản");
    v.active = false;
    autoPut_(ss, "auSubscriptions", v);
    return { ok: true };
  }
  if (cmd === "automation.lots") {
    if (!P.can(u, s, "inventory", "read")) throw Error("Thiếu quyền xem kho");
    var p = P.project(d, u, s);
    p.inventoryLotTags = (d.inventoryLotTags || []).filter(function(t) {
      return p.ledger.some(function(l2) {
        return l2.id === t.ledgerId;
      });
    });
    return page(A.lotBalances(p));
  }
  if (cmd === "automation.lot.save") {
    if (!P.can(u, s, "inventory", "manage")) throw Error("Cần quyền quản lý tồn để gắn lô");
    var oldTag = d.audit.find(function(x) {
      return x.id === req.requestId;
    });
    if (oldTag) {
      if (oldTag.actor !== u.id || oldTag.fingerprint !== autoId_(a)) throw Error("Mã yêu cầu đã dùng với dữ liệu khác");
      return { ok: true, duplicate: true };
    }
    if (a.revision !== d.revision) throw Error("CONFLICT: Tồn kho đã đổi");
    var l = d.ledger.find(function(x) {
      return x.id === a.ledgerId && x.quantity > 0;
    });
    if (!l || !P.can(u,s,"inventory","manage",null,WHS_(l))) throw Error("Không có quyền ledger");
    var index = d.ledger.indexOf(l);
    if (d.ledger.slice(index + 1).some(function(x) {
      return x.productId === l.productId && WHS_(x) === WHS_(l) && StorvexWarehouse.locid(x) === StorvexWarehouse.locid(l) && x.quantity < 0;
    })) throw Error("Lô đã phát sinh xuất: không sửa hồi tố hạn/lô");
    if (!a.lotCode || String(a.lotCode).length > 80 || !/^\d{4}-\d{2}-\d{2}$/.test(a.expiry || "") || StorvexAutomation.date(a.expiry + "T00:00:00Z") !== a.expiry) throw Error("Mã lô hoặc hạn dùng không hợp lệ");
    var next = JSON.parse(JSON.stringify(d));
    next.inventoryLotTags = (next.inventoryLotTags || []).filter(function(t) {
      return t.ledgerId !== l.id;
    });
    next.inventoryLotTags.push({ ledgerId: l.id, lotCode: String(a.lotCode), expiry: a.expiry });
    if(next.advanced){
      var buckets=next.advanced.stock.filter(b=>b.originId===l.id);
      if(!buckets.length||buckets.some(b=>b.serial||b.lotCode&&(b.lotCode!==String(a.lotCode)||b.expiry!==a.expiry)))throw Error("Lô đã được phân loại; sử dụng Kho nâng cao, không sửa hồi tố.");
      buckets.forEach(b=>{b.lotCode=String(a.lotCode);b.expiry=a.expiry;});
      next.advanced.events.push({id:req.requestId,kind:"TAG",warehouseId:WHS_(l),locationId:StorvexWarehouse.locid(l),productId:l.productId,at:now,pieces:JSON.parse(JSON.stringify(buckets))});
    }
    next.revision++;
    next.audit.push({ id: req.requestId, at: now, actor: u.id, action: "LOT_TAG", target: l.productId, summary: "Gắn lô/hạn dùng", fingerprint: autoId_(a) });
    snapshot_(ss, next, req.requestId);
    secAudit_(ss, req, u, null, { ledgerId: l.id, lotCode: a.lotCode, expiry: a.expiry });
    return { ok: true };
  }
  throw Error("Lệnh tự động hóa không hợp lệ");
}
function WHS_(l) {
  return StorvexWarehouse.whid(l);
}
function autoDispatch_(ss, d, req) {
  autoRequire_(ss);
  var a = req.data || {}, now = Date.now();
  if (PropertiesService.getScriptProperties().getProperty("RESTORE_IN_PROGRESS_V16")) throw Error("Đang khôi phục");
  if (req.command === "internal.automation.claim") {
    if ((autoGet_(ss, "auState", "settings") || {}).paused) return { ok: true, job: null };
    var j = autoRows_(ss, "auJobs").filter(function(j2) {
      return ["push", "report"].includes(j2.kind) && (j2.status === "WAITING" && Date.parse(j2.nextAt) <= now || j2.status === "DISPATCHING" && Date.parse(j2.leaseUntil) <= now);
    }).sort(function(x, y) {
      return y.priority - x.priority;
    })[0];
    if (!j) return { ok: true, job: null };
    if (j.status === "DISPATCHING" && j.kind === "push") {
      j.status = "UNKNOWN";
      j.error = "Push gián đoạn, kiểm tra trước khi gửi lại";
      autoPut_(ss, "auJobs", j);
      return { ok: true, job: null };
    }
    var v;
    try {
      v = autoRevalidate_(ss, d, j);
    } catch (e) {
      j.status = "CANCELLED";
      j.error = String(e.message).slice(0, 250);
      autoPut_(ss, "auJobs", j);
      return { ok: true, job: null };
    }
    j.policy = autoPolicy_(v.ctx.user, v.ctx.state);
    j.status = "DISPATCHING";
    j.lease = Utilities.getUuid();
    j.leaseUntil = new Date(now + 12e4).toISOString();
    j.attempts++;
    autoPut_(ss, "auJobs", j);
    try {
      var out = { id: j.id, kind: j.kind, lease: j.lease, userId: j.userId };
      if (j.kind === "push") {
        var pref = autoPref_(ss, j.userId);
        if (!pref.channels[v.rule.type].push || !v.rule.channels.push || StorvexAutomation.quiet(pref, autoNow_())) {
          j.status = "RETRY";
          j.attempts=Math.max(0,j.attempts-1);
          j.nextAt = new Date(now + 36e5).toISOString();
          autoPut_(ss, "auJobs", j);
          return { ok: true, job: null };
        }
        out.subscriptions = autoRows_(ss, "auSubscriptions").filter(function(x) {
          return x.userId === j.userId && x.active;
        });
        out.message = { title: "Storvex", body: "Bạn có thông báo mới. Mở ứng dụng để xem theo quyền hiện tại.", tag: j.id, url: "/?notification=" + encodeURIComponent(j.notificationId || "") };
      } else {
        var P = StorvexSecurity;
        if (!P.can(v.ctx.user, v.ctx.state, "reports", "read") || !P.can(v.ctx.user, v.ctx.state, "export", "read")) throw Error("PERMISSION: Không còn quyền xuất");
        var config = StorvexAutomation.reportConfig(v.rule, autoNow_()), report = StorvexAnalytics.buildReport(P.project(d, v.ctx.user, v.ctx.state), config);
        if (report.rows.length > 5e3) throw Error("Báo cáo quá 5000 dòng: chọn phạm vi hẹp hơn");
        out.report = { columns: report.columns, rows: report.rows, title: v.rule.name, format: v.rule.report.format, revision: d.revision };
      }
      if (JSON.stringify(out).length > 8e5) throw Error("Báo cáo truyền quá lớn: thu hẹp phạm vi");
      return { ok: true, job: out };
    } catch (e) {
      j.status = /PERMISSION:/.test(e.message) ? "CANCELLED" : j.attempts >= 5 ? "FAILED" : "WAITING";
      j.error = String(e.message).slice(0, 250);
      j.nextAt = new Date(now + 6e4).toISOString();
      autoPut_(ss, "auJobs", j);
      return { ok: true, job: null };
    }
  }
  if (req.command === "internal.automation.complete") {
    var j = autoGet_(ss, "auJobs", a.id);
    if (j && j.status === "DONE" && j.lease === a.lease) return { ok: true, duplicate: true };
    if (!j || j.status !== "DISPATCHING" || j.lease !== a.lease || Date.parse(j.leaseUntil) < now) throw Error("Lease không còn hiệu lực");
    var v;
    try {
      v = autoRevalidate_(ss, d, j);
    } catch (e) {
      j.status = "CANCELLED";
      j.error = "Quyền hoặc dữ liệu đã thay đổi";
      autoPut_(ss, "auJobs", j);
      return { ok: true };
    }
    if (j.kind === "report" && j.policy !== autoPolicy_(v.ctx.user, v.ctx.state)) {
      j.status = "CANCELLED";
      j.error = "Quyền đã đổi khi render báo cáo";
      autoPut_(ss, "auJobs", j);
      return { ok: true };
    }
    if (a.error) {
      j.status = a.uncertain ? "UNKNOWN" : j.attempts >= 5 ? "FAILED" : "WAITING";
      j.error = String(a.error).slice(0, 250);
      j.nextAt = new Date(now + Math.min(36e5, 3e4 * Math.pow(2, j.attempts))).toISOString();
      autoPut_(ss, "auJobs", j);
      return { ok: true };
    }
    if (j.kind === "report") {
      if (!StorvexSecurity.can(v.ctx.user, v.ctx.state, "export", "read")) throw Error("Quyền xuất bị thu hồi");
      if (a.revision !== d.revision) {j.status="WAITING";j.nextAt=autoNow_();j.error="CONFLICT: Dữ liệu đổi khi tạo báo cáo; dựng lại";autoPut_(ss,"auJobs",j);return {ok:true,requeued:true};}
      if (!/^[A-Za-z0-9+/=]+$/.test(a.base64 || "") || a.base64.length > 22e5) throw Error("File không hợp lệ hoặc quá lớn");
      var bytes = Utilities.base64Decode(a.base64), isPdf = v.rule.report.format === "pdf";
      if (isPdf ? String.fromCharCode.apply(null, bytes.slice(0, 5)) !== "%PDF-" : bytes[0] !== 80 || bytes[1] !== 75) throw Error("Sai định dạng file");
      var id = "report-" + j.id, existing = storageMedia_(ss).find(function(x) {
        return x.id === id;
      });
      if (!existing) {
        var folder = storagePath_("Exports/Automation"), name = "Storvex-" + j.id + (isPdf ? ".pdf" : ".xlsx"), f = folder.createFile(Utilities.newBlob(bytes, isPdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", name));
        storageAppend_(ss, "MediaV11", { id, fileId: f.getId(), name, mime: isPdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", size: bytes.length, at: autoNow_(), createdBy: j.userId, ownerId: j.userId, privateUserId: j.userId, deleted: false });
      }
      autoPut_(ss, "auReports", { id, userId: j.userId, mediaId: id, policy: autoPolicy_(v.ctx.user, v.ctx.state), name: "Storvex-" + j.id + "." + v.rule.report.format, at: autoNow_() });
      if (autoPref_(ss, j.userId).channels[v.rule.type].app) autoPut_(ss, "auNotifications", { id: "report-" + j.id, userId: j.userId, reportReady: true, ruleId: j.ruleId, kind: "schedule", title: "Báo cáo đã sẵn sàng", body: "Mở Tài liệu & sao lưu để tải bản xuất riêng của bạn.", page: "automation-reports", target: id, at: autoNow_(), read: false, candidate: j.candidate });
      var prefs = autoPref_(ss, j.userId).channels[v.rule.type];
      ["email", "push"].forEach(function(k) {
        if (v.rule.channels[k] && prefs[k]) autoJob_(ss, { id: j.id + "-ready-" + k, kind: k, ruleId: j.ruleId, ruleVersion: j.ruleVersion, userId: j.userId, runAs: j.runAs, candidate: j.candidate, notificationId: "report-" + j.id, reportReady: true });
      });
    }
    (a.expiredSubscriptions || []).forEach(function(id2) {
      var x = autoGet_(ss, "auSubscriptions", id2);
      if (x && x.userId === j.userId) {
        x.active = false;
        autoPut_(ss, "auSubscriptions", x);
      }
    });
    if(j.kind==="push"){j.pushAccepted=Math.max(0,Number(a.accepted)||0);j.pushExpired=(a.expiredSubscriptions||[]).length;}
    j.status = "DONE";
    j.completedAt = autoNow_();
    j.error = "";
    autoPut_(ss, "auJobs", j);
    return { ok: true };
  }
  throw Error("Internal automation command invalid");
}

/* V1.8: physical allocations are separate from immutable financial ledger.
 * All mutations are applied to a cloned snapshot, then checked against the ledger. */
(function(g){
  const C=g.StorvexCore,W=g.StorvexWarehouse,A=g.StorvexAutomation,base=C.action,priorValidate=C.validateState;
  const clone=x=>JSON.parse(JSON.stringify(x)), uid=()=>typeof Utilities!=="undefined"?Utilities.getUuid():crypto.randomUUID();
  const fail=m=>{throw Error(m)}, sum=(xs,f=x=>x.quantity)=>xs.reduce((s,x)=>s+f(x),0);
  const modes=["Standard","Advanced","Professional"], statuses=["AVAILABLE","DAMAGED","QUARANTINE","PENDING"], strategies=["FIFO","FEFO","LIFO"];
  const str=(x,n=100)=>C.str(x,n), day=x=>A.date(x), key=x=>[x.warehouseId,x.locationId,x.productId].join("|");
  const wh=(d,w)=>W.warehouse(d,w), loc=(d,w,l)=>W.location(d,w,l), product=(d,p)=>d.products.find(x=>x.id===p&&x.active!==false)||fail("Hàng hóa không hợp lệ");
  const config=(d,w)=>d.advanced?.configs.find(x=>x.warehouseId===w)||{warehouseId:w,mode:"Standard",strategy:"FEFO"};
  const profile=(d,w,p)=>d.advanced?.profiles.find(x=>x.warehouseId===w&&x.productId===p)||{};
  const capacity=(d,w,l)=>d.advanced?.locations.find(x=>x.warehouseId===w&&x.locationId===l)||{};
  const isAdvanced=(d,w)=>config(d,w).mode!=="Standard";
  const isPro=(d,w)=>config(d,w).mode==="Professional";
  const match=(x,w,l,p)=>x.warehouseId===w&&(!l||x.locationId===l)&&(!p||x.productId===p);
  const active=(r,now)=>r.status==="ACTIVE"&&(!r.expiresAt||Date.parse(r.expiresAt)>Date.parse(now));
  function held(d,b,now,except=[]){return sum(d.advanced.reservations.filter(r=>active(r,now)&&!except.includes(r.id)).flatMap(r=>r.allocations).filter(a=>a.bucketId===b.id));}
  function nowFor(ctx){return ctx.now||new Date().toISOString();}
  function expiryValid(v){return !v||(/^\d{4}-\d{2}-\d{2}$/.test(v)&&day(v+"T00:00:00Z")===v);}
  function metadata(x={}){
    const lotCode=str(x.lotCode,80),manufactured=str(x.manufactured,10),expiry=str(x.expiry,10),source=str(x.source,150);
    if(!expiryValid(manufactured)||!expiryValid(expiry)||manufactured&&expiry&&manufactured>expiry)fail("Ngày sản xuất / hết hạn không hợp lệ");
    return {lotCode,manufactured,expiry,source};
  }
  function amount(v){v=Number(v||0);if(!Number.isFinite(v)||v<0||v>1e12)fail("Giới hạn không hợp lệ");return v;}
  function addEvent(d,event){d.advanced.events.push(event);}
  function usage(d,w,l){
    const rows=d.advanced.stock.filter(x=>match(x,w,l)), c=capacity(d,w,l);
    const quantity=sum(rows),weight=sum(rows,x=>x.quantity*(profile(d,w,x.productId).weight||0)),volume=sum(rows,x=>x.quantity*(profile(d,w,x.productId).volume||0));
    return {warehouseId:w,locationId:l,quantity,weight,volume,quantityMax:c.quantityMax||0,weightMax:c.weightMax||0,volumeMax:c.volumeMax||0};
  }
  function fits(d,w,l,p,q){
    const u=usage(d,w,l),c=capacity(d,w,l),pr=profile(d,w,p),p0=product(d,p);
    if(c.categoryId&&c.categoryId!==p0.categoryId)return false;
    // Do not silently treat unknown weight/volume as zero when a limit exists.
    if(u.weightMax&&(!pr.weight||d.advanced.stock.some(x=>match(x,w,l)&&!profile(d,w,x.productId).weight)))return false;
    if(u.volumeMax&&(!pr.volume||d.advanced.stock.some(x=>match(x,w,l)&&!profile(d,w,x.productId).volume)))return false;
    return (!u.quantityMax||u.quantity+q<=u.quantityMax)&&(!u.weightMax||u.weight+q*(pr.weight||0)<=u.weightMax+1e-8)&&(!u.volumeMax||u.volume+q*(pr.volume||0)<=u.volumeMax+1e-8);
  }
  function suggest(d,w,p,q){return d.locations.filter(l=>l.active&&l.warehouseId===w&&["BIN","DEFAULT"].includes(l.type)&&fits(d,w,l.id,p,q)).map(l=>({...usage(d,w,l.id),code:l.code,name:l.name})).sort((a,b)=>Number(!a.quantityMax)-Number(!b.quantityMax)||(a.quantityMax?a.quantityMax-a.quantity:Infinity)-(b.quantityMax?b.quantityMax-b.quantity:Infinity)||a.code.localeCompare(b.code));}
  function compare(strategy){return (a,b)=>(strategy==="FEFO"?(a.expiry||"9999").localeCompare(b.expiry||"9999"):0)||(strategy==="LIFO"?-1:1)*String(a.receivedAt).localeCompare(String(b.receivedAt))||a.id.localeCompare(b.id);}
  function eligible(b,now){return b.status==="AVAILABLE"&&(!b.expiry||b.expiry>=day(now));}
  function select(d,w,l,p,q,now,options={}){
    let left=q;const out=[],except=options.except||[],strategy=options.strategy||config(d,w).strategy;
    const rows=d.advanced.stock.filter(b=>match(b,w,l,p)&&(options.allStatuses||b.status==="AVAILABLE")&&(options.allowExpired||!b.expiry||b.expiry>=day(now))).sort(compare(strategy));
    if(options.originIds)rows.sort((a,b)=>Number(options.originIds.includes(b.originId))-Number(options.originIds.includes(a.originId)));
    for(const b of rows){if(options.strictOrigin&&!options.originIds.includes(b.originId))continue;const n=Math.min(left,Math.max(0,b.quantity-held(d,b,now,except)));if(n){out.push({bucketId:b.id,quantity:n});left-=n;}if(!left)break;}
    if(left)fail("Không đủ tồn khả dụng (vị trí/lô, hạn dùng hoặc giữ chỗ)");
    return out;
  }
  function expirySweep(d,now){
    for(const r of d.advanced.reservations)if(r.status==="ACTIVE"&&!active(r,now)){r.status="EXPIRED";r.closedAt=now;}
    for(const t of d.advanced.tasks)if(t.type==="PICK"&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status)&&d.advanced.reservations.find(r=>r.id===t.reservationId)?.status==="EXPIRED")t.status="EXPIRED";
  }
  function consume(d,alloc,w,l,p,q,now,options={}){
    if(!Array.isArray(alloc)||sum(alloc)!==q||new Set(alloc.map(a=>a.bucketId)).size!==alloc.length)fail("Phân bổ lô/serial không khớp số lượng");
    const pieces=[];
    for(const a of alloc){
      const b=d.advanced.stock.find(x=>x.id===a.bucketId),n=C.qty(a.quantity);
      if(!b||!match(b,w,l,p)||!options.allStatuses&&b.status!=="AVAILABLE"||!options.allowExpired&&b.expiry&&b.expiry<day(now)||n>b.quantity-held(d,b,now,options.except||[]))fail("Lô/serial không còn khả dụng");
      pieces.push({...b,quantity:n});b.quantity-=n;
    }
    d.advanced.stock=d.advanced.stock.filter(x=>x.quantity>0);
    return pieces;
  }
  function carry(rows,q){
    const out=[]; let left=q;
    for(const b of rows){let n=Math.min(left,b.quantity);if(n){out.push({...b,quantity:n});b.quantity-=n;left-=n;}if(!left)break;}
    return {pieces:out,left};
  }
  function newPieces(d,l,m,now,legacy=false){
    const q=l.quantity,w=W.whid(l),p=l.productId,pr=profile(d,w,p),meta=metadata(m),serials=Array.isArray(m?.serials)?m.serials.map(s=>str(s,100).toUpperCase()):[];
    if(serials.length&&(serials.length!==q||serials.some(s=>!s)||new Set(serials).size!==serials.length||serials.length>500))fail("Mỗi đơn vị cần một serial duy nhất (tối đa 500/lần)");
    if(!legacy&&isAdvanced(d,w)&&((pr.lotRequired&&!meta.lotCode)||(pr.serialRequired&&!serials.length)))fail("Sản phẩm yêu cầu lô/serial; sử dụng màn Kho nâng cao");
    const status=m?.status||"AVAILABLE";if(!statuses.includes(status))fail("Trạng thái tồn không hợp lệ");
    const existing=new Set(d.advanced.serialRegistry||[]);
    if(serials.some(s=>existing.has(s)))fail("Serial đã tồn tại trong lịch sử");
    d.advanced.serialRegistry.push(...serials);
    const b={originId:l.id,productId:p,warehouseId:w,locationId:W.locid(l),receivedAt:l.createdAt||l.at||now,...meta,status};
    return serials.length?serials.map(s=>({...b,serial:s,quantity:1})): [{...b,serial:"",quantity:q}];
  }
  function receive(d,l,pieces,now,legacy){
    const w=W.whid(l),locId=W.locid(l);
    if(!legacy&&isAdvanced(d,w)&&!fits(d,w,locId,l.productId,l.quantity))fail("Vị trí không đủ sức chứa hoặc không phù hợp hàng hóa");
    return pieces.map((b,i)=>{
      const row={...b,id:l.id+":"+i,warehouseId:w,locationId:locId,productId:l.productId};
      d.advanced.stock.push(row);return clone(row);
    });
  }
  function movement(d,l,now,opts={}){
    const w=W.whid(l),lId=W.locid(l),p=l.productId,doc=opts.index?opts.index.docs.get(l.docId):d.documents.find(x=>x.id===l.docId),legacy=!!opts.legacy,
      meta=opts.meta||(opts.index?opts.index.tags.get(l.id):d.inventoryLotTags?.find(x=>x.ledgerId===l.id))||{},strategy=legacy?"FEFO":config(d,w).strategy;
    let pieces=[],k=l.transferId&&l.transferId+":"+p,reverse=doc?.reverseOf;
    let order=doc?.commercialId&&(opts.index?opts.index.orders.get(doc.commercialId):d.commercialOrders?.find(o=>o.id===doc.commercialId)),commercialReturn=opts.index?opts.index.returns.has(l.docId):(d.commercialReturns||[]).some(r=>r.docId===l.docId);
    // For new commercial returns, original outbound allocations are restored, never fabricated.
    const history=(reverse||commercialReturn)?d.advanced.events.filter(e=>e.kind==="MOVEMENT"&&e.productId===p):[];
    if(l.quantity<0){
      const special=legacy||!!reverse||commercialReturn||opts.allStatuses;
      const originIds=reverse?d.ledger.filter(x=>x.docId===reverse&&x.quantity>0).map(x=>x.id):commercialReturn&&order?.kind==="PURCHASE"?d.ledger.filter(x=>x.quantity>0&&d.documents.some(y=>y.id===x.docId&&y.commercialId===order.id)).map(x=>x.id):null;
      const allowExpired=legacy||special||!isAdvanced(d,w);
      const allocations=opts.allocations||select(d,w,lId,p,-l.quantity,now,{allStatuses:special,allowExpired,except:opts.except,strategy,originIds,strictOrigin:!!originIds&&!legacy&&isAdvanced(d,w)});
      if(originIds&&!legacy&&isAdvanced(d,w)&&allocations.some(a=>!originIds.includes(d.advanced.stock.find(b=>b.id===a.bucketId)?.originId)))fail("Lô không thuộc chứng từ gốc");
      pieces=consume(d,allocations,w,lId,p,-l.quantity,now,{allStatuses:special,allowExpired,except:opts.except});
      if(!legacy&&pieces.some(b=>b.expiry&&b.expiry<day(now))&&!special){if(opts.expiryPolicy==="block")fail("EXPIRED: Lô đã hết hạn");opts.warnings?.push("Lô đã hết hạn");}
      if(k)d.advanced.transit.push(...pieces.map(b=>({...b,transferKey:k})));
    }else{
      let left=l.quantity,carried=[];
      if(k){const take=carry(d.advanced.transit.filter(b=>b.transferKey===k),left);carried=take.pieces;left=take.left;d.advanced.transit=d.advanced.transit.filter(b=>b.quantity>0);}
      else if(reverse||commercialReturn&&order?.kind==="SALE"){
        const candidate=history.filter(e=>e.quantity<0&&!e.transferId&&(reverse?e.docId===reverse:e.orderId===order.id&&!e.isReturn));
        const prior=history.filter(e=>e.quantity>0&&(reverse?e.reverseOf===reverse:e.orderId===order.id&&e.isReturn)).flatMap(e=>e.pieces);
        const values=candidate.flatMap(e=>e.pieces.map(b=>({...b})));
        // Return previously removed units in order; already returned portions are deducted.
        for(const r of prior){let n=r.quantity;for(const b of values){if(b.originId!==r.originId||b.serial!==r.serial)continue;const v=Math.min(b.quantity,n);b.quantity-=v;n-=v;if(!n)break;}}
        if(opts.returnSerials?.length){
          if(opts.returnSerials.length!==left||new Set(opts.returnSerials).size!==left)fail("Danh sách serial trả không khớp số lượng");
          const chosen=opts.returnSerials.map(s=>values.find(b=>b.serial===s&&b.quantity===1)||fail("Serial chưa xuất hoặc đã trả"));
          const take=carry(chosen,left);carried=take.pieces;left=take.left;
        }else{const take=carry(values,left);carried=take.pieces;left=take.left;}
      }
      if(left){
        if(!legacy&&(k||reverse||commercialReturn)&&isAdvanced(d,w))fail("Không truy xuất được lô/serial gốc để hoàn trả");
        carried.push(...newPieces(d,{...l,quantity:left},meta,now,legacy));
      }
      for(const b of carried){delete b.transferKey;if(opts.returnStatus)b.status=opts.returnStatus;}
      pieces=receive(d,l,carried,now,legacy);
    }
    addEvent(d,{id:l.id,kind:"MOVEMENT",warehouseId:w,locationId:lId,productId:p,docId:l.docId,transferId:l.transferId||"",orderId:order?.id||"",reverseOf:reverse||"",isReturn:commercialReturn,quantity:l.quantity,at:l.createdAt||l.at||now,pieces});
  }
  function trimTransit(d,now){
    for(const t of d.transfers||[])for(const x of t.items){
      const pending=x.dispatched-x.received-(x.returned||0)-(x.lost||0),k=t.id+":"+x.productId,rows=d.advanced.transit.filter(b=>b.transferKey===k),extra=sum(rows)-pending;
      if(extra<0)fail("Tồn đang chuyển không khớp");
      if(extra){const r=carry(rows,extra);addEvent(d,{id:"loss:"+t.id+":"+x.productId+":"+(x.lost||0),kind:"TRANSIT_LOSS",warehouseId:t.source,productId:x.productId,transferId:t.id,at:now,pieces:r.pieces});}
    }
    d.advanced.transit=d.advanced.transit.filter(b=>b.quantity>0);
  }
  function migrate(source){
    if(source.advanced?.schema===18)return clone(source);
    const d=clone(source);
    d.advanced={schema:18,configs:[],profiles:[],locations:[],stock:[],transit:[],events:[],reservations:[],tasks:[],serialRegistry:[]};
    const index={docs:new Map(d.documents.map(x=>[x.id,x])),tags:new Map((d.inventoryLotTags||[]).map(x=>[x.ledgerId,x])),orders:new Map((d.commercialOrders||[]).map(x=>[x.id,x])),returns:new Set((d.commercialReturns||[]).map(x=>x.docId))};
    for(const l of d.ledger)movement(d,l,l.createdAt||l.at||"1970-01-01T00:00:00Z",{legacy:true,index});
    trimTransit(d,new Date().toISOString());validate(d);return d;
  }
  function discrepancies(d){
    const map=new Map([...W.balances(d)].map(([k,b])=>[k,b.qty]));
    for(const b of d.advanced.stock)map.set(key(b),(map.get(key(b))||0)-b.quantity);
    return [...map].filter(([,v])=>v!==0).map(([locationProduct,delta])=>({locationProduct,delta}));
  }
  function validate(d){
    if(!d.advanced)return;
    const a=d.advanced;
    if(a.schema!==18||discrepancies(d).length)fail("INTEGRITY: Tồn lô/vị trí không khớp ledger");
    const ids=new Set(),serials=new Set(),registry=new Set(a.serialRegistry),origins=new Map(d.ledger.filter(l=>l.quantity>0).map(l=>[l.id,l.productId])),locs=new Map(d.locations.map(l=>[l.id,l.warehouseId]));
    if(registry.size!==a.serialRegistry.length)fail("INTEGRITY: Trùng serial registry");
    for(const b of [...a.stock,...a.transit]){
      if(origins.get(b.originId)!==b.productId||!Number.isSafeInteger(b.quantity)||b.quantity<=0||!statuses.includes(b.status)||b.serial&&(b.quantity!==1||serials.has(b.serial)||!registry.has(b.serial)))fail("INTEGRITY: Lô/serial không hợp lệ");
      if(b.serial)serials.add(b.serial);
      if(b.transferKey)continue;
      if(ids.has(b.id))fail("INTEGRITY: Bucket trùng");ids.add(b.id);
      if(locs.get(b.locationId)!==b.warehouseId)fail("INTEGRITY: Vị trí không thuộc kho");
    }
    const pending=new Map();
    for(const t of d.transfers||[])for(const x of t.items)pending.set(t.id+":"+x.productId,x.dispatched-x.received-(x.returned||0)-(x.lost||0));
    for(const b of a.transit)pending.set(b.transferKey,(pending.get(b.transferKey)||0)-b.quantity);
    if([...pending.values()].some(q=>q!==0))fail("INTEGRITY: Tồn đang chuyển sai");
    const heldTotals=new Map(),byId=new Map(a.stock.map(b=>[b.id,b]));
    for(const r of a.reservations.filter(r=>r.status==="ACTIVE"))for(const x of r.allocations){if(!Number.isSafeInteger(x.quantity)||x.quantity<=0||!byId.has(x.bucketId)||byId.get(x.bucketId).warehouseId!==r.warehouseId||byId.get(x.bucketId).productId!==r.productId)fail("INTEGRITY: Giữ chỗ sai");heldTotals.set(x.bucketId,(heldTotals.get(x.bucketId)||0)+x.quantity);}
    for(const [id,n] of heldTotals)if(n>(byId.get(id)?.quantity||0))fail("INTEGRITY: Giữ chỗ vượt tồn");
  }
  function atpIndex(d,now=new Date().toISOString()){
    const m=new Map(),buckets=new Map(d.advanced.stock.map(b=>[b.id,b])),transfers=new Map((d.transfers||[]).flatMap(t=>t.items.map(x=>[t.id+":"+x.productId,t.destination])));
    const get=(w,p)=>{const k=w+"|"+p;if(!m.has(k))m.set(k,{physical:0,eligible:0,reserved:0,available:0,incoming:0,inTransit:0,committed:0,linkedReserved:0,unreservedDemand:0,projected:0,status:Object.fromEntries(statuses.map(s=>[s,0])),expired:0});return m.get(k);};
    for(const b of d.advanced.stock){const v=get(b.warehouseId,b.productId);v.physical+=b.quantity;v.status[b.status]+=b.quantity;if(eligible(b,now))v.eligible+=b.quantity;else if(b.status==="AVAILABLE")v.expired+=b.quantity;}
    for(const r of d.advanced.reservations)if(active(r,now))for(const a of r.allocations){const b=buckets.get(a.bucketId);if(b&&eligible(b,now)){const v=get(b.warehouseId,b.productId);v.reserved+=a.quantity;if(r.orderId)v.linkedReserved+=a.quantity;}}
    for(const o of d.commercialOrders||[])if(o.status!=="CANCELLED")for(const l of o.lines){const v=get(o.warehouseId,l.productId);if(o.kind==="PURCHASE")v.incoming+=l.quantity-l.fulfilled;else if(o.kind==="SALE")v.committed+=l.quantity-l.fulfilled;}
    for(const b of d.advanced.transit){const to=transfers.get(b.transferKey);if(to)get(to,b.productId).inTransit+=b.quantity;}
    for(const v of m.values()){v.available=v.eligible-v.reserved;v.unreservedDemand=Math.max(0,v.committed-v.linkedReserved);v.projected=v.available+v.incoming+v.inTransit-v.unreservedDemand;}
    return {get};
  }
  function atp(d,w,p,now=new Date().toISOString()){return atpIndex(d,now).get(w,p);}
  function createReservation(d,a,ctx){
    const now=nowFor(ctx),w=a.warehouseId,p=a.productId,q=C.qty(a.quantity),l=a.locationId||"";
    wh(d,w);product(d,p);if(l)loc(d,w,l);
    const expiresAt=a.expiresAt?new Date(a.expiresAt).toISOString():"";
    if(expiresAt&&Date.parse(expiresAt)<=Date.parse(now))fail("Hạn giữ chỗ phải ở tương lai");
    const order=a.orderId&&d.commercialOrders?.find(o=>o.id===a.orderId&&o.warehouseId===w&&o.kind==="SALE"&&["CONFIRMED","PARTIAL"].includes(o.status)),line=order?.lines?.find(l=>l.productId===p);
    if(a.orderId&&(!line||q+sum(d.advanced.reservations.filter(r=>active(r,now)&&r.orderId===a.orderId&&r.productId===p),r=>sum(r.allocations))>line.quantity-line.fulfilled))fail("Giữ chỗ vượt đơn bán còn lại");
    const r={id:uid(),warehouseId:w,productId:p,orderId:order?.id||"",quantity:q,allocations:select(d,w,l,p,q,now),expiresAt,status:"ACTIVE",createdAt:now,createdBy:ctx.actor||"admin",note:str(a.note,250)};
    d.advanced.reservations.push(r);return r;
  }
  function pickReservation(d,a,ctx){
    const now=nowFor(ctx);let left=a.quantity;
    const taken=[],sources=[];
    for(const r of d.advanced.reservations.filter(r=>r.orderId===a.orderId&&r.productId===a.productId&&r.warehouseId===a.warehouseId&&active(r,now)&&!d.advanced.tasks.some(t=>t.reservationId===r.id&&!["CANCELLED","EXPIRED","COMMITTED"].includes(t.status)))){
      for(const x of r.allocations){
        const b=d.advanced.stock.find(b=>b.id===x.bucketId);
        if(!b||!match(b,a.warehouseId,a.locationId,a.productId)||!eligible(b,now))continue;
        const q=Math.min(left,x.quantity);if(q){taken.push({bucketId:b.id,quantity:q});x.quantity-=q;left-=q;sources.push(r.id);}if(!left)break;
      }
      r.allocations=r.allocations.filter(x=>x.quantity);if(!r.allocations.length)finishReservation(r,"TRANSFERRED",now);
      if(!left)break;
    }
    // Hold converted allocations while the remainder is selected.
    const r={id:uid(),warehouseId:a.warehouseId,productId:a.productId,orderId:a.orderId,quantity:a.quantity,allocations:[],expiresAt:a.expiresAt?new Date(a.expiresAt).toISOString():"",status:"ACTIVE",createdAt:now,createdBy:ctx.actor||"admin",sourceReservations:[...new Set(sources)]};
    if(r.expiresAt&&Date.parse(r.expiresAt)<=Date.parse(now))fail("Hạn giữ chỗ phải ở tương lai");
    // Do not extend a reservation beyond its original expiry without an explicit new hold.
    for(const id of r.sourceReservations){const old=d.advanced.reservations.find(x=>x.id===id);if(old?.expiresAt&&(!r.expiresAt||old.expiresAt<r.expiresAt))r.expiresAt=old.expiresAt;}
    const merge=x=>{const existing=r.allocations.find(v=>v.bucketId===x.bucketId);if(existing)existing.quantity+=x.quantity;else r.allocations.push({...x});};
    taken.forEach(merge);d.advanced.reservations.push(r);
    if(left)select(d,a.warehouseId,a.locationId,a.productId,left,now).forEach(merge);
    const line=d.commercialOrders.find(o=>o.id===a.orderId)?.lines.find(l=>l.productId===a.productId);
    if(!line||sum(d.advanced.reservations.filter(x=>x.orderId===a.orderId&&x.productId===a.productId&&active(x,now)),x=>sum(x.allocations))>line.quantity-line.fulfilled)fail("Giữ chỗ vượt đơn còn lại");
    return r;
  }
  function finishReservation(r,status,now){r.status=status;r.closedAt=now;}
  function processBase(d,cmd,a,ctx,opts={}){
    const before=d.ledger.length,ret=base(d,cmd,a,ctx),next=ret.data;ret.warnings=ret.warnings||[];
    // The base command uses the same cloned state; allocations are added only after successful ledger mutation.
    const orderId=cmd==="commercial.fulfill"?a.id:"";
    for(const l of next.ledger.slice(before)){
      let extra={...opts,warnings:ret.warnings||[],expiryPolicy:ctx.expiryPolicy};
      if(l.quantity<0&&orderId&&!opts.allocations){
        const reservations=next.advanced.reservations.filter(r=>active(r,nowFor(ctx))&&r.orderId===orderId&&r.productId===l.productId);
        let left=-l.quantity;const allocations=[];
        for(const r of reservations){for(const x of r.allocations){const b=next.advanced.stock.find(b=>b.id===x.bucketId);if(!b||!match(b,W.whid(l),W.locid(l),l.productId)||!eligible(b,nowFor(ctx)))continue;let n=Math.min(left,x.quantity);if(n){const old=allocations.find(a=>a.bucketId===x.bucketId);if(old)old.quantity+=n;else allocations.push({bucketId:x.bucketId,quantity:n});x.quantity-=n;left-=n;}if(!left)break;}r.allocations=r.allocations.filter(x=>x.quantity);if(!r.allocations.length)finishReservation(r,"CONSUMED",nowFor(ctx));}
        if(left){
          const shadow=clone(next);
          for(const x of allocations){const b=shadow.advanced.stock.find(b=>b.id===x.bucketId);b.quantity-=x.quantity;}
          const rest=select(shadow,W.whid(l),W.locid(l),l.productId,left,nowFor(ctx));
          for(const item of rest){const existing=allocations.find(x=>x.bucketId===item.bucketId);if(existing)existing.quantity+=item.quantity;else allocations.push(item);}
        }
        extra.allocations=allocations;
      }
      if(opts.metas)extra.meta=opts.metas[l.productId];
      movement(next,l,nowFor(ctx),extra);
    }
    if(cmd==="commercial.cancel"){for(const r of next.advanced.reservations)if(r.orderId===a.id&&r.status==="ACTIVE")finishReservation(r,"RELEASED",nowFor(ctx));for(const t of next.advanced.tasks)if(t.orderId===a.id&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status))t.status="CANCELLED";}
    trimTransit(next,nowFor(ctx));validate(next);return ret;
  }
  function action(source,cmd,input={},ctx={}){
    if(!cmd.startsWith("advanced.")&&!source.advanced)return base(source,cmd,input,ctx);
    const a=input.value||input,now=nowFor(ctx),actor=ctx.actor||"admin",rid=ctx.requestId||uid(),d=migrate(source);
    expirySweep(d,now);
    if(!cmd.startsWith("advanced.")){
      if(cmd==="commercial.fulfill"){
        const o=(d.commercialOrders||[]).find(x=>x.id===a.id);
        if(o&&isPro(d,o.warehouseId))fail("Kho Professional: sử dụng nhận hàng hoặc pick/pack trong Kho nâng cao");
      }
      if(cmd==="warehouse.save"&&a.active===false&&d.advanced.tasks.some(t=>t.warehouseId===a.id&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status)))fail("Kho đang có tác vụ nâng cao");
      if(cmd==="master.save"&&input.kind==="products"&&a.active===false&&d.advanced.tasks.some(t=>t.productId===a.id&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status)))fail("Hàng hóa đang có tác vụ nâng cao");
      const ret=processBase(d,cmd,input,ctx);
      // Deletion/deactivation of a bin with pending tasks must not orphan work.
      if(cmd==="warehouse.location"&&a.active===false&&ret.data.advanced.tasks.some(t=>t.locationId===a.id&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status)))fail("Vị trí đang có tác vụ nâng cao");
      return ret;
    }
    if(a.revision!==undefined&&a.revision!==d.revision)fail("CONFLICT: Dữ liệu đã thay đổi; tải lại");
    if(d.audit.some(x=>x.id===rid))fail("Mã yêu cầu đã dùng");
    const w=a.warehouseId;wh(d,w);
    if(!["advanced.config","advanced.location","advanced.product"].includes(cmd)&&!isAdvanced(d,w))fail("Bật chế độ Advanced hoặc Professional trước");
    const state=d.advanced,task=()=>state.tasks.find(t=>t.id===a.id&&t.warehouseId===w)||fail("Không tìm thấy tác vụ");
    const bucket=()=>state.stock.find(b=>b.id===a.bucketId&&b.warehouseId===w)||fail("Không tìm thấy lô/serial");
    const upsert=(rows,r,match)=>{const i=rows.findIndex(match);if(i<0)rows.push(r);else rows[i]=r;return r;};
    let result,output=d;
    if(cmd==="advanced.receive.manual"||cmd==="advanced.issue"){
      const incoming=cmd==="advanced.receive.manual",p=product(d,a.productId),unit=d.units.find(u=>u.id===a.unitId&&u.active!==false)||fail("Đơn vị không hợp lệ"),q=C.qty(a.quantity),baseQty=q*unit.ratio;
      if(!Number.isSafeInteger(baseQty)||baseQty>1e9)fail("Số lượng quy đổi không hợp lệ");
      loc(d,w,a.locationId);
      let opts={};if(incoming)opts.meta=a;else if(a.bucketId){
        const b=bucket();if(b.productId!==p.id||b.locationId!==a.locationId)fail("Lô không khớp hàng/vị trí");
        if(a.reservationId){
          const r=state.reservations.find(r=>r.id===a.reservationId&&r.warehouseId===w&&!r.orderId&&active(r,now));
          const x=r?.allocations.find(x=>x.bucketId===b.id);if(!x||x.quantity<baseQty)fail("Giữ chỗ không khớp");
          x.quantity-=baseQty;r.allocations=r.allocations.filter(x=>x.quantity);if(!r.allocations.length)finishReservation(r,"CONSUMED",now);
        }
        opts.allocations=[{bucketId:b.id,quantity:baseQty}];
      }
      if(!incoming&&a.reservationId&&!a.bucketId)fail("Chọn lô được giữ chỗ");
      const saved=base(d,"document.save",{value:{kind:incoming?"IN":"OUT",warehouseId:w,type:incoming?"OTHER":"OTHER",note:str(a.note||a.source,250),lines:[{productId:p.id,locationId:a.locationId,unitId:unit.id,quantity:q,unitPrice:incoming?C.amount(a.unitPrice??p.price??0):p.salePrice||0}]}},{...ctx,requestId:uid()});
      const ret=processBase(saved.data,"document.post",{id:saved.result.id},{...ctx,requestId:uid()},opts);output=ret.data;result=ret.result;
    }else if(cmd==="advanced.return"){
      const o=d.commercialOrders?.find(o=>o.id===a.orderId&&o.warehouseId===w),line=o?.lines?.find(l=>l.id===a.lineId);
      if(!line)fail("Không tìm thấy dòng hàng đã giao/nhận");
      loc(d,w,a.locationId);const q=C.qty(a.quantity);let opts={};
      const serials=Array.isArray(a.serials)?a.serials.map(x=>str(x,100).toUpperCase()):[];
      if(o.kind==="SALE"){
        opts.returnSerials=serials;opts.returnStatus=a.status||"QUARANTINE";if(!statuses.includes(opts.returnStatus))fail("Trạng thái trả hàng không hợp lệ");
      }else if(serials.length){
        if(serials.length!==q||new Set(serials).size!==q)fail("Serial trả không khớp số lượng");
        opts.allocations=serials.map(s=>{const b=state.stock.find(x=>match(x,w,a.locationId,line.productId)&&x.serial===s);if(!b)fail("Serial không ở vị trí trả");return {bucketId:b.id,quantity:1};});
      }
      const ret=processBase(d,"commercial.return",{id:o.id,lineId:line.id,quantity:q,locationId:a.locationId},{...ctx,advancedWorkflow:true,requestId:uid()},opts);output=ret.data;result=ret.result;
    }else if(cmd==="advanced.config"){
      if(!modes.includes(a.mode)||!strategies.includes(a.strategy))fail("Chế độ hoặc phương thức xuất không hợp lệ");
      if(a.mode!=="Professional"&&state.tasks.some(t=>t.warehouseId===w&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status)))fail("Cần hoàn tất hoặc hủy tác vụ Professional trước khi đổi chế độ");
      if(a.mode==="Standard"&&(state.reservations.some(r=>r.warehouseId===w&&active(r,now))||state.tasks.some(r=>r.warehouseId===w&&!["COMMITTED","CANCELLED","EXPIRED"].includes(r.status))))fail("Cần đóng các giữ chỗ/tác vụ trước khi về Standard");
      result=upsert(state.configs,{id:w,warehouseId:w,mode:a.mode,strategy:a.strategy},x=>x.warehouseId===w);
    }else if(cmd==="advanced.location"){
      loc(d,w,a.locationId);
      const r={id:a.locationId,warehouseId:w,locationId:a.locationId,x:Math.min(99,amount(a.x)),y:Math.min(99,amount(a.y)),quantityMax:amount(a.quantityMax),weightMax:amount(a.weightMax),volumeMax:amount(a.volumeMax),categoryId:str(a.categoryId,80)};
      if(r.categoryId&&!d.categories.some(c=>c.id===r.categoryId))fail("Nhóm hàng không hợp lệ");
      result=upsert(state.locations,r,x=>x.locationId===r.locationId&&x.warehouseId===w);
      const u=usage(d,w,r.locationId);if((u.quantityMax&&u.quantity>u.quantityMax)||(u.weightMax&&u.weight>u.weightMax)||(u.volumeMax&&u.volume>u.volumeMax)||state.stock.some(b=>match(b,w,r.locationId)&&!fits(d,w,r.locationId,b.productId,0)))fail("Sức chứa mới không phù hợp tồn hiện có");
    }else if(cmd==="advanced.product"){
      product(d,a.productId);
      result=upsert(state.profiles,{id:w+":"+a.productId,warehouseId:w,productId:a.productId,lotRequired:!!a.lotRequired,serialRequired:!!a.serialRequired,weight:amount(a.weight),volume:amount(a.volume)},x=>x.warehouseId===w&&x.productId===a.productId);
      if(state.stock.some(b=>match(b,w,"",a.productId)&&!fits(d,w,b.locationId,b.productId,0)))fail("Kích thước mới vượt giới hạn vị trí");
    }else if(cmd==="advanced.tag"||cmd==="advanced.status"){
      const b=bucket(),q=C.qty(a.quantity);
      if(q>b.quantity-held(d,b,now))fail("Không thể đổi lô/trạng thái của phần giữ chỗ");
      if(cmd==="advanced.tag"&&(b.serial||b.lotCode))fail("Chỉ phân loại hàng chưa có lô/serial; không sửa lịch sử");
      const status=cmd==="advanced.status"?a.status:b.status;if(!statuses.includes(status))fail("Trạng thái sai");
      const pieces=cmd==="advanced.tag"?newPieces(d,{id:b.originId,productId:b.productId,warehouseId:w,locationId:b.locationId,quantity:q,createdAt:b.receivedAt},{...a,status},now):[{...b,status,quantity:q}];
      b.quantity-=q;state.stock=state.stock.filter(x=>x.quantity);
      const tagged=pieces.map(x=>({...x,id:uid()}));state.stock.push(...tagged);
      result={id:rid,warehouseId:w};addEvent(d,{id:rid,kind:cmd==="advanced.tag"?"TAG":"STATUS",warehouseId:w,locationId:b.locationId,productId:b.productId,at:now,reason:str(a.reason,250),pieces:tagged});
    }else if(cmd==="advanced.reserve"){
      result=createReservation(d,a,ctx);
    }else if(cmd==="advanced.release"){
      result=state.reservations.find(r=>r.id===a.id&&r.warehouseId===w&&active(r,now))||fail("Giữ chỗ không còn hiệu lực");finishReservation(result,"RELEASED",now);
      for(const t of state.tasks)if(t.reservationId===result.id&&t.status!=="COMMITTED")t.status="CANCELLED";
    }else if(cmd==="advanced.receive.create"||cmd==="advanced.pick.create"){
      if(!isPro(d,w))fail("Tác vụ này cần chế độ Professional");
      const type=cmd.includes("receive")?"RECEIVE":"PICK",o=d.commercialOrders?.find(o=>o.id===a.orderId&&o.warehouseId===w&&o.kind===(type==="RECEIVE"?"PURCHASE":"SALE")&&["CONFIRMED","PARTIAL"].includes(o.status)),line=o?.lines.find(l=>l.id===a.lineId),q=C.qty(a.quantity);
      if(!line)fail("Dòng đơn không hợp lệ");
      if(q+sum(state.tasks.filter(t=>t.type===type&&t.orderId===o.id&&t.lineId===line.id&&!["COMMITTED","CANCELLED","EXPIRED"].includes(t.status)))>line.quantity-line.fulfilled)fail("Vượt số lượng đơn còn lại");
      const locationId=a.locationId||line.locationId;loc(d,w,locationId);
      result={id:uid(),type,warehouseId:w,orderId:o.id,lineId:line.id,productId:line.productId,locationId,quantity:q,status:type==="RECEIVE"?"QC_PENDING":"PICK_PENDING",createdAt:now,createdBy:actor};
      if(type==="RECEIVE"){result.meta={...metadata(a),serials:Array.isArray(a.serials)?a.serials.map(x=>str(x,100)):[],status:"PENDING"};if(!fits(d,w,locationId,line.productId,q))fail("Vị trí putaway không đủ sức chứa");}
      else{const r=pickReservation(d,{warehouseId:w,locationId,productId:line.productId,orderId:o.id,quantity:q,expiresAt:a.expiresAt},ctx);result.reservationId=r.id;result.scanned=0;result.scans=[];}
      state.tasks.push(result);
    }else if(cmd==="advanced.receive.qc"){
      result=task();if(result.type!=="RECEIVE"||result.status!=="QC_PENDING"||!statuses.includes(a.status)||a.status==="PENDING")fail("QC không hợp lệ");
      result.meta.status=a.status;result.qcNote=str(a.reason,250);result.status="PUTAWAY_PENDING";
    }else if(cmd==="advanced.receive.putaway"){
      result=task();if(result.type!=="RECEIVE"||result.status!=="PUTAWAY_PENDING")fail("Chưa QC");
      loc(d,w,a.locationId);if(!fits(d,w,a.locationId,result.productId,result.quantity))fail("Vị trí không còn đủ sức chứa");
      if(a.scan!==qr(w,a.locationId))fail("QR vị trí không khớp");
      result.locationId=a.locationId;result.status="READY";
    }else if(cmd==="advanced.receive.commit"||cmd==="advanced.ship"){
      result=task();const incoming=cmd==="advanced.receive.commit";
      if(result.type!==(incoming?"RECEIVE":"PICK")||result.status!==(incoming?"READY":"PACKED"))fail("Chưa hoàn tất quy trình");
      let opts={};if(incoming)opts.meta=result.meta;
      else {const r=state.reservations.find(r=>r.id===result.reservationId&&active(r,now));if(!r)fail("Giữ chỗ đã hết hạn");opts.allocations=clone(r.allocations);finishReservation(r,"CONSUMED",now);}
      const ret=processBase(d,"commercial.fulfill",{id:result.orderId,lines:[{id:result.lineId,quantity:result.quantity,locationId:result.locationId}]},{...ctx,advancedWorkflow:true,requestId:uid()},opts);
      output=ret.data;const t=output.advanced.tasks.find(t=>t.id===result.id);t.status="COMMITTED";t.committedAt=now;result=t;
    }else if(cmd==="advanced.pick.scan"){
      result=task();if(result.type!=="PICK"||result.status!=="PICK_PENDING"||a.scan!==qr(w,result.locationId))fail("Sai trạng thái hoặc QR vị trí");
      const r=state.reservations.find(r=>r.id===result.reservationId&&active(r,now)),b=state.stock.find(b=>b.id===a.bucketId);
      const allocation=r?.allocations.find(x=>x.bucketId===b?.id);
      if(!allocation||!eligible(b,now))fail("Lô không nằm trong danh sách pick");
      if(b.serial&&str(a.itemScan).toUpperCase()!==b.serial||!b.serial&&a.itemScan!==b.id&&(!b.lotCode||a.itemScan!==b.lotCode))fail("Mã lô/serial không khớp");
      const n=C.qty(a.quantity),prev=sum(result.scans.filter(x=>x.bucketId===b.id));if(prev+n>allocation.quantity)fail("Quét vượt số lượng pick");
      result.scans.push({bucketId:b.id,quantity:n,at:now});result.scanned+=n;if(result.scanned===result.quantity)result.status="PICKED";
    }else if(cmd==="advanced.pack"){
      result=task();if(result.type!=="PICK"||result.status!=="PICKED"||!Array.isArray(a.packages)||!a.packages.length||a.packages.length>100)fail("Chưa pick đủ hoặc kiện không hợp lệ");
      result.packages=a.packages.map((x,i)=>({id:result.id+"-PK"+(i+1),quantity:C.qty(x.quantity),note:str(x.note,150)}));if(sum(result.packages)!==result.quantity)fail("Tổng số lượng kiện sai");result.status="PACKED";
    }else if(cmd==="advanced.task.cancel"){
      result=task();if(["COMMITTED","CANCELLED","EXPIRED"].includes(result.status))fail("Tác vụ đã kết thúc");result.status="CANCELLED";
      const r=state.reservations.find(r=>r.id===result.reservationId&&active(r,now));if(r)finishReservation(r,"RELEASED",now);
    }else if(cmd==="advanced.move"){
      const b=bucket(),n=C.qty(a.quantity);loc(d,w,a.locationId);if(a.locationId===b.locationId||n>b.quantity-held(d,b,now))fail("Vị trí đích hoặc số lượng sai");
      // An internal transfer is one atomic ledger transaction, using inherited costing.
      let r=base(d,"warehouse.transfer.save",{source:w,destination:w,items:[{productId:b.productId,from:b.locationId,to:a.locationId,quantity:n}]},{...ctx,requestId:uid()});
      const transferId=r.result.id;r=base(r.data,"warehouse.transfer.confirm",{id:transferId},{...ctx,requestId:uid()});
      r=processBase(r.data,"warehouse.transfer.dispatch",{id:transferId},{...ctx,requestId:uid()},{allocations:[{bucketId:b.id,quantity:n}],allStatuses:true});
      r=processBase(r.data,"warehouse.transfer.receive",{id:transferId,items:[{id:r.result.items[0].id,quantity:n}]},{...ctx,requestId:uid()});
      output=r.data;result=r.result;
    }else if(cmd==="advanced.count.create"){
      if(!isPro(d,w))fail("Kiểm kê theo lô/serial cần Professional");
      loc(d,w,a.locationId);product(d,a.productId);
      const rows=state.stock.filter(b=>match(b,w,a.locationId,a.productId));
      if(rows.length>500)fail("Tách kiểm kê tối đa 500 lô/serial");
      result={id:uid(),type:"COUNT",warehouseId:w,locationId:a.locationId,productId:a.productId,quantity:sum(rows),blind:!!a.blind,cycle:str(a.cycle,40),status:"COUNTING",createdAt:now,createdBy:actor,counts:rows.map(b=>({bucketId:b.id,expected:b.quantity,counted:null,lotCode:b.lotCode,serial:b.serial,status:b.status}))};
      if(!rows.length)result.counts.push({bucketId:"NEW",expected:0,counted:null,lotCode:"",serial:"",status:"AVAILABLE"});
      state.tasks.push(result);
    }else if(cmd==="advanced.count.add"){
      result=task();if(result.type!=="COUNT"||result.status!=="COUNTING"||result.counts.length>=500)fail("Không thêm được dòng phát hiện");
      const q=C.qty(a.quantity),m=metadata(a),serials=Array.isArray(a.serials)?a.serials.map(s=>str(s,100).toUpperCase()):[];
      if(serials.length&&(serials.length+result.counts.length>500||serials.length!==q||new Set(serials).size!==q||serials.some(s=>!s||state.serialRegistry.includes(s)||result.counts.some(c=>c.serial===s))))fail("Serial mới không hợp lệ hoặc đã tồn tại");
      const add=(n,serial)=>result.counts.push({bucketId:"NEW:"+uid(),expected:0,counted:n,lotCode:m.lotCode,serial,status:a.status||"PENDING",meta:{...m,status:a.status||"PENDING",serials:serial?[serial]:[]}});
      if(serials.length)serials.forEach(s=>add(1,s));else add(q,"");
    }else if(cmd==="advanced.count.record"){
      result=task();if(result.type!=="COUNT"||result.status!=="COUNTING")fail("Không thể nhập kiểm kê");
      const row=result.counts.find(x=>x.bucketId===a.bucketId),q=Number(a.counted);
      if(!row||!Number.isSafeInteger(q)||q<0||q>1e9||row.serial&&q>1)fail("Số đếm không hợp lệ");
      row.counted=q;
    }else if(cmd==="advanced.count.commit"){
      result=task();if(result.type!=="COUNT"||result.status!=="COUNTING"||result.counts.some(x=>x.counted===null))fail("Chưa đếm đủ");
      const rows=state.stock.filter(b=>match(b,w,result.locationId,result.productId));
      if(rows.length!==result.counts.filter(x=>!x.bucketId.startsWith("NEW")).length||rows.some(b=>!result.counts.some(x=>x.bucketId===b.id&&x.expected===b.quantity&&x.status===b.status)))fail("Tồn đã đổi, tạo lại phiên kiểm kê");
      let n=d;
      for(const r of result.counts){
        const delta=r.counted-r.expected;if(!delta)continue;
        const b=rows.find(b=>b.id===r.bucketId),p=product(d,result.productId),kind=delta>0?"IN":"OUT";
        if(delta>0&&b?.serial)fail("Serial chỉ được đếm 0 hoặc 1");
        const balance=W.balance(n,w,result.locationId,p.id),price=balance.qty&&!balance.unknown?Math.round(balance.value/balance.qty):p.price;
        const saved=base(n,"document.save",{value:{kind,warehouseId:w,type:"STOCKTAKE",note:"Kiểm kê "+result.id,lines:[{productId:p.id,locationId:result.locationId,quantity:Math.abs(delta),unitId:"unit-each",unitPrice:price||0}]}},{...ctx,requestId:uid()});
        const meta=b?{...b,serials:[]}:r.meta||a.meta;
        const ret=processBase(saved.data,"document.post",{id:saved.result.id},{...ctx,requestId:uid()},delta<0?{allocations:[{bucketId:r.bucketId,quantity:-delta}],allStatuses:true}:{meta});n=ret.data;
      }
      output=n;result=output.advanced.tasks.find(t=>t.id===result.id);result.status="COMMITTED";result.committedAt=now;
    }else fail("Thao tác kho nâng cao không hợp lệ");
    output.revision++;output.audit.push({id:rid,at:now,actor,action:cmd,target:result.id,summary:cmd,fingerprint:ctx.fingerprint||""});
    validate(output);return {data:output,result};
  }
  function qr(w,l){return "STORVEX:LOC:"+w+":"+l;}
  function aging(d,w,now=new Date().toISOString()){
    const balances=W.balances(d);return d.advanced.stock.filter(b=>b.warehouseId===w).map(b=>{const v=balances.get(key(b)),ageDays=Math.max(0,Math.floor((Date.parse(day(now))-Date.parse(day(b.receivedAt)))/864e5));return {...b,ageDays,value:v&&!v.unknown&&v.qty&&Number.isFinite(v.value)?Math.round(v.value*b.quantity/v.qty):null};});
  }
  C.action=action;C.validateState=d=>{priorValidate(d);validate(d);};
  g.StorvexAdvanced={modes,statuses,strategies,migrate,config,profile,capacity,usage,suggest,atp,atpIndex,qr,aging,discrepancies,validate,held,active,metadata,eligible};
})(globalThis);

// V1.8 stored in the same partitioned snapshot as ledger; no external stock tables.
function setupStorvexV180() {
  var p=PropertiesService.getScriptProperties(), ss=SpreadsheetApp.openById(p.getProperty("SPREADSHEET_ID"));
  if(p.getProperty("AUTOMATION_SCHEMA_V17")!=="17") throw Error("Nâng cấp từ V1.7.0: chạy setupStorvexV170 trước nếu chưa thiết lập.");
  return withLock_(function(){
    var current=latest_(ss), backup=p.getProperty("RELEASE_BACKUP_V180");
    if(!backup){
      var f=ss.copy("Storvex-before-v180-"+Date.now());
      DriveApp.getFileById(f.getId()).moveTo(DriveApp.getFolderById(p.getProperty("DRIVE_FOLDER_ID")));
      backup=f.getId();p.setProperty("RELEASE_BACKUP_V180",backup);
    }
    if(current.data.advanced?.schema!==18){
      var next=StorvexAdvanced.migrate(current.data);
      next.revision++;
      next.audit.push({id:Utilities.getUuid(),at:new Date().toISOString(),actor:"migration",action:"MIGRATION_V180",target:"inventory",summary:"Khởi tạo chi tiết tồn; không thay đổi ledger"});
      snapshot_(ss,next,Utilities.getUuid());
    }
    p.setProperty("INVENTORY_SCHEMA_V18","18");p.setProperty("STORVEX_RELEASE","1.8.0");
    return {status:"APPLIED_OR_VERIFIED",version:"1.8.0",backupId:backup};
  });
}
var ADVANCED_COMMANDS_=["advanced.return","advanced.count.add","advanced.receive.manual","advanced.issue","advanced.config","advanced.location","advanced.product","advanced.tag","advanced.status","advanced.reserve","advanced.release","advanced.receive.create","advanced.receive.qc","advanced.receive.putaway","advanced.receive.commit","advanced.pick.create","advanced.pick.scan","advanced.pack","advanced.ship","advanced.task.cancel","advanced.move","advanced.count.create","advanced.count.record","advanced.count.commit"];
// Require warehouse-wide inventory management, not a fabricated ownership record.
(function(){
  var P=StorvexSecurity,old=P.authorize,project=P.project,rule=P.commandRule;
  function resource(cmd){
    if(["advanced.config","advanced.location","advanced.product"].includes(cmd))return "warehouses";
    if(cmd==="advanced.receive.manual")return "receipts";
    if(cmd==="advanced.issue")return "issues";
    if(cmd==="advanced.move")return "transfers";
    if(cmd==="advanced.return"||cmd.indexOf("advanced.receive.")===0||["advanced.ship","advanced.pack","advanced.pick.create","advanced.pick.scan"].includes(cmd))return "commercial";
    if(cmd.indexOf("advanced.count.")===0)return "stocktake";
    return "inventory";
  }
  P.commandRule=function(d,cmd,input){
    if(!ADVANCED_COMMANDS_.includes(cmd))return rule(d,cmd,input);
    var a=input.value||input,r=d.advanced?.tasks.find(t=>t.id===a.id&&t.warehouseId===a.warehouseId);
    return {resource:resource(cmd),action:["advanced.return","advanced.receive.manual","advanced.issue","advanced.move","advanced.receive.commit","advanced.ship","advanced.count.commit"].includes(cmd)?"post":"manage",wh:a.warehouseId,record:r||a};
  };
  P.authorize=function(d,u,s,cmd,input){
    if(!ADVANCED_COMMANDS_.includes(cmd))return old(d,u,s,cmd,input);
    var a=input.value||input,w=a.warehouseId,r=P.commandRule(d,cmd,input),byTask=d.advanced?.tasks.find(t=>t.id===a.id&&t.warehouseId===w),orderId=a.orderId||byTask?.orderId;
    if(!w||!P.can(u,s,"inventory","manage",null,w)||!P.can(u,s,r.resource,r.action==="post"&&r.resource==="commercial"?"update":r.action,null,w))throw Error("PERMISSION: Thiếu quyền quản lý tác nghiệp kho");
    if(orderId){
      var order=(d.commercialOrders||[]).find(o=>o.id===orderId&&o.warehouseId===w);
      if(!order||!P.can(u,s,"commercial","update",P.enriched(s,"commercial",order),w))throw Error("PERMISSION: Không có quyền đối với đơn");
    }
    if(["advanced.count.commit","advanced.receive.manual"].includes(cmd)&&!P.can(u,s,"cost","read",null,w))throw Error("PERMISSION: Cần quyền giá vốn để điều chỉnh kiểm kê");
    return r;
  };
  P.project=function(d,u,s){
    var out=project(d,u,s);
    if(!d.advanced)return out;
    var a=d.advanced,ws=new Set(out.warehouses.filter(w=>P.can(u,s,"inventory","read",null,w.id)).map(w=>w.id)),ps=new Set(out.products.map(p=>p.id)),ls=new Set(out.locations.map(l=>l.id)),os=new Set(out.commercialOrders.map(o=>o.id)),ds=new Set(out.documents.map(o=>o.id)),ts=new Set(out.transfers.map(o=>o.id)),copy=x=>JSON.parse(JSON.stringify(x));
    var visible=x=>ws.has(x.warehouseId)&&(!x.productId||ps.has(x.productId))&&(!x.locationId||ls.has(x.locationId));
    var stock=a.stock.filter(visible).map(copy),ids=new Set(stock.map(b=>b.id));
    var reservations=a.reservations.filter(r=>visible(r)&&P.can(u,s,"inventory","read",null,r.warehouseId)).map(r=>({...copy(r),orderId:os.has(r.orderId)?r.orderId:"",note:P.can(u,s,"inventory","manage",null,r.warehouseId)?r.note:"",allocations:r.allocations.filter(x=>ids.has(x.bucketId))}));
    var tasks=a.tasks.filter(t=>visible(t)&&(!t.orderId||os.has(t.orderId))&&P.can(u,s,t.type==="COUNT"?"stocktake":"commercial","read",t,t.warehouseId)).map(t=>{
      var v=copy(t);if(v.blind&&v.status==="COUNTING"){delete v.quantity;v.counts.forEach(c=>delete c.expected);}return v;
    });
    var transit=a.transit.filter(b=>ps.has(b.productId)&&[...ts].some(t=>b.transferKey===t+":"+b.productId)).map(copy);
    var events=a.events.filter(e=>visible(e)&&(!e.transferId||ts.has(e.transferId))&&(!e.docId||ds.has(e.docId))&&(!e.orderId||os.has(e.orderId))).map(e=>({...copy(e),pieces:e.pieces.filter(b=>visible(b))}));
    out.advanced={schema:18,configs:a.configs.filter(visible).map(copy),profiles:a.profiles.filter(visible).map(copy),locations:a.locations.filter(visible).map(copy),stock,transit,reservations,tasks,events,serialRegistry:[...new Set([...stock,...transit].map(b=>b.serial).filter(Boolean))]};
    // Do not disclose invisible receipt IDs or origin references from another warehouse.
    var ledgerIds=new Set(out.ledger.map(l=>l.id));
    for(var b of [...out.advanced.stock,...out.advanced.transit,...out.advanced.events.flatMap(e=>e.pieces)])if(!ledgerIds.has(b.originId))b.originId="";
    return out;
  };
  var oldTarget=approvalTarget_;
  ["advanced.return","advanced.receive.manual","advanced.issue","advanced.move","advanced.receive.commit","advanced.ship","advanced.count.commit"].forEach(cmd=>APPROVAL_COMMANDS_V16_.push(cmd));
  approvalTarget_=function(ss,d,cmd,input){
    if(!cmd.startsWith("advanced."))return oldTarget(ss,d,cmd,input);
    var a=input.value||input,w=a.warehouseId,t=d.advanced?.tasks.find(t=>t.id===a.id&&t.warehouseId===w),b=d.advanced?.stock.find(b=>b.id===a.bucketId&&b.warehouseId===w);
    if(!w||!t&&!b&&!["advanced.return","advanced.receive.manual","advanced.issue"].includes(cmd))throw Error("Không tìm thấy tác vụ/lô để duyệt");
    // Conservative value: unknown value requires approval at every threshold; hash pins stock revision.
    return {record:{id:t?.id||b?.id||a.orderId||a.productId,warehouseId:w,kind:cmd==="advanced.ship"?"SALE":"IN"},resource:resource(cmd),warehouses:[w],amount:Number.MAX_SAFE_INTEGER,unknown:true,hash:storageHash_(JSON.stringify({revision:d.revision,command:cmd,input,task:t,bucket:b}))};
  };
})();
