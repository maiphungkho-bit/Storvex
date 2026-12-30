function setupCommercialV14_(ss, current) {
  if (current.data.commercialSchema === 14) return current;
  if (current.data.warehouseSchema !== 13) throw Error("Cần migration V1.3 trước");
  var d = current.data, payload = JSON.stringify({ version: "1.3.0", data: d, media: storageMedia_(ss), settings: storageSettings_(ss), extensions: bcBackupExtra_(ss), backupHistory: storageRows_(ss, "BackupV11"), restoreHistory: storageRows_(ss, "RestoreV11") });
  var f = storagePath_("Backups/Pre-Migration").createFile("Storvex-pre-v140-" + Date.now() + ".json", JSON.stringify({ payload, checksum: storageHash_(payload) }), MimeType.PLAIN_TEXT);
  ["Media/Purchase Documents", "Media/Sales Documents", "Media/Payment Documents", "Exports/Business Reports", "Exports/Debt Statements"].forEach(storagePath_);
  var next = StorvexCommercial.migrate(d);
  next.revision++;
  next.commercialMigration = { backupId: f.getId(), at: (/* @__PURE__ */ new Date()).toISOString() };
  return { data: next, row: snapshot_(ss, next, "migration-v130-v140") };
}
function setupCommercialV14() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID"));
    return setupCommercialV14_(ss, latest_(ss)).data.commercialSchema;
  });
}
