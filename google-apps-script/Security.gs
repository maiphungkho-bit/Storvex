var SEC_TABLES_ = { users: "UsersV16", roles: "RolesV16", groups: "GroupsV16", departments: "DepartmentsV16", sessions: "SessionsV16", challenges: "ChallengesV16", attempts: "LoginAttemptsV16", delegations: "DelegationsV16", approvals: "ApprovalsV16", recordAccess: "RecordAccessV16", preferences: "PreferencesV16", settings: "SecuritySettingsV16", audit: "SecurityAuditV16", workflows: "WorkflowsV16", requests: "RequestsV16", views: "ReportViewsV16", operations: "OperationsV16", transports: "StateTransfersV16" };
function secTable_(ss, key) {
  var name = SEC_TABLES_[key];
  if (!name) throw Error("Security table invalid");
  var sh = ss.getSheetByName(name);
  if (!sh) throw Error("Chạy setupSecurityV16 trước khi đăng nhập.");
  return sh;
}
function secRows_(ss, key) {
  if (typeof AUTO_KEYS_!=="undefined" && AUTO_KEYS_[key]) return autoRows_(ss,key);
  var sh = secTable_(ss, key), groups = /* @__PURE__ */ Object.create(null), out = /* @__PURE__ */ Object.create(null);
  if (sh.getLastRow() < 2) return [];
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues();
  rows.forEach(function(r, index) {
    var id = r[1];
    if (!groups[id]) groups[id] = { id: r[0], total: Number(r[3]), parts: [], at: 0 };
    groups[id].parts[Number(r[2])] = String(r[4]).slice(1);
    groups[id].at++;
    if (groups[id].at === groups[id].total) {
      var x = JSON.parse(groups[id].parts.join(""));
      Object.defineProperty(x, "_row", { value: index + 2, enumerable: false });
      out[x.id] = x;
      delete groups[id];
    }
  });
  return Object.keys(out).map(function(k) {
    return out[k];
  });
}
function secWrite_(ss, key, obj) {
  if (typeof AUTO_KEYS_!=="undefined" && AUTO_KEYS_[key]) return autoPut_(ss,key,obj);
  var sh = secTable_(ss, key), s = JSON.stringify(obj), rev = Utilities.getUuid(), n = Math.max(1, Math.ceil(s.length / 25e3));
  for (var i = 0; i < n; i++) sh.appendRow([obj.id, rev, i, n, ":" + s.slice(i * 25e3, (i + 1) * 25e3), (/* @__PURE__ */ new Date()).toISOString()]);
  SpreadsheetApp.flush();
  return obj;
}
function secGet_(ss, key, id) {
  if (typeof AUTO_KEYS_!=="undefined" && AUTO_KEYS_[key]) return autoGet_(ss,key,id);
  return secRows_(ss, key).find(function(x) {
    return x.id === id;
  });
}
function secState_(ss) {
  var s = {};
  ["users", "roles", "groups", "departments", "delegations", "recordAccess", "settings"].forEach(function(k) {
    s[k] = secRows_(ss, k);
  });
  return s;
}
function secSafe_(v) {
  if (!v || typeof v !== "object") return v;
  var x = JSON.parse(JSON.stringify(v));
  function clean(o) {
    Object.keys(o).forEach(function(k) {
      if (/password|cipher|secret|digest|csrf|recovery|ticket|hash|pendingMfa/i.test(k)) delete o[k];
      else if (k === "mfa") o[k] = !!o[k];
      else if (o[k] && typeof o[k] === "object") clean(o[k]);
    });
  }
  clean(x);
  return x;
}
function secAudit_(ss, req, user, before, after, status) {
  return secAuditIndexed_(ss, req, user, before, after, status);
}
function setupSecurityV16() {
  return withLock_(function() {
    var p = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.openById(p.getProperty("SPREADSHEET_ID"));
    if (p.getProperty("SECURITY_SCHEMA_V16") === "16") return { status: "ALREADY_APPLIED", backupId: p.getProperty("SECURITY_BACKUP_V16") };
    latest_(ss);
    var backup = p.getProperty("SECURITY_BACKUP_V16");
    if (!backup) {
      var f = ss.copy("Storvex-pre-v160-" + Date.now());
      p.setProperty("SECURITY_BACKUP_V16", f.getId());
      backup = f.getId();
    }
    DriveApp.getFileById(backup).moveTo(DriveApp.getFolderById(p.getProperty("DRIVE_FOLDER_ID")));
    Object.keys(SEC_TABLES_).forEach(function(k) {
      var name = SEC_TABLES_[k], sh = ss.getSheetByName(name) || ss.insertSheet(name);
      if (!sh.getLastRow()) {
        sh.appendRow(["ID", "Revision", "Chunk", "Chunks", "JSON", "At"]);
        sh.setFrozenRows(1);
      }
    });
    StorvexSecurity.defaults().forEach(function(r) {
      if (!secGet_(ss, "roles", r.id)) secWrite_(ss, "roles", Object.assign({ version: 1, active: true }, r));
    });
    if (!secGet_(ss, "settings", "global")) secWrite_(ss, "settings", { id: "global", version: 1, approvalWarehouses: [], sessionHours: 8, requireMfa: false });
    p.setProperty("SECURITY_SCHEMA_V16", "16");
    return { status: "APPLIED", backupId: backup };
  });
}
function secSession_(ss, req, allowMustChange) {
  var session = secGet_(ss, "sessions", req.authDigest || "");
  if (!session || session.revoked || Date.parse(session.expires) <= Date.now()) throw Error("AUTH: Phiên đăng nhập đã hết hạn.");
  var s = secState_(ss), user = s.users.find(function(x) {
    return x.id === session.userId;
  });
  if (!user || user.active === false || session.epoch !== user.epoch) throw Error("AUTH: Tài khoản hoặc phiên không còn hiệu lực.");
  if (req.command !== "auth.session" && !equal_(session.csrf, String(req.csrf || ""))) throw Error("CSRF: Yêu cầu không hợp lệ.");
  if (user.mustChange && !allowMustChange) throw Error("PASSWORD_CHANGE_REQUIRED: Cần đổi mật khẩu tạm trước khi dùng hệ thống.");
  return { user, session, state: s };
}
function secPublicSession_(ctx) {
  return { ok: true, user: StorvexSecurity.publicUser(ctx.user), csrf: ctx.session.csrf, grants: StorvexSecurity.grants(ctx.user, ctx.state), resources: StorvexSecurity.resources, actions: StorvexSecurity.actions, scopes: StorvexSecurity.scopes };
}
function secAuth_(ss, req) {
  var a = req.data || {}, cmd = req.command, now = Date.now();
  if (cmd === "auth.bootstrap") {
    if (secRows_(ss, "users").length) return { ok: true, exists: true };
    if (!a.passwordHash || !/^scrypt:/.test(a.passwordHash)) throw Error("Invalid password material");
    var u = { id: "user-root", username: "admin", name: "Quản trị tối cao", active: true, roleIds: ["super"], warehouseIds: ["*"], groupIds: [], departmentId: "", passwordHash: a.passwordHash, epoch: 1, credentialVersion: 1, version: 1, mustChange: true };
    secAudit_(ss, req, u, null, StorvexSecurity.publicUser(u), "INTENT");
    secWrite_(ss, "users", u);
    secAudit_(ss, req, u, null, StorvexSecurity.publicUser(u));
    return { ok: true };
  }
  if (cmd === "auth.challenge") {
    var username = String(a.username || "").trim().toLowerCase(), keys = ["u:" + signature_(username, PropertiesService.getScriptProperties().getProperty("GAS_SECRET")), "i:" + req.clientIp];
    keys.forEach(function(id) {
      var r = secGet_(ss, "attempts", id);
      if (r && r.until > now && r.count >= (id.indexOf("i:") === 0 ? 100 : 10)) throw Error("RATE: Quá nhiều lần thử. Vui lòng thử sau 15 phút.");
      if (!r || r.until <= now) r = { id, count: 0, until: now + 9e5 };
      r.count++;
      secWrite_(ss, "attempts", r);
    });
    var user = secRows_(ss, "users").find(function(x) {
      return x.username === username && x.active !== false;
    }), ticket = { id: Utilities.getUuid(), userId: user ? user.id : "", credentialVersion: user ? user.credentialVersion : 0, until: now + 6e4, used: false, keys };
    secWrite_(ss, "challenges", ticket);
    return { ok: true, ticket: ticket.id, user: user ? { id: user.id, passwordHash: user.passwordHash, mfa: user.mfa || null, recovery: user.recovery || [], credentialVersion: user.credentialVersion } : null };
  }
  if (cmd === "auth.finish") {
    var ticket = secGet_(ss, "challenges", a.ticket);
    if (!ticket || ticket.used || ticket.until <= now) throw Error("AUTH: Đăng nhập không thành công.");
    ticket.used = true;
    secWrite_(ss, "challenges", ticket);
    var user = secGet_(ss, "users", ticket.userId), valid = a.success && user && user.active !== false && user.credentialVersion === ticket.credentialVersion;
    if (valid && user.mfa) {
      if (a.recoveryDigest) {
        var idx = (user.recovery || []).indexOf(a.recoveryDigest);
        if (idx < 0) valid = false;
        else user.recovery.splice(idx, 1);
      } else if (!Number.isInteger(a.mfaCounter) || a.mfaCounter < Math.floor(now / 3e4) - 1 || a.mfaCounter > Math.floor(now / 3e4) + 1 || a.mfaCounter <= (user.mfaCounter || 0)) valid = false;
      else user.mfaCounter = a.mfaCounter;
    }
    if (!valid) {
      secAudit_(ss, req, user || null, null, { usernameAttempt: true }, "LOGIN_FAILED");
      throw Error("AUTH: Tài khoản, mật khẩu hoặc mã xác thực không đúng.");
    }
    var settings = secGet_(ss, "settings", "global");
    if (settings.requireMfa && !user.mfa && (user.roleIds || []).indexOf("super") < 0) throw Error("AUTH: Tài khoản cần được quản trị viên hỗ trợ đăng ký MFA.");
    if (!/^[a-f0-9]{64}$/.test(a.digest || "") || !a.csrf) throw Error("Session material invalid");
    secWrite_(ss, "users", user);
    var session = { id: a.digest, userId: user.id, epoch: user.epoch, csrf: a.csrf, createdAt: new Date(now).toISOString(), expires: new Date(now + (settings.sessionHours || 8) * 36e5).toISOString(), device: String(req.device || "").slice(0, 200), ip: req.clientIp, revoked: false };
    secWrite_(ss, "sessions", session);
    secAudit_(ss, req, user, null, { userId: user.id }, "LOGIN_SUCCESS");
    return secPublicSession_({ user, session, state: secState_(ss) });
  }
  var ctx = secSession_(ss, req, true), u = ctx.user;
  if (cmd === "auth.session") return secPublicSession_(ctx);
  if (cmd === "auth.logout") {
    ctx.session.revoked = true;
    secWrite_(ss, "sessions", ctx.session);
    secAudit_(ss, req, u, null, { revoked: true });
    return { ok: true };
  }
  if (cmd === "auth.material") {
    var attempt = secGet_(ss, "attempts", "reauth:" + u.id);
    if (attempt && attempt.until > now && attempt.count >= 10) throw Error("RATE: Quá nhiều lần xác thực lại. Thử sau 15 phút.");
    if (!attempt || attempt.until <= now) attempt = { id: "reauth:" + u.id, count: 0, until: now + 9e5 };
    attempt.count++;
    secWrite_(ss, "attempts", attempt);
    return { ok: true, passwordHash: u.passwordHash, mfa: u.mfa || null, pendingMfa: u.pendingMfa || null, recovery: u.recovery || [], credentialVersion: u.credentialVersion, userId: u.id };
  }
  if (cmd === "auth.password") {
    if (a.credentialVersion !== u.credentialVersion || !a.verified || !/^scrypt:/.test(a.passwordHash || "")) throw Error("AUTH: Xác thực lại mật khẩu không thành công.");
    var before = StorvexSecurity.publicUser(u);
    u.passwordHash = a.passwordHash;
    u.mustChange = false;
    u.epoch++;
    u.credentialVersion++;
    u.version++;
    secAudit_(ss, req, u, before, StorvexSecurity.publicUser(u), "INTENT");
    secWrite_(ss, "users", u);
    secAudit_(ss, req, u, before, StorvexSecurity.publicUser(u));
    return { ok: true, relogin: true };
  }
  if (cmd === "auth.mfa.stage") {
    if (!a.verified || a.credentialVersion !== u.credentialVersion) throw Error("AUTH: Cần xác thực lại mật khẩu.");
    u.pendingMfa = { cipher: a.cipher, until: now + 6e5 };
    secWrite_(ss, "users", u);
    secAudit_(ss, req, u, null, { staged: true });
    return { ok: true };
  }
  if (cmd === "auth.mfa.confirm") {
    if (!u.pendingMfa || u.pendingMfa.until < now || !a.verified || a.cipher !== u.pendingMfa.cipher) throw Error("Mã xác thực không đúng hoặc đã hết hạn.");
    u.mfa = u.pendingMfa.cipher;
    u.pendingMfa = null;
    u.recovery = a.recovery;
    u.mfaCounter = a.mfaCounter;
    u.epoch++;
    u.credentialVersion++;
    u.version++;
    secWrite_(ss, "users", u);
    secAudit_(ss, req, u, null, { mfa: true });
    return { ok: true, relogin: true };
  }
  if (cmd === "auth.mfa.disable") {
    if (!a.verified || a.credentialVersion !== u.credentialVersion) throw Error("AUTH: Cần mật khẩu và mã MFA hợp lệ.");
    u.mfa = null;
    u.pendingMfa = null;
    u.recovery = [];
    u.epoch++;
    u.credentialVersion++;
    u.version++;
    secWrite_(ss, "users", u);
    secAudit_(ss, req, u, null, { mfa: false });
    return { ok: true, relogin: true };
  }
  throw Error("Unknown auth command");
}
function secValidId_(id) {
  if (typeof id !== "string" || !/^[\w-]{1,100}$/.test(id)) throw Error("ID không hợp lệ.");
  return id;
}
function secVersion_(old, a) {
  if (old && a.version !== old.version) throw Error("CONFLICT: Dữ liệu đã thay đổi, hãy tải lại trước khi lưu.");
}
function secCommand_(ss, req, ctx, d) {
  var a = req.data || {}, cmd = req.command, u = ctx.user, s = ctx.state, P = StorvexSecurity;
  var applied = secRequest_(ss, req.requestId);
  if (applied && applied.status === "APPLIED" && applied.fingerprint) {
    if (applied.fingerprint !== (req.inputFingerprint || storageHash_(cmd + JSON.stringify(a) + u.id)) || applied.actor !== u.id || applied.command !== cmd) throw Error("Mã yêu cầu đã dùng với dữ liệu khác.");
    return { ok: true, duplicate: true };
  }
  if (applied && applied.status === "INTENT" && applied.actor === u.id) {
    var committed = null;
    ["users", "roles", "groups", "departments", "delegations", "approvals", "recordAccess", "preferences", "settings", "workflows"].some(function(key2) {
      committed = secRows_(ss, key2).find(function(x2) {
        return x2.requestId === req.requestId;
      });
      return !!committed;
    });
    if (committed) {
      if (applied.fingerprint !== (req.inputFingerprint || storageHash_(cmd + JSON.stringify(a) + u.id))) throw Error("Mã yêu cầu đã dùng với dữ liệu khác.");
      secAudit_(ss, req, u, null, committed);
      return { ok: true, duplicate: true };
    }
  }
  function manage() {
    if (!P.can(u, s, "security", "manage")) throw Error("Không có quyền quản trị người dùng.");
  }
  function save(key2, value2, old2) {
    secVersion_(old2, a);
    value2.version = (old2 ? old2.version : 0) + 1;
    value2.requestId = req.requestId;
    var prior = secRequest_(ss, req.requestId), fingerprint = req.inputFingerprint || storageHash_(cmd + JSON.stringify(a) + u.id);
    if (prior && prior.fingerprint && prior.fingerprint !== fingerprint) throw Error("Mã yêu cầu đã dùng.");
    secAudit_(ss, req, u, old2, value2, "INTENT");
    secWrite_(ss, key2, value2);
    var event = secAudit_(ss, req, u, old2, value2);
    return { ok: true, value: key2 === "users" ? P.publicUser(value2) : secSafe_(value2) };
  }
  if (cmd === "security.overview") {
    manage();
    return { ok: true, users: s.users.map(P.publicUser), recordAccess: s.recordAccess, roles: s.roles, groups: s.groups, departments: s.departments, delegations: s.delegations, settings: s.settings[0], warehouses: d.warehouses || [], workflows: secRows_(ss, "workflows"), resources: P.resources, actions: P.actions, scopes: P.scopes };
  }
  if (cmd === "security.user.save") {
    manage();
    var id = a.id ? secValidId_(a.id) : Utilities.getUuid(), old = s.users.find(function(x2) {
      return x2.id === id;
    }), value = old ? JSON.parse(JSON.stringify(old)) : { id, epoch: 1, credentialVersion: 1 };
    var name = String(a.name || "").trim(), username = String(a.username || "").trim().toLowerCase();
    if (!name || name.length > 120 || !/^[a-z0-9._-]{3,60}$/.test(username) || s.users.some(function(x2) {
      return x2.id !== id && x2.username === username;
    })) throw Error("Tên hoặc tài khoản không hợp lệ/trùng.");
    if (!Array.isArray(a.roleIds) || !a.roleIds.length || a.roleIds.some(function(r2) {
      return !s.roles.some(function(x2) {
        return x2.id === r2 && x2.active !== false;
      });
    }) || !Array.isArray(a.warehouseIds) || a.warehouseIds.some(function(w) {
      return w !== "*" && !(d.warehouses || []).some(function(x2) {
        return x2.id === w;
      });
    })) throw Error("Vai trò hoặc kho không hợp lệ.");
    var root = (u.roleIds || []).includes("super");
    if (!root && (old && old.roleIds.includes("super") || a.roleIds.includes("super") || a.roleIds.includes("administrator") || a.warehouseIds.includes("*"))) throw Error("Chỉ quản trị tối cao được cấp quyền này.");
    if (a.roleIds.includes("super") && !a.warehouseIds.includes("*")) throw Error("Quản trị tối cao cần phạm vi toàn bộ kho.");
    if (a.departmentId && !s.departments.some(function(x2) {
      return x2.id === a.departmentId && x2.active !== false;
    }) || !Array.isArray(a.groupIds) || a.groupIds.some(function(g) {
      return !s.groups.some(function(x2) {
        return x2.id === g && x2.active !== false;
      });
    })) throw Error("Nhóm hoặc phòng ban không hợp lệ.");
    Object.assign(value, { username, name, email: String(a.email || "").slice(0, 160), active: a.active !== false, roleIds: a.roleIds, warehouseIds: a.warehouseIds, departmentId: a.departmentId || "", groupIds: a.groupIds });
    if (old && old.roleIds.includes("super") && (!value.roleIds.includes("super") || !value.active) && !s.users.some(function(x2) {
      return x2.id !== id && x2.active !== false && x2.roleIds.includes("super");
    })) throw Error("Phải giữ ít nhất một quản trị tối cao đang hoạt động.");
    if (!old && !a.passwordHash) throw Error("Cần mật khẩu tạm cho tài khoản mới.");
    if (a.passwordHash) {
      if (!/^scrypt:/.test(a.passwordHash)) throw Error("Password material invalid");
      value.passwordHash = a.passwordHash;
      value.mustChange = true;
      value.credentialVersion++;
    }
    if (old) value.epoch++;
    return save("users", value, old);
  }
  if (cmd === "security.role.save") {
    manage();
    if (!(u.roleIds || []).includes("super")) throw Error("Chỉ quản trị tối cao được sửa quyền.");
    var id = a.id ? secValidId_(a.id) : Utilities.getUuid(), old = s.roles.find(function(x2) {
      return x2.id === id;
    });
    if (old && old.system) throw Error("Vai trò hệ thống được bảo vệ; hãy tạo vai trò riêng.");
    var value = { id, name: String(a.name || "").trim(), grants: a.grants, active: a.active !== false, system: false };
    P.validateRole(value);
    return save("roles", value, old);
  }
  if (cmd === "security.group.save" || cmd === "security.department.save") {
    manage();
    var key = cmd === "security.group.save" ? "groups" : "departments", id = a.id ? secValidId_(a.id) : Utilities.getUuid(), old = s[key].find(function(x2) {
      return x2.id === id;
    }), value = { id, name: String(a.name || "").trim().slice(0, 120), active: a.active !== false };
    if (!value.name) throw Error("Cần nhập tên.");
    if (key === "groups") {
      if (!(u.roleIds || []).includes("super") && (a.roleIds || []).length) throw Error("Chỉ quản trị tối cao được cấp vai trò qua nhóm.");
      if (!Array.isArray(a.roleIds) || a.roleIds.some(function(r2) {
        return ["super", "administrator"].includes(r2) || !s.roles.some(function(x2) {
          return x2.id === r2;
        });
      })) throw Error("Vai trò nhóm không hợp lệ.");
      value.roleIds = a.roleIds;
    }
    return save(key, value, old);
  }
  if (cmd === "security.settings.save") {
    manage();
    if (!(u.roleIds || []).includes("super")) throw Error("Chỉ quản trị tối cao được sửa bảo mật.");
    if (![1, 2, 4, 8, 12].includes(a.sessionHours) || !Array.isArray(a.approvalWarehouses) || a.approvalWarehouses.some(function(w) {
      return !(d.warehouses || []).some(function(x2) {
        return x2.id === w;
      });
    })) throw Error("Cấu hình không hợp lệ.");
    if (a.requireMfa && s.users.some(function(x2) {
      return x2.active !== false && !x2.roleIds.includes("super") && !x2.mfa;
    })) throw Error("Cần đăng ký MFA cho tất cả tài khoản thường đang hoạt động trước.");
    return save("settings", { id: "global", sessionHours: a.sessionHours, approvalWarehouses: a.approvalWarehouses, requireMfa: !!a.requireMfa }, s.settings[0]);
  }
  if (cmd === "security.audit") {
    manage();
    var page = secAuditPage_(ss, a);
    if (!P.can(u, s, "cost", "read") || !P.can(u, s, "salePrice", "read") || !P.can(u, s, "contacts", "read")) page.rows.forEach(function(x2) {
      delete x2.before;
      delete x2.after;
      x2.redacted = true;
    });
    return page;
  }
  if (cmd === "security.loginHistory" || cmd === "security.activity") {
    var page = secAuditPage_(ss, a), admin = P.can(u, s, "security", "manage");
    page.rows = page.rows.filter(function(x2) {
      return (admin || x2.actor === u.id) && (cmd === "security.loginHistory" ? x2.status === "LOGIN_SUCCESS" || x2.status === "LOGIN_FAILED" : x2.command.indexOf("auth.") !== 0);
    }).map(function(x2) {
      return { id: x2.id, at: x2.at, actor: x2.actor, command: x2.command, status: x2.status, device: x2.device, ip: x2.ip };
    });
    return page;
  }
  if (cmd === "security.devices") {
    var all = secRows_(ss, "sessions").filter(function(x2) {
      return x2.userId === u.id;
    }), devices = {};
    all.forEach(function(x2) {
      var id2 = signature_((x2.device || "") + "|" + (x2.ip || ""), PropertiesService.getScriptProperties().getProperty("GAS_SECRET"));
      if (!devices[id2]) devices[id2] = { id: id2, name: x2.device, latest: x2.createdAt, count: 0, active: 0, current: false };
      var dev = devices[id2];
      dev.count++;
      if (!x2.revoked && Date.parse(x2.expires) > Date.now()) dev.active++;
      if (Date.parse(x2.createdAt) > Date.parse(dev.latest)) dev.latest = x2.createdAt;
      if (x2.id === ctx.session.id) dev.current = true;
    });
    return { ok: true, rows: Object.keys(devices).map(function(id2) {
      return devices[id2];
    }) };
  }
  if (cmd === "security.device.revoke") {
    var all = secRows_(ss, "sessions").filter(function(x2) {
      return x2.userId === u.id && !x2.revoked;
    }), count = 0;
    secAudit_(ss, req, u, null, { device: a.id }, "INTENT");
    all.forEach(function(x2) {
      var id2 = signature_((x2.device || "") + "|" + (x2.ip || ""), PropertiesService.getScriptProperties().getProperty("GAS_SECRET"));
      if (id2 === a.id) {
        x2.revoked = true;
        secWrite_(ss, "sessions", x2);
        count++;
      }
    });
    secAudit_(ss, req, u, null, { revoked: count });
    return { ok: true };
  }
  if (cmd === "security.sessions") {
    var all = secRows_(ss, "sessions"), admin = P.can(u, s, "security", "manage");
    return { ok: true, rows: all.filter(function(x2) {
      return admin || x2.userId === u.id;
    }).map(function(x2) {
      return { id: x2.id, userId: x2.userId, createdAt: x2.createdAt, expires: x2.expires, device: x2.device, ip: x2.ip, revoked: x2.revoked, current: x2.id === ctx.session.id };
    }) };
  }
  if (cmd === "security.session.revoke") {
    var x = secGet_(ss, "sessions", a.id);
    if (!x || x.userId !== u.id && !P.can(u, s, "security", "manage")) throw Error("Không có quyền.");
    if (x.userId !== u.id) {
      var target = s.users.find(function(z) {
        return z.id === x.userId;
      });
      if (target && target.roleIds.includes("super") && !u.roleIds.includes("super")) throw Error("Không có quyền thu hồi phiên quản trị tối cao.");
    }
    x.revoked = true;
    secAudit_(ss, req, u, null, { revoked: true, userId: x.userId }, "INTENT");
    secWrite_(ss, "sessions", x);
    secAudit_(ss, req, u, null, { revoked: true, userId: x.userId });
    return { ok: true };
  }
  if (cmd === "profile.save") {
    var value = JSON.parse(JSON.stringify(u));
    value.name = String(a.name || "").trim().slice(0, 120);
    value.email = String(a.email || "").slice(0, 160);
    if (!value.name) throw Error("Cần nhập họ tên.");
    return save("users", value, u);
  }
  if (cmd === "preferences.get") {
    return { ok: true, value: secGet_(ss, "preferences", u.id) || { id: u.id, version: 0, desktop: {}, mobile: {} } };
  }
  if (cmd === "preferences.save") {
    var old = secGet_(ss, "preferences", u.id);
    if (!["light", "dark"].includes(a.theme) || !Array.isArray(a.pins) || a.pins.length > 4 || a.pins.some(function(x2) {
      return typeof x2 !== "string" || x2.length > 40;
    })) throw Error("Tùy chọn không hợp lệ.");
    var value = old ? JSON.parse(JSON.stringify(old)) : { id: u.id, desktop: {}, mobile: {} };
    value.shared = { theme: a.theme };
    value[a.device === "mobile" ? "mobile" : "desktop"] = { theme: a.theme, pins: a.pins };
    return save("preferences", value, old);
  }
  if (cmd === "security.assign") {
    manage();
    if (!["receipts", "issues", "transfers", "commercial"].includes(a.resource)) throw Error("Loại đối tượng không hợp lệ.");
    var list = a.resource === "transfers" ? d.transfers : a.resource === "commercial" ? d.commercialOrders : d.documents, r = (list || []).find(function(x2) {
      return x2.id === a.recordId;
    });
    if (!r || a.resource === "receipts" && r.kind !== "IN" || a.resource === "issues" && r.kind !== "OUT") throw Error("Không tìm thấy chứng từ.");
    if (!Array.isArray(a.assignedTo) || a.assignedTo.some(function(x2) {
      return !s.users.some(function(y) {
        return y.id === x2;
      });
    }) || a.departmentId && !s.departments.some(function(x2) {
      return x2.id === a.departmentId;
    }) || !Array.isArray(a.groupIds) || a.groupIds.some(function(x2) {
      return !s.groups.some(function(y) {
        return y.id === x2;
      });
    })) throw Error("Phân công không hợp lệ.");
    var id = a.resource + ":" + r.id, old = secGet_(ss, "recordAccess", id);
    return save("recordAccess", { id, createdBy: old ? old.createdBy : r.actor || "user-root", assignedTo: a.assignedTo, departmentId: a.departmentId || "", groupIds: a.groupIds }, old);
  }
  if (cmd === "delegation.list") {
    return { ok: true, rows: (s.delegations || []).filter(function(x2) {
      return x2.from === u.id || x2.to === u.id || P.can(u, s, "security", "manage");
    }), users: P.can(u, s, "security", "manage") ? s.users.map(P.publicUser) : s.users.filter(function(x2) {
      return x2.active !== false;
    }).map(function(x2) {
      return { id: x2.id, name: x2.name };
    }) };
  }
  if (cmd === "delegation.save") {
    var id = a.id ? secValidId_(a.id) : Utilities.getUuid(), old = secGet_(ss, "delegations", id);
    if (old && old.from !== u.id) throw Error("Chỉ người ủy quyền được thay đổi.");
    var target = s.users.find(function(x2) {
      return x2.id === a.to && x2.active !== false;
    });
    if (!target || target.id === u.id || !Number.isFinite(Date.parse(a.fromAt)) || !Number.isFinite(Date.parse(a.until)) || Date.parse(a.until) <= Date.parse(a.fromAt) || Date.parse(a.until) - Date.parse(a.fromAt) > 31 * 864e5) throw Error("Người nhận/thời gian không hợp lệ (tối đa 31 ngày).");
    var value = { id, from: u.id, to: a.to, fromAt: a.fromAt, until: a.until, grants: a.grants, warehouseIds: a.warehouseIds, active: a.active !== false };
    P.validateRole({ name: "delegation", grants: value.grants });
    if (!Array.isArray(a.warehouseIds) || !a.warehouseIds.length || a.warehouseIds.some(function(w) {
      return w === "*" || !P.warehouse(u, w) || !(d.warehouses || []).some(function(x2) {
        return x2.id === w;
      });
    }) || a.grants.some(function(gr) {
      return ["*", "security", "settings"].includes(gr.resource) || gr.scope !== "all" || gr.actions.includes("*") || gr.actions.some(function(ac) {
        return !P.can(u, s, gr.resource, ac);
      });
    })) throw Error("Không được ủy quyền vượt quyền hiện có.");
    return save("delegations", value, old);
  }
  if (cmd === "approval.list") {
    return { ok: true, rows: secRows_(ss, "approvals").filter(function(x2) {
      var doc = approvalDocument_(ss, d, x2.documentId);
      return doc && (x2.requestedBy === u.id || P.can(u, s, P.resourceFor(doc), "approve", P.enriched(s, P.resourceFor(doc), doc), doc.warehouseId));
    }) };
  }
  if (cmd === "workflow.save") return secWorkflowSave_(ss, req, ctx, d);
  if (cmd === "approval.request") return secApprovalRequest_(ss, req, ctx, d);
  if (cmd === "approval.decide") return secApprovalDecide_(ss, req, ctx, d);
  throw Error("Thao tác bảo mật không hợp lệ.");
}
function secOwner_(d, kind, id) {
  var key = kind === "product" ? "products" : kind === "warehouse" ? "warehouses" : kind === "transfer" ? "transfers" : "documents";
  return (d[key] || []).find(function(x) {
    return x.id === id;
  });
}
function secOwnerVisible_(d, u, s, kind, id) {
  var r = secOwner_(d, kind, id);
  if (!r) return false;
  var res = kind === "document" ? StorvexSecurity.resourceFor(r) : kind === "product" ? "products" : kind === "warehouse" ? "warehouses" : "transfers";
  if (kind === "warehouse" && !StorvexSecurity.warehouse(u, r.id)) return false;
  if (kind === "transfer" && (!StorvexSecurity.warehouse(u, r.source) || !StorvexSecurity.warehouse(u, r.destination))) return false;
  return StorvexSecurity.visible(u, s, res, r);
}
function secFileRecord_(d, m) {
  var owner = secOwner_(d, m.kind, m.ownerId);
  return owner ? Object.assign({}, owner, { createdBy: m.createdBy || m.actor || owner.createdBy || owner.actor, warehouseId: m.kind === "warehouse" ? owner.id : owner.warehouseId }) : null;
}
function secCheckAux_(ss, d, req, ctx) {
  var cmd = req.command, a = req.data || {}, P = StorvexSecurity, u = ctx.user, s = ctx.state;
  if (["barcode.export", "backup", "storage.backup"].includes(cmd) && !P.can(u, s, "export", "read")) throw Error("Không có quyền xuất dữ liệu.");
  if (cmd === "storage.restore") {
    var restoreBackup = storageRows_(ss, "BackupV11").find(function(x) {
      return x.id === a.id;
    });
    if (restoreBackup && restoreBackup.format === 16 && !u.roleIds.includes("super")) throw Error("Chỉ quản trị tối cao được khôi phục toàn bộ cấu hình bảo mật.");
  }
  if (["storage.file", "storage.edit", "storage.upload"].includes(cmd)) {
    var m = cmd === "storage.upload" ? a : storageMedia_(ss).find(function(x) {
      return x.id === a.id;
    });
    var record = m && secFileRecord_(d, m);
    if (cmd === "storage.upload" && record) record.createdBy = u.id;
    if (!m || !record || !secOwnerVisible_(d, u, s, m.kind, m.ownerId) || !P.can(u, s, "files", cmd === "storage.file" ? "read" : cmd === "storage.upload" ? "create" : "update", record, record.warehouseId)) throw Error("Không có quyền truy cập tệp này.");
  }
  if (cmd.indexOf("barcode.") === 0 && cmd.indexOf("barcode.stocktake.") !== 0) {
    var rule = P.commandRule(d, cmd, a), record = Object.assign({}, a, { createdBy: u.id, actor: u.id });
    if (["barcode.save", "barcode.disable"].includes(cmd) && a.id) record = bcLatest_(ss, "product_barcodes").find(function(x) {
      return x.id === a.id;
    });
    if (cmd === "barcode.template" && a.id) record = bcLatest_(ss, "label_templates").find(function(x) {
      return x.id === a.id;
    });
    if (!record) throw Error("Không tìm thấy đối tượng mã vạch");
    if (rule.global && !u.warehouseIds.includes("*")) throw Error("Cấu hình/mã dùng chung yêu cầu phạm vi toàn bộ kho");
    if (cmd === "barcode.list") {
      if (!P.grants(u, s).some(function(g) {
        return (g.resource === "barcode" || g.resource === "*") && (g.actions.includes("read") || g.actions.includes("*"));
      })) throw Error("Không có quyền xem barcode");
    } else if (!P.can(u, s, "barcode", rule.action, record)) throw Error("Không có quyền thao tác barcode");
  }
  if (cmd.indexOf("barcode.stocktake.") === 0) {
    var st = cmd === "barcode.stocktake.create" ? Object.assign({}, a, { actor: u.id, createdBy: u.id, departmentId: u.departmentId, groupIds: u.groupIds }) : bcLatest_(ss, "stocktake_sessions").find(function(x) {
      return x.id === a.id;
    });
    if (!st || !st.warehouseId || !P.warehouse(u, st.warehouseId)) throw Error("Cần chỉ định kho được phép kiểm kê.");
    var rule = P.commandRule(d, cmd, a);
    if (!P.can(u, s, "stocktake", rule.action, st, st.warehouseId)) throw Error("Không có quyền kiểm kê.");
  }
  if (cmd === "barcode.asset") {
    var job = bcRows_(ss, "label_print_jobs").find(function(x) {
      return x.id === a.id;
    });
    if (!job || job.kind !== "logo" && job.actor !== u.id && !P.can(u, s, "settings", "manage")) throw Error("Không có quyền truy cập file xuất.");
  }
  if (cmd === "document.post") {
    var doc = d.documents.find(function(x) {
      return x.id === a.id;
    }), settings = s.settings[0] || {};
    if (doc && doc.status === "DRAFT" && ((settings.approvalWarehouses || []).includes(doc.warehouseId) || secRows_(ss, "workflows").some(function(w) {
      var estimate = approvalValueV16_(d, doc), total = estimate.amount;
      return w.active !== false && w.warehouseId === doc.warehouseId && (estimate.unknown || total >= w.min && (w.max === null || total < w.max));
    }))) {
      var approval = secGet_(ss, "approvals", "approval-" + doc.id);
      if (!approval || approval.status !== "APPROVED" || approval.hash !== approvalHash_(ss, doc, d)) throw Error("APPROVAL_REQUIRED: Phiếu cần được duyệt trước khi xác nhận.");
      var votes = (approval.steps || []).reduce(function(all, step) {
        return all.concat(step.votes || []);
      }, []);
      if (!votes.length) votes = [{ userId: approval.decidedBy, decision: "APPROVED" }];
      votes.filter(function(v) {
        return v.decision === "APPROVED";
      }).forEach(function(v) {
        var approver = s.users.find(function(x) {
          return x.id === v.userId;
        });
        if (!P.can(approver, s, P.resourceFor(doc), "approve", P.enriched(s, P.resourceFor(doc), doc), doc.warehouseId)) throw Error("Người duyệt không còn quyền.");
      });
    }
  }
}
function secProjectAux_(ss, d, req, ctx, result) {
  var P = StorvexSecurity, u = ctx.user, s = ctx.state;
  if (result.data) result.data = P.project(result.data, u, s);
  if (result.result && result.result.id) {
    var projected = P.project(d, u, s);
    var keys = ["documents", "transfers", "products", "commercialOrders", "suppliers", "customers", "warehouses", "locations"];
    var safeResult = null;
    for (var i = 0; i < keys.length; i++) {
      var r = (projected[keys[i]] || []).find(function(x) {
        return x.id === result.result.id;
      });
      if (r) {
        safeResult = r;
        break;
      }
    }
    result.result = safeResult || { id: result.result.id };
  }
  if (req.command === "storage.list") {
    result.media = (result.media || []).filter(function(x) {
      return secOwnerVisible_(d, u, s, x.kind, x.ownerId) && P.can(u, s, "files", "read", secFileRecord_(d, x));
    }).map(function(x) {
      var v = JSON.parse(JSON.stringify(x));
      delete v.fileId;
      return v;
    });
    if (!P.can(u, s, "settings", "manage")) {
      result.backups = [];
      result.settings = { auto: false, frequency: "daily", hour: 2, retention: 0 };
    }
  }
  if (req.command === "barcode.list") {
    result.sessions = (result.sessions || []).filter(function(x) {
      return x.warehouseId && P.warehouse(u, x.warehouseId) && P.can(u, s, "stocktake", "read", x, x.warehouseId);
    });
    result.history = (result.history || []).filter(function(x) {
      return x.actor === u.id || P.can(u, s, "audit", "read") && (u.warehouseIds || []).includes("*");
    });
    result.jobs = (result.jobs || []).filter(function(x) {
      return x.actor === u.id || P.can(u, s, "settings", "manage");
    }).map(function(x) {
      var y = Object.assign({}, x);
      delete y.fileId;
      return y;
    });
    result.rows = (result.rows || []).filter(function(row) {
      return P.can(u, s, "barcode", "read", row) && P.visible(u, s, "products", (d.products || []).find(function(p) {
        return p.id === row.productId;
      }) || {});
    });
  }
  if (result.row) {
    delete result.row.fileId;
    delete result.row.fingerprint;
  }
  if (result.backup) delete result.backup.fileId;
  if (result.session) delete result.session.snapshotRow;
  ["rows", "sessions", "history", "jobs"].forEach(function(k) {
    if (Array.isArray(result[k])) result[k].forEach(function(x) {
      delete x.fingerprint;
      delete x.snapshotRow;
    });
  });
  if (result.media && !Array.isArray(result.media)) delete result.media.fileId;
  return result;
}
