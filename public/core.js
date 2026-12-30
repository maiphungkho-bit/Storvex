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
