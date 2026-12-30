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
