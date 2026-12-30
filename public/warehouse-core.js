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
