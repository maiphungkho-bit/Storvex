function setupStorvex() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw Error("Run in bound Sheet");
  var props = PropertiesService.getScriptProperties();
  props.setProperty("SPREADSHEET_ID", ss.getId());
  var sh = ss.getSheetByName("StateV1") || ss.insertSheet("StateV1");
  if (!sh.getLastRow()) {
    sh.appendRow(["Revision", "Commit ID", "Committed At", "JSON"]);
    sh.setFrozenRows(1);
  }
  var j = ss.getSheetByName("JournalV1") || ss.insertSheet("JournalV1");
  if (!j.getLastRow()) {
    j.appendRow(["Request ID", "Command", "Result", "Committed At"]);
    j.setFrozenRows(1);
  }
  return "Schema ready; run previewMigration then applyMigration if upgrading.";
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function equal_(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  var n = 0;
  for (var i = 0; i < a.length; i++) n |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return n === 0;
}
function signature_(s, k) {
  return Utilities.computeHmacSha256Signature(s, k, Utilities.Charset.UTF_8).map(function(b) {
    return ("0" + ((b + 256) % 256).toString(16)).slice(-2);
  }).join("");
}
function legacy_(ss) {
  function read(name) {
    var sh = ss.getSheetByName(name);
    if (!sh || sh.getLastRow() < 2) return [];
    var c = sh.getLastColumn();
    return sh.getRange(2, c, sh.getLastRow() - 1, 1).getValues().map(function(r) {
      return JSON.parse(r[0]);
    });
  }
  return { products: read("Products"), movements: read("Movements") };
}
function readSnapshotLegacy_(ss, row) {
  var sh = ss.getSheetByName("StateV1"), cell = sh.getRange(row, 1, 1, 4).getValues()[0];
  if (cell[0] !== "COMMITTED") throw Error("Snapshot chưa commit");
  var raw = cell[3];
  if (typeof raw === "string" && raw.indexOf("CHUNKS:") === 0) {
    var n = Number(raw.slice(7));
    if (!Number.isInteger(n) || n < 1 || n > 101) throw Error("Snapshot chunks invalid");
    raw = sh.getRange(row, 5, 1, n).getValues()[0].map(function(x) {
      if (typeof x !== "string" || x[0] !== ":") throw Error("Snapshot chunk missing");
      return x.slice(1);
    }).join("");
  }
  var d = JSON.parse(raw);
  StorvexCore.validateState(d);
  return d;
}
function latest_(ss) {
  var sh = ss.getSheetByName("StateV1");
  if (!sh) throw Error("Run setupStorvex first");
  for (var row = sh.getLastRow(); row >= 2; row--) {
    if (sh.getRange(row, 1, 1, 4).getValues()[0][0] === "COMMITTED") return { data: readSnapshotRow_(ss, row), row };
  }
  return { data: StorvexCore.blank(), row: 0 };
}
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25e3)) throw Error("Kho đang bận, hãy thử lại cùng mã giao dịch.");
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}
function snapshotLegacy_(ss, d, requestId) {
  var raw = JSON.stringify(d);
  if (raw.length > 3e6) throw Error("Snapshot vượt 3 triệu ký tự");
  var sh = ss.getSheetByName("StateV1"), cells = ["PENDING", requestId, (/* @__PURE__ */ new Date()).toISOString(), raw];
  if (raw.length > 35e3) {
    var chunks = [];
    for (var i = 0; i < raw.length; ) {
      var end = Math.min(i + 3e4, raw.length);
      if (end < raw.length && /[\uD800-\uDBFF]/.test(raw[end - 1])) end--;
      chunks.push(":" + raw.slice(i, end));
      i = end;
    }
    cells[3] = "CHUNKS:" + chunks.length;
    cells = cells.concat(chunks);
    if (sh.getMaxColumns() < cells.length) sh.insertColumnsAfter(sh.getMaxColumns(), cells.length - sh.getMaxColumns());
  }
  sh.appendRow(cells);
  SpreadsheetApp.flush();
  var row = sh.getLastRow();
  sh.getRange(row, 1).setValue("COMMITTED");
  SpreadsheetApp.flush();
  return row;
}
function journal_(ss, req, answer) {
  var sh = ss.getSheetByName("JournalV1");
  sh.appendRow([req.requestId, req.command, JSON.stringify(answer), (/* @__PURE__ */ new Date()).toISOString()]);
}
function doGet() {
  return json_({ ok: false, error: "Signed POST required" });
}
function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties(), secret = props.getProperty("GAS_SECRET"), body = e && e.postData && e.postData.contents;
    if (!secret || secret.length < 32 || !body || body.length > 3e6) return json_({ ok: false, error: "Unauthorized" });
    var envelope = JSON.parse(body);
    if (typeof envelope.payload !== "string" || !equal_(envelope.sig, signature_(envelope.payload, secret))) return json_({ ok: false, error: "Unauthorized" });
    var req = JSON.parse(envelope.payload);
    if (typeof req.command !== "string" || !Number.isFinite(req.ts) || Math.abs(Date.now() - req.ts) > 3e5) throw Error("Request expired");
    if (!/^[a-zA-Z0-9-]{16,80}$/.test(req.requestId || "") && req.command !== "list") throw Error("Request ID invalid");
    return withLock_(function() {
      var ss = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID"));
      if (props.getProperty("SECURITY_SCHEMA_V16") !== "16") throw Error("Chạy setupSecurityV16 trước khi đăng nhập.");
      if (req.command.indexOf("auth.") === 0) return json_(secAuth_(ss, req));
      var pendingRestore = props.getProperty("RESTORE_IN_PROGRESS_V16");
      if (pendingRestore) throw Error("Hệ thống đang khóa để khôi phục: " + pendingRestore);
      if(req.command.indexOf("internal.automation.")===0)return json_(autoDispatch_(ss,latest_(ss).data,req));
      var ctx = secSession_(ss, req, false), current = latest_(ss), d = current.data, P = StorvexSecurity;
      if (/^(automation\.|notifications\.)/.test(req.command)) return json_(autoCommand_(ss,d,req,ctx));
      if (/^(security\.|profile\.|preferences\.|delegation\.|approval\.|workflow\.)/.test(req.command)) {
        var securityResult = secCommand_(ss, req, ctx, d);
        if (req.command.indexOf("approval.") === 0) securityResult = publicApprovalResult_(ss, d, ctx, securityResult);
        return json_(securityResult);
      }
      if (req.command === "state.part") return json_(statePart_(ss, d, req, ctx));
      if (/^(query\.|report\.|dashboard\.)/.test(req.command)) return json_(workspaceCommand_(ss, d, req, ctx));
      if (req.command === "operation.request") return json_(publicApprovalResult_(ss, d, ctx, operationRequest_(ss, d, req, ctx)));
      if (req.command === "operation.execute") {
        var plan = secGet_(ss, "operations", (req.data || {}).id);
        if (!plan || plan.userId !== ctx.user.id) throw Error("Kế hoạch không thuộc tài khoản");
        var committedPlan = d.audit.find(function(x) {
          return x.id === plan.id;
        });
        if (committedPlan) {
          var planFingerprint = signature_(ctx.user.id + plan.command + JSON.stringify(plan.data || {}), secret);
          if (committedPlan.fingerprint !== planFingerprint) throw Error("Nội dung kế hoạch không khớp giao dịch đã ghi");
          finalizeOperationV16_(ss, plan.id);
          return json_(stateTransport_(ss, req, ctx, { ok: true, data: P.project(d, ctx.user, ctx.state), duplicate: true }));
        }
        if (plan.status === "APPLIED") throw Error("Kế hoạch đã thực hiện");
        req.command = plan.command;
        req.data = plan.data;
        req.approvalOperationId = plan.id;
        req.requestId = plan.id;
      }
      if(req.command.indexOf("advanced.")===0&&(!d.advanced||props.getProperty("INVENTORY_SCHEMA_V18")!=="18"))throw Error("Chạy setupStorvexV180 trước khi sử dụng kho nâng cao.");
      P.authorize(d, ctx.user, ctx.state, req.command, req.data || {});
      req.actor = ctx.user.id;
      function output(result2, next) {
        return json_(stateTransport_(ss, req, ctx, secProjectAux_(ss, next || d, req, ctx, result2)));
      }
      if (req.command === "list") {
        secAudit_(ss, req, ctx.user, null, { view: "inventory" }, "READ");
        return output({ ok: true, data: d });
      }
      var fingerprint = signature_(ctx.user.id + req.command + JSON.stringify(req.data || {}), secret), previous = d.audit.find(function(a) {
        return a.id === req.requestId;
      });
      if (previous) {
        if (previous.fingerprint && previous.fingerprint !== fingerprint) throw Error("Mã yêu cầu đã dùng với dữ liệu khác.");
        secAudit_(ss, req, ctx.user, null, { revision: d.revision, recovered: true });
        return output({ ok: true, data: d, duplicate: true });
      }
      operationGate_(ss, d, req, ctx);
      secCheckAux_(ss, d, req, ctx);
      var target = (req.data || {}).value || req.data || {}, before = d.documents.find(function(x) {
        return x.id === target.id;
      }) || (d.transfers || []).find(function(x) {
        return x.id === target.id;
      }) || (d.commercialOrders || []).find(function(x) {
        return x.id === target.id;
      }) || null;
      secAudit_(ss, req, ctx.user, before, { command: req.command, target: target.id || "" }, "INTENT");
      if (req.command === "commercial.setup") {
        current = setupCommercialV14_(ss, current);
        secAudit_(ss, req, ctx.user, null, { schema: 14 });
        return output({ ok: true, data: current.data }, current.data);
      }
      if (req.command.indexOf("commercial.") === 0 && d.commercialSchema !== 14) {
        current = setupCommercialV14_(ss, current);
        d = current.data;
      }
      if (req.command === "warehouse.setup") {
        current = setupWarehouseV13_(ss, current);
        secAudit_(ss, req, ctx.user, null, { schema: 13 });
        return output({ ok: true, data: current.data }, current.data);
      }
      if (req.command.indexOf("warehouse.") === 0 && d.warehouseSchema !== 13) {
        current = setupWarehouseV13_(ss, current);
        d = current.data;
      }
      if (req.command.indexOf("barcode.") === 0) {
        req.fingerprint = fingerprint;
        var br = bcCommand_(ss, d, req, current);
        if (req.approvalOperationId) finalizeOperationV16_(ss, req.approvalOperationId);
        secAudit_(ss, req, ctx.user, before, br.row || { command: req.command });
        return output(br, br.data || d);
      }
      if (req.command.indexOf("storage.") === 0) {
        var sr = storageCommand_(ss, d, req);
        secAudit_(ss, req, ctx.user, before, sr.media || { command: req.command });
        return output(sr, sr.data || d);
      }
      if (req.command === "backup") {
        if (ss.getSheetByName("BackupV11")) {
          var full = storageBackup_(ss, d, "Manual", req.requestId);
          secAudit_(ss, req, ctx.user, null, { backup: full.id });
          return output({ ok: true, fileName: full.name });
        }
        var folderId = props.getProperty("DRIVE_FOLDER_ID");
        if (!folderId) throw Error("Missing DRIVE_FOLDER_ID");
        var f = DriveApp.getFolderById(folderId).createFile("Storvex-V160-" + Date.now() + ".json", JSON.stringify({ version: "1.6.0", data: d }), MimeType.PLAIN_TEXT);
        secAudit_(ss, req, ctx.user, null, { fileName: f.getName() });
        return output({ ok: true, fileName: f.getName() });
      }
      if (req.command === "document.save" && !P.can(ctx.user, ctx.state, (req.data.value || {}).kind === "OUT" ? "salePrice" : "cost", "read", null, (req.data.value || {}).warehouseId)) {
        var value = (req.data || {}).value, old = d.documents.find(function(x) {
          return x.id === value.id;
        });
        value.lines.forEach(function(l) {
          var prior = old && old.lines.find(function(x) {
            return x.productId === l.productId;
          }), product = d.products.find(function(x) {
            return x.id === l.productId;
          });
          l.unitPrice = prior ? prior.unitPrice : product ? product.price || 0 : 0;
        });
      }
      if (req.command === "master.save" && req.data.value) {
        var masterOld = (d[req.data.kind] || []).find(function(x) {
          return x.id === req.data.value.id;
        });
        if (masterOld) {
          ["price", "salePrice", "phone", "email", "address", "taxCode"].forEach(function(k) {
            if (req.data.value[k] === void 0 && masterOld[k] !== void 0) req.data.value[k] = masterOld[k];
          });
        }
      }
      var result = StorvexCore.action(d, req.command, req.data || {}, { requestId: req.requestId, fingerprint, expiryPolicy: props.getProperty("AUTOMATION_SCHEMA_V17")==="17"?(autoGet_(ss,"auState","settings")||{}).expiryPolicy:"warn", actor: ctx.user.id, now: (/* @__PURE__ */ new Date()).toISOString() });
      if (result.result && result.result.id) {
        var record = result.result;
        if (!record.createdBy) record.createdBy = before ? before.createdBy || before.actor || "user-root" : ctx.user.id;
        if (!record.departmentId) record.departmentId = before ? before.departmentId || "" : ctx.user.departmentId || "";
        if (!record.groupIds) record.groupIds = before ? before.groupIds || [] : ctx.user.groupIds || [];
      }
      if (req.command === "master.save" || req.command === "import.master") {
        var bm = StorvexBarcode.catalog(result.data.products, bcLatest_(ss, "product_barcodes"));
        var oldm = StorvexBarcode.catalog(d.products, bcLatest_(ss, "product_barcodes"));
        bm.forEach(function(v, k) {
          if (!v && (!oldm.has(k) || oldm.get(k))) throw Error("Mã vạch trùng: " + k);
        });
      }
      snapshot_(ss, result.data, req.requestId);
      if (req.approvalOperationId) finalizeOperationV16_(ss, req.approvalOperationId);
      try {
        journal_(ss, req, { ok: true, revision: result.data.revision });
        secAudit_(ss, req, ctx.user, before, result.result || { revision: result.data.revision });
      } catch (jErr) {
        console.error("Journal/audit completion pending: " + jErr);
      }
      return output({ ok: true, data: result.data, result: result.result, warnings: result.warnings||[] }, result.data);
    });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: String(err.message || err).slice(0, 240) });
  }
}
function previewMigration() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID"));
    if (latest_(ss).row) return { status: "Already migrated", revision: latest_(ss).data.revision };
    var before = legacy_(ss), after = StorvexCore.migrate(before), totals = after.products.map(function(p) {
      return { sku: p.sku, before: before.movements.filter(function(m) {
        return m.productId === p.id;
      }).reduce(function(s, m) {
        return s + (m.type === "IN" ? m.qty : -m.qty);
      }, 0), after: StorvexCore.stock(after, p.id) };
    });
    if (totals.some(function(x) {
      return x.before !== x.after;
    })) throw Error("Stock mismatch");
    return { status: "READY", products: before.products.length, movements: before.movements.length, stock: totals };
  });
}
function applyMigration() {
  return withLock_(function() {
    var props = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.openById(props.getProperty("SPREADSHEET_ID"));
    if (latest_(ss).row) return { status: "ALREADY_APPLIED" };
    var before = legacy_(ss), d = StorvexCore.migrate(before), folder = props.getProperty("DRIVE_FOLDER_ID");
    if (!folder) throw Error("Configure DRIVE_FOLDER_ID for pre-migration backup");
    var filename = "Storvex-V010-pre-migration-" + Date.now() + ".json";
    DriveApp.getFolderById(folder).createFile(filename, JSON.stringify(before), MimeType.PLAIN_TEXT);
    var check = d.products.every(function(p) {
      return StorvexCore.stock(d, p.id) === before.movements.filter(function(m) {
        return m.productId === p.id;
      }).reduce(function(s, m) {
        return s + (m.type === "IN" ? m.qty : -m.qty);
      }, 0);
    });
    if (!check) throw Error("Migration stock mismatch");
    snapshot_(ss, d, "migration-v010-v100");
    return { status: "APPLIED", backup: filename, products: d.products.length, movements: d.ledger.length };
  });
}
