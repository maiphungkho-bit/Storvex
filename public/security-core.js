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
