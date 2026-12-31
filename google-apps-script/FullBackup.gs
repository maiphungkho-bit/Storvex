function fullBackup_(ss, d, type, requestId) {
  var existing = storageRows_(ss, "BackupV11").find(function(x) {
    return x.id === requestId;
  });
  if (existing) return existing;
  var release=d.advanced?.schema===18?"1.8.0":"1.6.0", label=d.advanced?.schema===18?"Storvex-v180-":"Storvex-v160-";
  var folder = storagePath_("Backups/" + type).createFolder(label + requestId), manifest = { format: 16, version: release, at: (/* @__PURE__ */ new Date()).toISOString(), revision: d.revision, data: {}, tables: {}, security: {}, binaries: {} };
  function save(section, key, value) {
    var text = JSON.stringify(value), f = folder.createFile(section + "-" + key + ".json", text, MimeType.PLAIN_TEXT);
    manifest[section][key] = { fileId: f.getId(), hash: storageHash_(text) };
  }
  Object.keys(d).forEach(function(k) {
    save("data", k, d[k]);
  });
  var media = storageMedia_(ss), extensions = bcBackupExtra_(ss);
  save("tables", "MediaV11", media);
  save("tables", "StorageSettingsV11", storageRows_(ss, "StorageSettingsV11"));
  Object.keys(extensions).forEach(function(k) {
    save("tables", k, extensions[k]);
  });
  Object.keys(SEC_TABLES_).filter(function(k) {
    return !["sessions", "challenges", "attempts", "requests", "operations", "transports", "auJobs", "auNotifications", "auSubscriptions", "auSignals", "auProposals", "auState", "auReports"].includes(k);
  }).forEach(function(k) {
    save("security", k, secRows_(ss, k));
  });
  if(typeof AUTO_KEYS_!=="undefined"&&PropertiesService.getScriptProperties().getProperty('AUTOMATION_SCHEMA_V17')==='17')save('security','auState',[autoGet_(ss,'auState','settings')]);
  var fileIds = media.filter(function(m) {
    return !m.deleted;
  }).map(function(m) {
    return m.fileId;
  });
  Object.keys(extensions).forEach(function(k) {
    extensions[k].forEach(function(x) {
      if (x.fileId) fileIds.push(x.fileId);
    });
  });
  Array.from(new Set(fileIds)).forEach(function(id) {
    var file2 = DriveApp.getFileById(id);
    if (file2.isTrashed()) throw Error("Tệp đang bị xóa: " + id);
    var copy = file2.makeCopy(file2.getName(), folder);
    manifest.binaries[id] = { fileId: copy.getId(), name: copy.getName(), size: copy.getSize() };
  });
  var raw = JSON.stringify(manifest), file = folder.createFile("manifest.json", JSON.stringify({ payload: raw, checksum: storageHash_(raw) }), MimeType.PLAIN_TEXT), record = { id: requestId, fileId: file.getId(), name: label + type + "-" + manifest.at + ".json", at: manifest.at, type, size: file.getSize(), revision: d.revision, format: 16, folderId: folder.getId(), files: Object.keys(manifest.binaries).length };
  storageAppend_(ss, "BackupV11", record);
  return record;
}
function fullReadBackup_(fileId) {
  var wrap = JSON.parse(DriveApp.getFileById(fileId).getBlob().getDataAsString());
  if (storageHash_(wrap.payload) !== wrap.checksum) throw Error("Checksum backup không khớp");
  var m = JSON.parse(wrap.payload);
  if (m.format !== 16) return { legacy: true, saved: m };
  var allowedTables = ["MediaV11", "StorageSettingsV11"].concat(BC_TABLES);
  if (Object.keys(m.tables).some(function(k) {
    return !allowedTables.includes(k);
  }) || Object.keys(m.security).some(function(k) {
    return !SEC_TABLES_[k] || ["sessions", "challenges", "attempts", "requests", "operations", "transports", "auJobs", "auNotifications", "auSubscriptions", "auSignals", "auProposals", "auReports"].includes(k);
  })) throw Error("Bảng trong backup không hợp lệ");
  var out = { manifest: m, data: {}, tables: {}, security: {} };
  ["data", "tables", "security"].forEach(function(section) {
    Object.keys(m[section]).forEach(function(k) {
      var ref = m[section][k], raw = DriveApp.getFileById(ref.fileId).getBlob().getDataAsString();
      if (storageHash_(raw) !== ref.hash) throw Error("Checksum sai tại " + section + "/" + k);
      out[section][k] = JSON.parse(raw);
    });
  });
  if(out.security.auState&&out.security.auState.some(function(x){return !x||x.id!=='settings';}))throw Error('Không được restore runtime automation state');
  StorvexCore.validateState(out.data);
  return out;
}
function fullRestore_(ss, d, req) {
  var a = req.data || {}, backup = storageRows_(ss, "BackupV11").find(function(x) {
    return x.id === a.id;
  });
  if (!backup) throw Error("Không tìm thấy backup");
  var saved = fullReadBackup_(backup.fileId);
  if (saved.legacy) return null;
  var diff = saved.data.products.map(function(p) {
    return { sku: p.sku, before: StorvexCore.stock(d, p.id), after: StorvexCore.stock(saved.data, p.id) };
  });
  if (req.command === "storage.preview") return { ok: true, revision: d.revision, products: saved.data.products.length, documents: saved.data.documents.length, stock: diff, full: true, files: Object.keys(saved.manifest.binaries).length };
  if (a.confirm !== "RESTORE" || a.revision !== d.revision) throw Error("CONFLICT: Cần xem trước lại trước khi khôi phục");
  if(typeof autoPauseForRestore_==="function")autoPauseForRestore_(ss);
  var props = PropertiesService.getScriptProperties(), pre = fullBackup_(ss, d, "Pre-Restore", "pre-" + req.requestId), folder = storagePath_("Media/Restored-v160").createFolder(req.requestId), mapped = {};
  Object.keys(saved.manifest.binaries).forEach(function(oldId) {
    var ref = saved.manifest.binaries[oldId], file = DriveApp.getFileById(ref.fileId);
    if (file.isTrashed()) throw Error("Thiếu bản sao tệp");
    mapped[oldId] = file.makeCopy(ref.name, folder).getId();
  });
  Object.keys(saved.tables).forEach(function(k) {
    saved.tables[k].forEach(function(row) {
      if (row.fileId && mapped[row.fileId]) row.fileId = mapped[row.fileId];
    });
  });
  var rollback = {};
  Object.keys(saved.tables).forEach(function(k) {
    rollback[k] = storageRows_(ss, k);
  });
  var oldSecurity = {};
  Object.keys(saved.security).forEach(function(k) {
    oldSecurity[k] = secRows_(ss, k);
  });
  var job = { id: req.requestId, status: "PENDING", backup: a.id, preBackup: pre.id, at: (/* @__PURE__ */ new Date()).toISOString() };
  secWrite_(ss, "operations", job);
  props.setProperty("RESTORE_IN_PROGRESS_V16", req.requestId);
  function rewrite(k, rows) {
    var sh = ss.getSheetByName(k) || ss.insertSheet(k);
    sh.clearContents();
    sh.appendRow(["JSON"]);
    rows.forEach(function(r) {
      sh.appendRow([JSON.stringify(r)]);
    });
  }
  try {
    Object.keys(saved.tables).forEach(function(k) {
      rewrite(k, saved.tables[k]);
    });
    Object.keys(saved.security).filter(function(k) {
      return !["audit", "users"].includes(k);
    }).forEach(function(k) {
      var desired = saved.security[k];
      if(k==='auState'){desired=desired.map(function(x){return Object.assign({},x,{paused:true,version:(x.version||0)+1});});desired.forEach(function(x){secWrite_(ss,k,x);});return;}
      if(k==="auRules")desired=desired.map(function(x){return Object.assign({},x,{active:false,version:x.version+1});});
      secRows_(ss, k).filter(function(old) {
        return !desired.some(function(row) {
          return row.id === old.id;
        });
      }).forEach(function(old) {
        secWrite_(ss, k, Object.assign({}, old, { active: false, deleted: true, status: "REVOKED" }));
      });
      desired.forEach(function(row) {
        secWrite_(ss, k, row);
      });
    });
    var savedAudit = saved.security.audit || [], currentAudit = new Set(secRows_(ss, "audit").map(function(x) {
      return x.id;
    }));
    savedAudit.filter(function(x) {
      return !currentAudit.has(x.id);
    }).forEach(function(x) {
      secWrite_(ss, "audit", x);
    });
    var users = saved.security.users || [], nowUsers = secRows_(ss, "users");
    if (!users.some(function(u) {
      return u.active !== false && u.roleIds.includes("super");
    })) throw Error("Backup không có quản trị tối cao hoạt động");
    nowUsers.forEach(function(u) {
      var restored = users.find(function(x) {
        return x.id === u.id;
      });
      var value = restored || Object.assign({}, u, { active: false });
      value.epoch = Math.max(u.epoch || 0, value.epoch || 0) + 1;
      value.version = Math.max(u.version || 0, value.version || 0) + 1;
      secWrite_(ss, "users", value);
    });
    users.filter(function(u) {
      return !nowUsers.some(function(x) {
        return x.id === u.id;
      });
    }).forEach(function(u) {
      u.epoch = (u.epoch || 0) + 1;
      secWrite_(ss, "users", u);
    });
    var next = saved.data;
    next.revision = d.revision + 1;
    next.audit = d.audit.concat([{ id: req.requestId, at: (/* @__PURE__ */ new Date()).toISOString(), actor: req.actor, action: "FULL_RESTORE", target: a.id, summary: "Khôi phục dữ liệu, cấu hình, tệp; thu hồi phiên" }]);
    snapshot_(ss, next, req.requestId);
    job.status = "APPLIED";
    secWrite_(ss, "operations", job);
    storageAppend_(ss, "RestoreV11", { id: req.requestId, backup: a.id, preBackup: pre.id, full: true, at: (/* @__PURE__ */ new Date()).toISOString() });
    props.deleteProperty("RESTORE_IN_PROGRESS_V16");
    return { ok: true, data: next, relogin: true };
  } catch (error) {
    try {
      Object.keys(rollback).forEach(function(k) {
        rewrite(k, rollback[k]);
      });
      Object.keys(oldSecurity).forEach(function(k) {
        oldSecurity[k].forEach(function(row) {
          secWrite_(ss, k, row);
        });
      });
      snapshot_(ss, d, "rollback-" + req.requestId);
      job.status = "ROLLED_BACK";
      job.error = String(error.message);
      secWrite_(ss, "operations", job);
      props.deleteProperty("RESTORE_IN_PROGRESS_V16");
    } catch (rollbackError) {
      job.status = "RECOVERY_REQUIRED";
      job.error = String(rollbackError.message);
      secWrite_(ss, "operations", job);
    }
    throw error;
  }
}
function recoverFullRestoreV160() {
  return withLock_(function() {
    var props = PropertiesService.getScriptProperties(), id = props.getProperty("RESTORE_IN_PROGRESS_V16");
    if (!id) return { status: "NO_PENDING_RESTORE" };
    var ss = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID")), job = secGet_(ss, "operations", id);
    if (!job) throw Error("Thiếu nhật ký khôi phục");
    var current = latest_(ss).data;
    return fullRestore_(ss, current, { command: "storage.restore", requestId: "recovery-" + Utilities.getUuid(), actor: "script-owner", data: { id: job.preBackup, revision: current.revision, confirm: "RESTORE" } });
  });
}
function storageMaintenanceV16_(ss, d, req) {
  var days = Math.max(90, Math.min(3650, Number(req.data.days) || 90)), cutoff = Date.now() - days * 864e5, sh = ss.getSheetByName("scan_history"), rows = sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues() : [], remove = [];
  rows.forEach(function(r, i2) {
    var item = JSON.parse(r[0]);
    if (Number.isFinite(Date.parse(item.at)) && Date.parse(item.at) < cutoff) remove.push(i2 + 2);
  });
  var token = signature_(JSON.stringify({ rows: remove, days, user: req.actor }), PropertiesService.getScriptProperties().getProperty("GAS_SECRET"));
  if (req.command === "storage.maintenance.preview") return { ok: true, count: remove.length, days, token };
  if (req.data.confirm !== "CLEANUP" || !equal_(req.data.token, token)) throw Error("CONFLICT: Cần xem trước lại trước khi dọn lịch sử");
  if (!remove.length) return { ok: true, removed: 0 };
  var backup = fullBackup_(ss, d, "Pre-Maintenance", "maintenance-" + req.requestId);
  for (var i = remove.length - 1; i >= 0; i--) sh.deleteRows(remove[i], 1);
  return { ok: true, removed: remove.length, backupId: backup.id };
}
