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
