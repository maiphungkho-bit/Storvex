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
