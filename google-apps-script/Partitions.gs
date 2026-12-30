function partitionSheet_(ss) {
  var sh = ss.getSheetByName("SnapshotPartsV16") || ss.insertSheet("SnapshotPartsV16");
  if (!sh.getLastRow()) {
    sh.appendRow(["Commit", "Field", "Chunk", "Chunks", "JSON", "SHA256"]);
    sh.setFrozenRows(1);
  }
  return sh;
}
function partitionChunks_(raw) {
  var chunks = [];
  for (var i = 0; i < raw.length; ) {
    var end = Math.min(i + 25e3, raw.length);
    if (end < raw.length && /[\uD800-\uDBFF]/.test(raw[end - 1])) end--;
    chunks.push(":" + raw.slice(i, end));
    i = end;
  }
  return chunks.length ? chunks : [":"];
}
function snapshot_(ss, d, requestId) {
  StorvexCore.validateState(d);
  var sh = ss.getSheetByName("StateV1");
  if (!sh) throw Error("StateV1 chưa được cấu hình");
  var parts = partitionSheet_(ss), commit = Utilities.getUuid(), manifest = { format: 16, commit, fields: {} }, rows = [];
  Object.keys(d).forEach(function(key) {
    if (d[key] === void 0) return;
    var raw = JSON.stringify(d[key]), chunks = partitionChunks_(raw), start = parts.getLastRow() + 1 + rows.length, hash = storageHash_(raw);
    manifest.fields[key] = { start, count: chunks.length, hash, length: Array.isArray(d[key]) ? d[key].length : null };
    chunks.forEach(function(chunk, i) {
      rows.push([commit, key, i, chunks.length, chunk, i === 0 ? hash : ""]);
    });
  });
  if (rows.length) {
    var range = parts.getRange(parts.getLastRow() + 1, 1, rows.length, 6);
    if (typeof range.setValues === "function") range.setValues(rows);
    else rows.forEach(function(r) {
      parts.appendRow(r);
    });
  }
  SpreadsheetApp.flush();
  sh.appendRow(["PENDING", requestId, (/* @__PURE__ */ new Date()).toISOString(), "PARTS16:" + JSON.stringify(manifest)]);
  SpreadsheetApp.flush();
  var row = sh.getLastRow();
  sh.getRange(row, 1).setValue("COMMITTED");
  SpreadsheetApp.flush();
  return row;
}
function readSnapshotFields_(ss, row, keys) {
  var sh = ss.getSheetByName("StateV1"), cell = sh.getRange(row, 1, 1, 4).getValues()[0];
  if (cell[0] !== "COMMITTED") throw Error("Snapshot chưa commit");
  var raw = cell[3];
  if (typeof raw !== "string" || raw.indexOf("PARTS16:") !== 0) {
    var legacy = readSnapshotLegacy_(ss, row);
    if (!keys) return legacy;
    var subset = {};
    keys.forEach(function(k) {
      if (legacy[k] !== void 0) subset[k] = legacy[k];
    });
    return subset;
  }
  var manifest = JSON.parse(raw.slice(8)), parts = ss.getSheetByName("SnapshotPartsV16"), out = {};
  if (manifest.format !== 16 || !parts) throw Error("Thiếu partition manifest");
  (keys || Object.keys(manifest.fields)).forEach(function(key) {
    var f = manifest.fields[key];
    if (!f) return;
    if (!Number.isInteger(f.start) || !Number.isInteger(f.count) || f.start < 2 || f.count < 1 || f.start + f.count - 1 > parts.getLastRow()) throw Error("Partition reference không hợp lệ");
    var rows = parts.getRange(f.start, 1, f.count, 6).getValues(), chunks = [];
    rows.forEach(function(r, i) {
      if (r[0] !== manifest.commit || r[1] !== key || Number(r[2]) !== i || Number(r[3]) !== f.count || String(r[4])[0] !== ":") throw Error("Thiếu hoặc sai partition");
      chunks.push(String(r[4]).slice(1));
    });
    var text = chunks.join("");
    if (storageHash_(text) !== f.hash) throw Error("Partition checksum không khớp");
    out[key] = JSON.parse(text);
  });
  return out;
}
function readSnapshotRow_(ss, row) {
  var d = readSnapshotFields_(ss, row);
  StorvexCore.validateState(d);
  return d;
}
function setupPartitionsV16() {
  return withLock_(function() {
    var p = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.openById(p.getProperty("SPREADSHEET_ID"));
    if (p.getProperty("PARTITION_SCHEMA_V16") === "16") return { status: "ALREADY_APPLIED" };
    var backup = p.getProperty("PARTITION_BACKUP_V16");
    if (!backup) {
      var f = ss.copy("Storvex-pre-partitions-v160-" + Date.now());
      backup = f.getId();
      p.setProperty("PARTITION_BACKUP_V16", backup);
    }
    DriveApp.getFileById(backup).moveTo(DriveApp.getFolderById(p.getProperty("DRIVE_FOLDER_ID")));
    var current = latest_(ss);
    partitionSheet_(ss);
    var row = snapshot_(ss, current.data, "migration-partitions-v160");
    if (JSON.stringify(readSnapshotRow_(ss, row)) !== JSON.stringify(current.data)) throw Error("Đối chiếu migration partition không khớp");
    p.setProperty("PARTITION_SCHEMA_V16", "16");
    return { status: "APPLIED", backupId: backup };
  });
}
