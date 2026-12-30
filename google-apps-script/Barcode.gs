var BC_TABLES = ["product_barcodes", "barcode_sequences", "stocktake_sessions", "stocktake_items", "stocktake_adjustments", "scan_history", "label_templates", "label_print_jobs", "scanner_settings", "barcode_migrations"];
function bcRows_(ss, n) {
  return storageRows_(ss, n);
}
function bcLatest_(ss, n) {
  var map = /* @__PURE__ */ new Map();
  bcRows_(ss, n).forEach(function(r) {
    map.set(r.id, r);
  });
  return Array.from(map.values());
}
function bcWrite_(ss, n, r, req) {
  r.requestId = req.requestId;
  r.actor = req.actor || r.actor || "admin";
  r.fingerprint = storageHash_(req.command + JSON.stringify(req.data || {}));
  storageAppend_(ss, n, r);
  return r;
}
function bcReplay_(ss, n, req) {
  var p = bcRows_(ss, n).find(function(x) {
    return x.requestId === req.requestId;
  });
  if (p && p.fingerprint !== storageHash_(req.command + JSON.stringify(req.data || {}))) throw Error("Request ID already used");
  return p;
}
function bcBackupExtra_(ss) {
  var out = {};
  BC_TABLES.forEach(function(n) {
    if (ss.getSheetByName(n)) out[n] = bcRows_(ss, n);
  });
  return out;
}
function setupBarcodeV12_(ss, d) {
  if (bcRows_(ss, "barcode_migrations").some(function(x) {
    return x.id === "1.2.0";
  })) return "ALREADY_APPLIED";
  var payload = JSON.stringify({ version: "1.1.0", data: d, media: storageMedia_(ss), settings: storageSettings_(ss), backupHistory: storageRows_(ss, "BackupV11"), restoreHistory: storageRows_(ss, "RestoreV11"), extensions: bcBackupExtra_(ss) });
  var f = storagePath_("Backups/Pre-Migration").createFile("Storvex-pre-v120-" + Date.now() + ".json", JSON.stringify({ payload, checksum: storageHash_(payload) }), MimeType.PLAIN_TEXT);
  BC_TABLES.forEach(function(n) {
    var sh = ss.getSheetByName(n) || ss.insertSheet(n);
    if (!sh.getLastRow()) sh.appendRow(["JSON"]);
  });
  ["Media/Labels", "Media/Branding", "Exports/Barcode Labels", "Exports/Stocktaking Reports"].forEach(storagePath_);
  storageAppend_(ss, "barcode_migrations", { id: "1.2.0", at: (/* @__PURE__ */ new Date()).toISOString(), backupId: f.getId() });
  return "APPLIED";
}
function setupBarcodeV12() {
  return withLock_(function() {
    var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID"));
    return setupBarcodeV12_(ss, latest_(ss).data);
  });
}
function bcSettings_(ss) {
  return bcLatest_(ss, "scanner_settings").find(function(x) {
    return x.id === "global";
  }) || { sound: true, vibration: true, delay: 800, continuous: true };
}
function bcStockMap_(d) {
  var m = /* @__PURE__ */ new Map();
  d.ledger.forEach(function(l) {
    m.set(l.productId, (m.get(l.productId) || 0) + l.quantity);
  });
  return m;
}
function bcSessionItems_(ss, d, s) {
  var base = readSnapshotRow_(ss, s.snapshotRow), counts = bcLatest_(ss, "stocktake_items").filter(function(x) {
    return x.sessionId === s.id;
  }), map = new Map(counts.map(function(x) {
    return [x.productId, x];
  })), stocks = bcStockMap_(s.warehouseId ? StorvexWarehouse.scope(base, s.warehouseId, s.locationId) : base);
  return StorvexBarcode.counts(s.warehouseId ? StorvexWarehouse.scope(d, s.warehouseId, s.locationId) : d, base.products.filter(function(p) {
    return p.active;
  }).map(function(p) {
    return Object.assign({ productId: p.id, sku: p.sku, name: p.name, system: stocks.get(p.id) || 0, counted: null }, map.get(p.id) || {});
  }));
}
function bcCommand_(ss, d, req, current) {
  var a = req.data || {}, cmd = req.command, now = (/* @__PURE__ */ new Date()).toISOString(), C = StorvexBarcode;
  setupBarcodeV12_(ss, d);
  var rows = bcLatest_(ss, "product_barcodes"), sessions = bcLatest_(ss, "stocktake_sessions"), catalog = C.catalog(d.products, rows);
  function product(id) {
    var p2 = d.products.find(function(x) {
      return x.id === id && x.active;
    });
    if (!p2) throw Error("Sản phẩm không hoạt động");
    return p2;
  }
  function session() {
    var s2 = sessions.find(function(x) {
      return x.id === a.id;
    });
    if (!s2) throw Error("Không tìm thấy đợt");
    return s2;
  }
  function completed(s2) {
    return d.audit.some(function(x) {
      return x.action === "STOCKTAKE_COMPLETE" && x.target === s2.id;
    });
  }
  function write(n2, r2) {
    var old2 = bcReplay_(ss, n2, req);
    return old2 || bcWrite_(ss, n2, r2, req);
  }
  if (cmd === "barcode.list") return { ok: true, rows, sessions: sessions.map(function(s2) {
    return Object.assign({}, s2, { status: completed(s2) ? "COMPLETED" : s2.status });
  }), templates: bcLatest_(ss, "label_templates"), settings: bcSettings_(ss), history: bcRows_(ss, "scan_history").filter(function(x) {
    return Date.parse(x.at) > Date.now() - 90 * 864e5;
  }).slice(-200).reverse(), jobs: bcRows_(ss, "label_print_jobs").slice(-50).reverse() };
  if (cmd === "barcode.save" || cmd === "barcode.generate") {
    var old = bcReplay_(ss, "product_barcodes", req);
    if (old) return { ok: true, row: old };
    var p = product(a.productId), unit = d.units.find(function(x) {
      return x.id === (a.unitId || p.unitId) && x.active;
    });
    if (!unit) throw Error("Đơn vị không hợp lệ");
    var type = a.type || "CODE128", value = a.value;
    if (cmd === "barcode.generate" && type === "QR") value = "STORVEX:" + p.id;
    if (cmd === "barcode.generate" && type === "CODE128") {
      var seq = bcRows_(ss, "barcode_sequences"), reservation = seq.find(function(x) {
        return x.requestId === req.requestId;
      });
      if (!reservation) {
        reservation = { id: req.requestId, number: seq.reduce(function(m, x) {
          return Math.max(m, x.number || 0);
        }, 0) + 1, requestId: req.requestId, fingerprint: storageHash_(req.command + JSON.stringify(req.data || {})) };
        storageAppend_(ss, "barcode_sequences", reservation);
      } else if (reservation.fingerprint !== storageHash_(req.command + JSON.stringify(req.data || {}))) throw Error("Request ID already used");
      value = "SV-" + String(reservation.number).padStart(10, "0");
    }
    if (cmd === "barcode.generate" && !["QR", "CODE128"].includes(type)) throw Error("Chỉ sinh mã nội bộ Code128/QR");
    value = C.normalize(value, type);
    var prior = rows.find(function(x) {
      return x.id === a.id;
    });
    if (a.id && !prior) throw Error("Không tìm thấy mã");
    var k = C.key(value), conflict = rows.some(function(x) {
      return x.id !== a.id && x.active && C.key(x.value) === k;
    }) || d.products.some(function(x) {
      return x.barcode && C.key(x.barcode) === k && x.id !== p.id;
    });
    if (conflict) throw Error("Mã đã tồn tại");
    if (a.primary && rows.some(function(x) {
      return x.active && x.primary && x.productId === p.id && x.id !== a.id;
    })) throw Error("Bỏ chọn mã chính cũ trước khi đặt mã mới");
    if (prior && prior.productId !== p.id) throw Error("Không đổi chủ sở hữu mã");
    return { ok: true, row: write("product_barcodes", { id: prior ? prior.id : req.requestId, productId: p.id, unitId: unit.id, value, type, source: cmd === "barcode.generate" ? "Internal" : a.source === "Internal" ? "Internal" : "Manufacturer", active: true, primary: !!a.primary, at: now }) };
  }
  if (cmd === "barcode.disable") {
    var r = rows.find(function(x) {
      return x.id === a.id;
    });
    if (!r) throw Error("Mã không tồn tại");
    return { ok: true, row: write("product_barcodes", Object.assign({}, r, { active: false, at: now })) };
  }
  if (cmd === "barcode.settings") {
    var delay = Number(a.delay);
    if (!Number.isInteger(delay) || delay < 250 || delay > 5e3) throw Error("Delay 250–5000 ms");
    return { ok: true, row: write("scanner_settings", { id: "global", delay, sound: !!a.sound, vibration: !!a.vibration, continuous: !!a.continuous }) };
  }
  if (cmd === "barcode.history") {
    if (!Array.isArray(a.events) || a.events.length > 100 || JSON.stringify(a.events).length > 3e4) throw Error("Tối đa 100 lượt");
    return { ok: true, row: write("scan_history", { id: req.requestId, at: now, actor: req.actor || "admin", events: a.events.map(function(e) {
      var v = String(e.value || "").slice(0, 120), r2 = catalog.get(C.key(v));
      return { value: v, productId: r2 ? r2.productId : "", result: r2 ? "FOUND" : "UNKNOWN", source: ["camera", "hid", "manual"].includes(e.source) ? e.source : "manual", mode: String(e.mode || "lookup").slice(0, 30), at: String(e.at || now).slice(0, 30) };
    }) }) };
  }
  if (cmd === "barcode.stocktake.create") {
    if (d.warehouseSchema === 13) {
      a.warehouseId = a.warehouseId || StorvexWarehouse.DEFAULT;
      a.locationId = a.locationId || StorvexWarehouse.defaultLoc(d, a.warehouseId);
      StorvexWarehouse.warehouse(d, a.warehouseId);
      StorvexWarehouse.location(d, a.warehouseId, a.locationId);
    }
    if (!current.row) throw Error("Cần dữ liệu kho đã lưu");
    return { ok: true, row: write("stocktake_sessions", { id: req.requestId, name: String(a.name || "Kiểm kê").slice(0, 150), status: "IN_PROGRESS", snapshotRow: current.row, warehouseId: a.warehouseId || "", locationId: a.locationId || "", at: now }) };
  }
  if (cmd === "barcode.stocktake.get") {
    var s = session();
    return { ok: true, session: Object.assign({}, s, { status: completed(s) ? "COMPLETED" : s.status }), items: bcSessionItems_(ss, d, s), revision: d.revision };
  }
  if (cmd === "barcode.stocktake.cancel") {
    var s = session();
    if (completed(s)) throw Error("Đợt đã xác nhận");
    return { ok: true, row: write("stocktake_sessions", Object.assign({}, s, { status: "CANCELLED", cancelledAt: now })) };
  }
  if (cmd === "barcode.stocktake.count") {
    var s = session(), old = bcReplay_(ss, "stocktake_items", req);
    if (old) return { ok: true, row: old };
    if (completed(s) || s.status !== "IN_PROGRESS") throw Error("Đợt đã đóng");
    var p = product(a.productId), item = bcSessionItems_(ss, d, s).find(function(x) {
      return x.productId === p.id;
    });
    if (!item) throw Error("Ngoài phạm vi kiểm kê");
    if (a.revision !== d.revision) throw Error("Tồn kho thay đổi, tải lại và kiểm đếm lại");
    var n = Number(a.quantity);
    if (a.quantity === "" || a.quantity == null || !Number.isSafeInteger(n) || n < 0 || n > 1e9) throw Error("Số lượng không hợp lệ");
    return { ok: true, row: write("stocktake_items", { id: s.id + ":" + p.id, sessionId: s.id, productId: p.id, counted: n, countStock: item.current, countMark: item.mark, at: now }) };
  }
  if (cmd === "barcode.stocktake.complete") {
    var s = session();
    if (completed(s)) return { ok: true, duplicate: true };
    if (s.status !== "IN_PROGRESS" || a.revision !== d.revision || a.confirm !== "COMPLETE") throw Error("Cần xem lại kết quả");
    var items = bcSessionItems_(ss, d, s);
    if (items.some(function(x) {
      return x.counted == null || x.stale;
    })) throw Error("Còn sản phẩm chưa kiểm hoặc cần đếm lại");
    var next = d, docIds = [];
    ["IN", "OUT"].forEach(function(kind) {
      var list = items.filter(function(x) {
        return kind === "IN" ? x.difference > 0 : x.difference < 0;
      });
      for (var i = 0; i < list.length; i += 50) {
        var lines = list.slice(i, i + 50).map(function(x) {
          var p2 = product(x.productId);
          return { productId: p2.id, unitId: "unit-each", quantity: Math.abs(x.difference), locationId: s.locationId || void 0, unitPrice: StorvexCore.valuation(s.warehouseId ? StorvexWarehouse.scope(d, s.warehouseId, s.locationId) : d, p2.id).average ?? p2.price ?? 0 };
        });
        var saved = StorvexCore.action(next, "document.save", { value: { kind, warehouseId: s.warehouseId || void 0, type: "STOCKTAKE", note: "Kiểm kê " + s.id, lines } }, { actor: req.actor || "admin", now, requestId: Utilities.getUuid() });
        next = StorvexCore.action(saved.data, "document.post", { id: saved.result.id }, { actor: req.actor || "admin", now, requestId: Utilities.getUuid() }).data;
        docIds.push(saved.result.id);
      }
    });
    next = JSON.parse(JSON.stringify(next));
    next.revision++;
    next.audit.push({ id: req.requestId, action: "STOCKTAKE_COMPLETE", fingerprint: req.fingerprint || storageHash_(req.command + JSON.stringify(req.data || {})), target: s.id, actor: req.actor || "admin", at: now, summary: docIds.join(",") });
    snapshot_(ss, next, req.requestId);
    try {
      write("stocktake_adjustments", { id: s.id, docIds, at: now });
    } catch (e) {
      console.error(e);
    }
    return { ok: true, data: next, docIds };
  }
  if (cmd === "barcode.template") {
    var w = Number(a.width), h = Number(a.height);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 25 || w > 210 || h < 20 || h > 297) throw Error("Kích thước tem không hợp lệ");
    return { ok: true, row: write("label_templates", { id: a.id || req.requestId, name: String(a.name || "Mẫu tem").slice(0, 100), width: w, height: h, nameVisible: !!a.nameVisible, skuVisible: !!a.skuVisible, priceVisible: !!a.priceVisible, font: Math.max(6, Math.min(16, Number(a.font) || 9)), logoId: bcRows_(ss, "label_print_jobs").some(function(x) {
      return x.id === a.logoId && x.kind === "logo";
    }) ? a.logoId : "", at: now }) };
  }
  if (cmd === "barcode.logo") {
    var old = bcReplay_(ss, "label_print_jobs", req);
    if (old) return { ok: true, row: old };
    var bytes = Utilities.base64Decode(a.base64 || "");
    if (bytes.length < 8 || bytes.length > 2e5 || !["image/png", "image/jpeg"].includes(a.mime)) throw Error("Logo PNG/JPEG tối đa 200 KB");
    var u = bytes.map(function(x) {
      return (x + 256) % 256;
    });
    if (a.mime === "image/png" && !(u[0] === 137 && u[1] === 80 && u[2] === 78 && u[3] === 71) || a.mime === "image/jpeg" && !(u[0] === 255 && u[1] === 216)) throw Error("Logo không hợp lệ");
    var f = storagePath_("Media/Branding").createFile(Utilities.newBlob(bytes, a.mime, "logo-" + req.requestId));
    return { ok: true, row: write("label_print_jobs", { id: req.requestId, fileId: f.getId(), name: f.getName(), kind: "logo", mime: a.mime, at: now }) };
  }
  if (cmd === "barcode.asset") {
    var r = bcRows_(ss, "label_print_jobs").find(function(x) {
      return x.id === a.id;
    });
    if (!r) throw Error("File không tồn tại");
    return { ok: true, base64: Utilities.base64Encode(DriveApp.getFileById(r.fileId).getBlob().getBytes()), mime: r.mime || "application/pdf", name: r.name };
  }
  if (cmd === "barcode.export") {
    var old = bcReplay_(ss, "label_print_jobs", req);
    if (old) return { ok: true, row: old };
    var bytes = Utilities.base64Decode(a.base64 || "");
    if (bytes.length < 5 || bytes.length > 2e6 || String.fromCharCode.apply(null, bytes.slice(0, 5)) !== "%PDF-") throw Error("PDF không hợp lệ / quá 2 MB");
    var f = storagePath_(a.kind === "stocktake" ? "Exports/Stocktaking Reports" : a.kind === "warehouse" ? "Exports/Warehouse Reports" : "Exports/Barcode Labels").createFile(Utilities.newBlob(bytes, "application/pdf", "Storvex-" + req.requestId + ".pdf"));
    return { ok: true, row: write("label_print_jobs", { id: req.requestId, fileId: f.getId(), name: f.getName(), kind: a.kind === "stocktake" ? "stocktake" : a.kind === "warehouse" ? "warehouse" : "labels", copies: Number(a.copies) || 0, at: now }) };
  }
  throw Error("Unknown barcode command");
}
