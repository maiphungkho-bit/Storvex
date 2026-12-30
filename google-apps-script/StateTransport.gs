function statePolicyFingerprint_(ctx) {
  return storageHash_(JSON.stringify({ user: StorvexSecurity.publicUser(ctx.user), roles: ctx.state.roles, groups: ctx.state.groups, departments: ctx.state.departments, delegations: ctx.state.delegations, recordAccess: ctx.state.recordAccess, effective: StorvexSecurity.grants(ctx.user, ctx.state) }));
}
function stateChunks_(raw) {
  var parts = [];
  for (var i = 0; i < raw.length; ) {
    var end = Math.min(i + 22e3, raw.length);
    if (end < raw.length && /[\uD800-\uDBFF]/.test(raw[end - 1])) end--;
    parts.push(raw.slice(i, end));
    i = end;
  }
  return parts;
}
function stateTransport_(ss, req, ctx, result) {
  if (result.relogin) {
    delete result.data;
    return result;
  }
  if (!result.data) return result;
  var raw = JSON.stringify(result.data);
  if (raw.length < 7e5) return result;
  var id = Utilities.getUuid(), sh = ss.getSheetByName("StateV1"), row = sh.getLastRow();
  while (row >= 2 && sh.getRange(row, 1).getValues()[0][0] !== "COMMITTED") row--;
  if (row < 2) throw Error("Không có snapshot để truyền dữ liệu");
  var chunks = stateChunks_(raw), count = chunks.length, record = { id, userId: ctx.user.id, sessionId: req.authDigest, policy: statePolicyFingerprint_(ctx), snapshotRow: row, expires: Date.now() + 18e4, count, length: raw.length, hash: storageHash_(raw) };
  secWrite_(ss, "transports", record);
  try {
    var cache = CacheService.getScriptCache(), values = {};
    for (var i = 0; i < count; i++) values["s16:" + id + ":" + i] = chunks[i];
    cache.putAll(values, 180);
  } catch (ignore) {
  }
  delete result.data;
  result.stateTransfer = { id, count, length: record.length, hash: record.hash };
  return result;
}
function statePart_(ss, d, req, ctx) {
  var a = req.data || {}, t = secGet_(ss, "transports", a.id), index = Number(a.index);
  if (!t || t.userId !== ctx.user.id || t.sessionId !== req.authDigest || t.expires < Date.now()) throw Error("CONFLICT: Phiên tải dữ liệu đã hết hạn, thử lại cùng mã giao dịch.");
  if (!Number.isInteger(index) || index < 0 || index >= t.count || t.policy !== statePolicyFingerprint_(ctx)) throw Error("CONFLICT: Quyền đã thay đổi hoặc phần dữ liệu không hợp lệ");
  var text = null;
  try {
    text = CacheService.getScriptCache().get("s16:" + t.id + ":" + index);
  } catch (ignore) {
  }
  if (text === null) {
    var state = StorvexSecurity.project(readSnapshotRow_(ss, t.snapshotRow), ctx.user, ctx.state), raw = JSON.stringify(state);
    if (storageHash_(raw) !== t.hash) throw Error("CONFLICT: Snapshot hoặc phạm vi quyền đã thay đổi");
    text = stateChunks_(raw)[index];
  }
  return { ok: true, text, index, count: t.count };
}
