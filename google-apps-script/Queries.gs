function workspaceCommand_(ss, d, req, ctx) {
  var a = req.data || {}, P = StorvexSecurity, u = ctx.user, s = ctx.state, cmd = req.command;
  function allow(resource, action) {
    if (!P.can(u, s, resource, action)) throw Error("Không có quyền " + resource + "/" + action);
  }
  if (cmd === "query.page") {
    var collections = { products: "products", categories: "categories", units: "units", suppliers: "suppliers", customers: "customers", warehouses: "warehouses", locations: "warehouses", documents: "inventory", ledger: "inventory", transfers: "transfers", commercialOrders: "commercial", audit: "audit" };
    if (!collections[a.collection]) throw Error("Loại danh sách không hợp lệ");
    var p = P.project(d, u, s), list = p[a.collection] || [], cursor = a.cursor || {}, offset = Number(cursor.offset || 0), limit = Math.max(1, Math.min(200, Number(a.limit) || 50));
    if (!Number.isInteger(offset) || offset < 0) throw Error("Cursor không hợp lệ");
    if (cursor.revision !== void 0 && cursor.revision !== d.revision) throw Error("CONFLICT: Danh sách đã thay đổi, tải lại từ đầu.");
    var filter = JSON.stringify({ collection: a.collection, q: a.q || "", warehouseId: a.warehouseId || "", status: a.status || "", kind: a.kind || "" });
    if (cursor.filter !== void 0 && cursor.filter !== filter) throw Error("Cursor không khớp bộ lọc");
    var q = String(a.q || "").toLocaleLowerCase("vi");
    list = list.filter(function(r) {
      return (!q || [r.name, r.code, r.sku, r.note].some(function(x) {
        return String(x || "").toLocaleLowerCase("vi").includes(q);
      })) && (!a.status || r.status === a.status) && (!a.kind || r.kind === a.kind) && (!a.warehouseId || r.warehouseId === a.warehouseId || r.id === a.warehouseId);
    });
    var rows = list.slice(offset, offset + limit);
    return { ok: true, rows, total: list.length, revision: d.revision, nextCursor: offset + limit < list.length ? { offset: offset + limit, revision: d.revision, filter } : null };
  }
  if (cmd === "report.run") {
    allow("reports", "read");
    if (["inventory", "aging", "stockout"].includes(a.type || "inventory")) allow("inventory", "read");
    else allow("commercial", "read");
    var projected = P.project(d, u, s), report = StorvexAnalytics.buildReport(projected, a), limit = Math.max(1, Math.min(200, Number(a.limit) || 100)), offset = Number(a.offset || 0);
    if (!Number.isInteger(offset) || offset < 0) throw Error("Offset không hợp lệ");
    if (a.revision !== void 0 && a.revision !== d.revision) throw Error("CONFLICT: Báo cáo đã thay đổi, tải lại.");
    return { ok: true, columns: report.columns, rows: report.rows.slice(offset, offset + limit), total: report.total, revision: d.revision, nextOffset: offset + limit < report.total ? offset + limit : null };
  }
  if (cmd === "report.views") {
    allow("reports", "read");
    return { ok: true, rows: secRows_(ss, "views").filter(function(v) {
      return v.userId === u.id && !v.deleted;
    }) };
  }
  if (cmd === "report.view.save" || cmd === "dashboard.save") {
    allow("reports", "read");
    if(a.id&&String(a.id).indexOf(u.id+":")!==0)throw Error("Mẫu không thuộc tài khoản");var id = a.id || u.id+":"+req.requestId, old = secGet_(ss, "views", id);
    var fingerprint=storageHash_(cmd+JSON.stringify(a));if(old&&old.requestId===req.requestId){if(old.fingerprint!==fingerprint)throw Error("Mã yêu cầu đã dùng với cấu hình khác");return {ok:true,value:old,duplicate:true};}
    secVersion_(old, a);
    if (typeof a.name !== "string" || !a.name.trim() || a.name.length > 100 || JSON.stringify(a.config || {}).length > 2e4) throw Error("Cấu hình báo cáo không hợp lệ");
    var value = { id, userId: u.id, name: a.name.trim(), kind: cmd === "dashboard.save" ? "dashboard" : "report", config: a.config || {}, version: (old ? old.version : 0) + 1, deleted: !!a.deleted,requestId:req.requestId,fingerprint:fingerprint };
    secAudit_(ss, req, u, old, value, "INTENT");
    secWrite_(ss, "views", value);
    secAudit_(ss, req, u, old, value);
    return { ok: true, value };
  }
  throw Error("Thao tác workspace không hợp lệ");
}
function setupStorvexV160() {
  var p = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.openById(p.getProperty("SPREADSHEET_ID"));
  if (!ss.getSheetByName("StateV1")) throw Error("Cần cấu hình baseline StateV1 trước, không đặt lại dữ liệu hiện có.");
  var releaseBackup = p.getProperty("RELEASE_BACKUP_V160");
  if (!releaseBackup) {
    releaseBackup = ss.copy("Storvex-before-v160-" + Date.now()).getId();
    p.setProperty("RELEASE_BACKUP_V160", releaseBackup);
  }
  DriveApp.getFileById(releaseBackup).moveTo(DriveApp.getFolderById(p.getProperty("DRIVE_FOLDER_ID")));
  setupStorageV11();
  setupBarcodeV12();
  if (latest_(ss).data.warehouseSchema !== 13) setupWarehouseV13();
  if (latest_(ss).data.commercialSchema !== 14) setupCommercialV14();
  if (latest_(ss).data.analyticsSchema !== 15) setupAnalyticsV15();
  var security = setupSecurityV16(), partitions = setupPartitionsV16();
  return withLock_(function() {
    Object.keys(SEC_TABLES_).forEach(function(key) {
      var name = SEC_TABLES_[key], sh = ss.getSheetByName(name) || ss.insertSheet(name);
      if (!sh.getLastRow()) {
        sh.appendRow(["ID", "Revision", "Chunk", "Chunks", "JSON", "At"]);
        sh.setFrozenRows(1);
      }
    });
    p.setProperty("STORVEX_RELEASE", "1.6.0");
    return { status: "APPLIED_OR_VERIFIED", version: "1.6.0", security, partitions };
  });
}
