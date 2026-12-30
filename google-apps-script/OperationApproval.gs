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
