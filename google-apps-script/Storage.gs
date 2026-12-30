function storageRows_(ss, name) {
  var sh = ss.getSheetByName(name);
  return !sh || sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(function(r) {
    return JSON.parse(r[0]);
  });
}
function storageAppend_(ss, name, row) {
  ss.getSheetByName(name).appendRow([JSON.stringify(row)]);
  SpreadsheetApp.flush();
}
function storageFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function storageRoot_() {
  var id = PropertiesService.getScriptProperties().getProperty("DRIVE_FOLDER_ID");
  if (!id) throw Error("Missing DRIVE_FOLDER_ID");
  return DriveApp.getFolderById(id);
}
function storagePath_(path) {
  return path.split("/").reduce(storageFolder_, storageRoot_());
}
function storageHash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8).map(function(b) {
    return ("0" + ((b + 256) % 256).toString(16)).slice(-2);
  }).join("");
}
function storageMedia_(ss) {
  var m = /* @__PURE__ */ Object.create(null);
  storageRows_(ss, "MediaV11").forEach(function(r) {
    m[r.id] = r;
  });
  return Object.keys(m).map(function(k) {
    return m[k];
  });
}
function storageSettings_(ss) {
  var rows = storageRows_(ss, "StorageSettingsV11");
  return rows[rows.length - 1] || { auto: true, frequency: "daily", hour: 2, retention: 30, media: false };
}
function storageBackupLegacy_(ss, d, type, requestId) {
  var old = storageRows_(ss, "BackupV11").find(function(r2) {
    return r2.id === requestId;
  });
  if (old) return old;
  var media = storageMedia_(ss), payload = JSON.stringify({ version: "1.3.0", data: d, media, settings: storageSettings_(ss), extensions: bcBackupExtra_(ss) }), f = storagePath_("Backups/" + type).createFile("Storvex-" + type + "-" + Date.now() + ".json", JSON.stringify({ payload, checksum: storageHash_(payload) }), MimeType.PLAIN_TEXT), r = { id: requestId, fileId: f.getId(), name: f.getName(), at: (/* @__PURE__ */ new Date()).toISOString(), type, size: f.getSize(), revision: d.revision };
  storageAppend_(ss, "BackupV11", r);
  return r;
}
function storageBackup_(ss, d, type, requestId) {
  if (typeof SEC_TABLES_ !== "undefined" && ss.getSheetByName("UsersV16")) return fullBackup_(ss, d, type, requestId);
  return storageBackupLegacy_(ss, d, type, requestId);
}
function setupStorageV11() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID"));
    var names = ["MediaV11", "BackupV11", "StorageSettingsV11", "RestoreV11", "MigrationV11"];
    if (storageRows_(ss, "MigrationV11").some(function(r) {
      return r.version === "1.1.0";
    })) return "Already applied";
    var d = latest_(ss).data;
    storageRoot_().createFile("Storvex-pre-v110-" + Date.now() + ".json", JSON.stringify({ version: "1.0.0", data: d }), MimeType.PLAIN_TEXT);
    names.forEach(function(n) {
      var sh = ss.getSheetByName(n) || ss.insertSheet(n);
      if (!sh.getLastRow()) sh.appendRow(["JSON"]);
    });
    ["Media/Products", "Media/Documents/Goods Receipt", "Media/Documents/Goods Issue", "Backups/Automatic", "Backups/Manual", "Backups/Pre-Restore"].forEach(storagePath_);
    storageAppend_(ss, "MigrationV11", { version: "1.1.0", at: (/* @__PURE__ */ new Date()).toISOString() });
    return "Applied; run installStorageTriggerV11";
  });
}
function installStorageTriggerV11() {
  ScriptApp.getProjectTriggers().filter(function(t) {
    return t.getHandlerFunction() === "scheduledStorageV11";
  }).forEach(function(t) {
    ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("scheduledStorageV11").timeBased().everyHours(1).create();
}
function scheduledStorageV11() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID")), s = storageSettings_(ss), now = /* @__PURE__ */ new Date(), day = Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "yyyy-MM-dd"), hour = Number(Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "H"));
    if (!s.auto || hour < s.hour) return;
    if (s.frequency === "weekly" && Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "u") !== "1") return;
    if (s.frequency === "monthly" && day.slice(-2) !== "01") return;
    storageBackup_(ss, latest_(ss).data, "Automatic", "auto-" + day);
    storageRows_(ss, "BackupV11").filter(function(r) {
      return r.type === "Automatic" && s.retention && Date.parse(r.at) < Date.now() - s.retention * 864e5;
    }).forEach(function(r) {
      try {
        if (r.folderId) DriveApp.getFolderById(r.folderId).setTrashed(true);
        else DriveApp.getFileById(r.fileId).setTrashed(true);
      } catch (e) {
        console.error(e);
      }
    });
  });
}
function storageCommand_(ss, d, req) {
  if (!ss.getSheetByName("MigrationV11")) throw Error("Run setupStorageV11 first");
  var a = req.data || {}, cmd = req.command, rows = storageMedia_(ss), r = rows.find(function(x) {
    return x.id === a.id;
  }), backups = storageRows_(ss, "BackupV11");
  if (cmd === "storage.maintenance.preview" || cmd === "storage.maintenance.apply") return storageMaintenanceV16_(ss, d, req);
  if (cmd === "storage.list") return { ok: true, media: rows, backups: backups.map(function(b2) {
    return Object.assign({}, b2, { expired: b2.type === "Automatic" && storageSettings_(ss).retention > 0 && Date.parse(b2.at) < Date.now() - storageSettings_(ss).retention * 864e5 });
  }), settings: storageSettings_(ss) };
  if (cmd === "storage.settings") {
    if (!["daily", "weekly", "monthly"].includes(a.frequency) || !Number.isInteger(a.hour) || a.hour < 0 || a.hour > 23 || ![0, 7, 15, 30, 90].includes(a.retention)) throw Error("Invalid settings");
    storageAppend_(ss, "StorageSettingsV11", { auto: !!a.auto, frequency: a.frequency, hour: a.hour, retention: a.retention, media: false });
    return { ok: true };
  }
  if (cmd === "storage.upload") {
    var prior = rows.find(function(x) {
      return x.id === req.requestId;
    });
    if (prior) return { ok: true, media: prior };
    var owner = (a.kind === "product" ? d.products : a.kind === "document" ? d.documents : a.kind === "transfer" ? d.transfers || [] : a.kind === "warehouse" ? d.warehouses || [] : []).find(function(x) {
      return x.id === a.ownerId;
    });
    if (!owner) throw Error("Invalid owner");
    var allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowed.includes(a.mime) || a.kind === "product" && a.mime === "application/pdf") throw Error("Invalid file type");
    var bytes = Utilities.base64Decode(a.base64 || "");
    if (!bytes.length || bytes.length > 2e6) throw Error("Max 2 MB");
    var b = bytes.map(function(x) {
      return (x + 256) % 256;
    });
    if (!(a.mime === "image/jpeg" && b[0] === 255 && b[1] === 216 || a.mime === "image/png" && b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71 || a.mime === "image/webp" && String.fromCharCode.apply(null, b.slice(0, 4)) === "RIFF" && String.fromCharCode.apply(null, b.slice(8, 12)) === "WEBP" || a.mime === "application/pdf" && String.fromCharCode.apply(null, b.slice(0, 5)) === "%PDF-")) throw Error("Invalid file signature");
    var name = String(a.name || "file").replace(/[\x00-\x1f]/g, "").slice(0, 150), folder = storagePath_(a.kind === "product" ? "Media/Products" : a.kind === "transfer" ? "Media/Transfer Documents" : a.kind === "warehouse" ? "Media/Warehouses" : "Media/Documents/" + (owner.kind === "IN" ? "Goods Receipt" : "Goods Issue")), f = folder.createFile(Utilities.newBlob(bytes, a.mime, name));
    r = { id: req.requestId, actor: req.actor || "admin", createdBy: req.actor || "admin", fileId: f.getId(), ownerId: a.ownerId, kind: a.kind, name, mime: a.mime, size: bytes.length, at: (/* @__PURE__ */ new Date()).toISOString(), deleted: false };
    try {
      storageAppend_(ss, "MediaV11", r);
    } catch (e) {
      f.setTrashed(true);
      throw e;
    }
    return { ok: true, media: r };
  }
  if (cmd === "storage.file") {
    if (!r || r.deleted) throw Error("File not found");
    return { ok: true, base64: Utilities.base64Encode(DriveApp.getFileById(r.fileId).getBlob().getBytes()), mime: r.mime, name: r.name };
  }
  if (cmd === "storage.edit") {
    if (!r) throw Error("File not found");
    r.name = String(a.name || r.name).slice(0, 150);
    if (typeof a.deleted === "boolean") r.deleted = a.deleted;
    if (a.primary === true) r.primary = true;
    storageAppend_(ss, "MediaV11", r);
    return { ok: true };
  }
  if (cmd === "storage.backup") return { ok: true, backup: storageBackup_(ss, d, "Manual", req.requestId) };
  if (cmd === "storage.integrity") {
    var missing = [];
    rows.filter(function(x) {
      return !x.deleted;
    }).forEach(function(x) {
      try {
        if (DriveApp.getFileById(x.fileId).isTrashed() || !(x.kind === "product" ? d.products : x.kind === "transfer" ? d.transfers || [] : x.kind === "warehouse" ? d.warehouses || [] : d.documents).some(function(o) {
          return o.id === x.ownerId;
        })) missing.push(x.id);
      } catch (e) {
        missing.push(x.id);
      }
    });
    StorvexCore.validateState(d);
    return { ok: true, missing, bytes: rows.filter(function(x) {
      return !x.deleted;
    }).reduce(function(s, x) {
      return s + x.size;
    }, 0) };
  }
  if (cmd === "storage.preview" || cmd === "storage.restore") {
    var selected = backups.find(function(x) {
      return x.id === a.id;
    });
    if (selected && selected.format === 16) return fullRestore_(ss, d, req);
    if (cmd === "storage.restore" && d.audit.some(function(x) {
      return x.id === req.requestId;
    })) return { ok: true, data: d, duplicate: true };
    var backup = backups.find(function(x) {
      return x.id === a.id;
    });
    if (!backup) throw Error("Backup not found");
    var wrap = JSON.parse(DriveApp.getFileById(backup.fileId).getBlob().getDataAsString());
    if (storageHash_(wrap.payload) !== wrap.checksum) throw Error("Checksum mismatch");
    var saved = JSON.parse(wrap.payload), next = saved.data;
    StorvexCore.validateState(next);
    if (d.commercialSchema && next.commercialSchema !== d.commercialSchema || d.analyticsSchema && next.analyticsSchema !== d.analyticsSchema) throw Error("Không khôi phục snapshot khác schema thương mại/báo cáo.");
    var diff = next.products.map(function(p) {
      return { sku: p.sku, before: StorvexCore.stock(d, p.id), after: StorvexCore.stock(next, p.id) };
    });
    if (cmd === "storage.preview") return { ok: true, revision: d.revision, products: next.products.length, documents: next.documents.length, stock: diff };
    if (d.warehouseSchema === 13 && next.warehouseSchema !== 13) throw Error("Không khôi phục snapshot trước migration đa kho trực tiếp");
    if (d.warehouseSchema === 13 && (d.transfers || []).some(function(t) {
      return !["COMPLETED", "CANCELLED"].includes(t.status);
    })) throw Error("Hoàn tất chuyển kho trước khôi phục");
    if (a.revision !== d.revision || a.confirm !== "RESTORE") throw Error("Preview again");
    if (bcLatest_(ss, "stocktake_sessions").some(function(s) {
      return s.status === "IN_PROGRESS" && !d.audit.some(function(x) {
        return x.action === "STOCKTAKE_COMPLETE" && x.target === s.id;
      });
    })) throw Error("Hoàn tất đợt kiểm kê trước khôi phục");
    if (d.audit.some(function(x) {
      return x.action === "STOCKTAKE_COMPLETE" && !next.audit.some(function(y) {
        return y.id === x.id;
      });
    })) throw Error("Không thể restore qua mốc kiểm kê đã xác nhận");
    storageBackup_(ss, d, "Pre-Restore", "pre-" + req.requestId);
    next.revision = d.revision + 1;
    next.audit = d.audit.concat([{ id: req.requestId, action: "storage.restore", actor: req.actor || "admin", at: (/* @__PURE__ */ new Date()).toISOString(), target: a.id, summary: "Restore inventory snapshot" }]);
    snapshot_(ss, next, req.requestId);
    storageAppend_(ss, "RestoreV11", { id: req.requestId, backup: a.id, at: (/* @__PURE__ */ new Date()).toISOString() });
    return { ok: true, data: next };
  }
  throw Error("Unknown storage command");
}
