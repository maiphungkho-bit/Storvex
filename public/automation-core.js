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
