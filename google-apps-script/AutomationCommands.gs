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
