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
