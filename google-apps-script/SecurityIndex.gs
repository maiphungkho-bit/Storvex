function secRequest_(ss, id) {
  if (!id) return null;
  var sh = secTable_(ss, "requests"), n = sh.getLastRow();
  if (n < 2) return null;
  var cell = sh.getRange(2, 1, n - 1, 1).createTextFinder(id).matchEntireCell(true).useRegularExpression(false).findNext();
  if (!cell) return null;
  var row = cell.getRow(), value = JSON.parse(String(sh.getRange(row, 2).getValues()[0][0]).slice(1));
  Object.defineProperty(value, "_row", { value: row, enumerable: false });
  return value;
}
function secRequestWrite_(ss, value) {
  var sh = secTable_(ss, "requests"), old = secRequest_(ss, value.id), raw = ":" + JSON.stringify(value);
  if (old) sh.getRange(old._row, 2).setValue(raw);
  else sh.appendRow([value.id, raw]);
  SpreadsheetApp.flush();
  return value;
}
function secAuditIndexed_(ss, req, user, before, after, status) {
  var state = status || "APPLIED", requestId = req.requestId || Utilities.getUuid(), fingerprint = req.inputFingerprint || storageHash_(req.command + JSON.stringify(req.data || {}) + (user ? user.id : "")), prior = secRequest_(ss, requestId);
  if (prior && (prior.fingerprint !== fingerprint || prior.actor !== (user ? user.id : "anonymous") || prior.command !== req.command)) throw Error("Mã yêu cầu đã dùng với dữ liệu khác.");
  var event = { id: requestId + ":" + state + ":" + Utilities.getUuid(), requestId, at: (/* @__PURE__ */ new Date()).toISOString(), actor: user ? user.id : "anonymous", command: req.command, target: (req.data || {}).id || "", status: state, before: secSafe_(before || null), after: secSafe_(after || null), ip: req.clientIp || "", device: String(req.device || "").slice(0, 200) };
  secWrite_(ss, "audit", event);
  if(typeof autoSecurityEvent_==="function"&&state==="APPLIED")autoSecurityEvent_(ss,event);
  secRequestWrite_(ss, { id: requestId, fingerprint, actor: event.actor, command: req.command, status: state, at: event.at });
  return event;
}
function secAuditPage_(ss, a) {
  var sh = secTable_(ss, "audit"), end = a.cursor === void 0 ? sh.getLastRow() : Number(a.cursor), limit = Math.max(1, Math.min(100, Number(a.limit) || 50));
  if (!Number.isInteger(end) || end < 1 || end > sh.getLastRow()) throw Error("Cursor không hợp lệ.");
  if (end < 2) return { ok: true, rows: [], nextCursor: null };
  var start = Math.max(2, end - limit + 1), first = sh.getRange(start, 1, 1, 6).getValues()[0];
  start = Math.max(2, start - Number(first[2] || 0));
  var raw = sh.getRange(start, 1, end - start + 1, 6).getValues(), groups = /* @__PURE__ */ Object.create(null), out = [];
  raw.forEach(function(r, index) {
    var rev = r[1];
    if (!groups[rev]) groups[rev] = { parts: [], n: 0, total: Number(r[3]), start: start + index };
    var group = groups[rev];
    group.parts[Number(r[2])] = String(r[4]).slice(1);
    group.n++;
    if (group.n === group.total) {
      var x = JSON.parse(group.parts.join(""));
      Object.defineProperty(x, "_startRow", { value: group.start, enumerable: false });
      out.push(x);
      delete groups[rev];
    }
  });
  out.reverse();
  var page = out.slice(0, limit), next = page.length ? page[page.length - 1]._startRow - 1 : start - 1;
  return { ok: true, rows: page, nextCursor: next >= 2 ? next : null };
}
