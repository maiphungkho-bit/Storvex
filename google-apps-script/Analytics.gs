function setupAnalyticsV15() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID")), current = latest_(ss);
    if (current.data.analyticsSchema === 15) return { status: "ALREADY_APPLIED" };
    if (current.data.commercialSchema !== 14) throw Error("Run setupCommercialV14 first");
    var payload = JSON.stringify({ version: "1.4.0", data: current.data, media: storageMedia_(ss), settings: storageSettings_(ss), extensions: bcBackupExtra_(ss), backupHistory: storageRows_(ss, "BackupV11"), restoreHistory: storageRows_(ss, "RestoreV11") });
    var f = storagePath_("Backups/Pre-Migration").createFile("Storvex-pre-v150-" + Date.now() + ".json", JSON.stringify({ payload, checksum: storageHash_(payload) }), MimeType.PLAIN_TEXT);
    storagePath_("Exports/Analytics");
    var next = StorvexAnalytics.migrate(current.data);
    StorvexCore.validateState(next);
    next.revision++;
    snapshot_(ss, next, "migration-v140-v150");
    return { status: "APPLIED", backupId: f.getId() };
  });
}
