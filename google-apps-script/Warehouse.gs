function setupWarehouseV13_(ss, current) {
  var d = current.data;
  if (d.warehouseSchema === 13) return { data: d, row: current.row };
  var sessions = bcLatest_(ss, "stocktake_sessions");
  if (sessions.some(function(s) {
    return s.status === "IN_PROGRESS" && !d.audit.some(function(x) {
      return x.action === "STOCKTAKE_COMPLETE" && x.target === s.id;
    });
  })) throw Error("Hoàn tất hoặc hủy kiểm kê V1.2 trước migration");
  var payload = JSON.stringify({ version: "1.2.0", data: d, media: storageMedia_(ss), settings: storageSettings_(ss), extensions: bcBackupExtra_(ss), backupHistory: storageRows_(ss, "BackupV11"), restoreHistory: storageRows_(ss, "RestoreV11") });
  var f = storagePath_("Backups/Pre-Migration").createFile("Storvex-pre-v130-" + Date.now() + ".json", JSON.stringify({ payload, checksum: storageHash_(payload) }), MimeType.PLAIN_TEXT);
  ["Media/Warehouses", "Media/Transfer Documents", "Media/Location Labels", "Exports/Warehouse Reports", "Exports/Transfer Reports"].forEach(storagePath_);
  var next = StorvexWarehouse.migrate(d);
  StorvexWarehouse.validate(next);
  next.products.forEach(function(p) {
    if (StorvexCore.stock(d, p.id) !== StorvexCore.stock(next, p.id) || JSON.stringify(StorvexCore.valuation(d, p.id)) !== JSON.stringify(StorvexCore.valuation(next, p.id))) throw Error("Migration stock/value mismatch");
  });
  next.revision++;
  next.warehouseMigration = { backupId: f.getId(), at: (/* @__PURE__ */ new Date()).toISOString() };
  var row = snapshot_(ss, next, "migration-v120-v130");
  return { data: next, row };
}
function setupWarehouseV13() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID")), current = latest_(ss);
    if (current.data.warehouseSchema === 13) return "ALREADY_APPLIED";
    setupWarehouseV13_(ss, current);
    return "APPLIED";
  });
}
