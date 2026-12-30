import "./barcode-core.js";
import { BrowserMultiFormatReader } from "@zxing/browser";
import JsBarcode from "jsbarcode";
import QRCode from "qrcode";
import { jsPDF } from "jspdf";
import { parseWorkbook } from "./excel.js";
const C = globalThis.StorvexBarcode, Core = globalThis.StorvexCore;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const opt = (rows, v) => rows.map((x) => '<option value="' + esc(x.id) + '" ' + (x.id === v ? "selected" : "") + ">" + esc(x.name || x.value) + "</option>").join("");
const saveFile = (blob, name) => {
  const u = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 6e4);
};
const base64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};
export async function labelCanvas(p, r, t) {
  const c = document.createElement("canvas"), scale = 12;
  c.width = Math.round(t.width * scale);
  c.height = Math.round(t.height * scale);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = "#111";
  ctx.textAlign = "center";
  ctx.font = (t.font || 9) * scale / 2.835 + "px sans-serif";
  let y = 15;
  if (t.logoData) {
    const im = new Image();
    im.src = t.logoData;
    await im.decode();
    const h = Math.min(c.height * 0.18, im.height), w = Math.min(c.width * 0.7, im.width * h / im.height);
    ctx.drawImage(im, (c.width - w) / 2, y, w, h);
    y += h + 5;
  }
  const text = (s) => {
    ctx.fillText(String(s), c.width / 2, y + ctx.measureText("M").width, c.width - 24);
    y += Math.ceil((t.font || 9) * scale / 2.835) + 5;
  };
  if (t.nameVisible) text(p.name);
  if (t.skuVisible) text(p.sku);
  let bottom = t.priceVisible ? Math.ceil((t.font || 9) * scale / 2.835) + 20 : 10;
  const available = c.height - y - bottom;
  if (available < 60) throw Error("Tem quá nhỏ cho bố cục");
  const code = document.createElement("canvas");
  if (r.type === "QR") {
    await QRCode.toCanvas(code, r.value, { margin: 4, width: Math.min(available, c.width - 10), errorCorrectionLevel: "M" });
    ctx.drawImage(code, (c.width - code.width) / 2, y);
  } else {
    JsBarcode(code, r.value, { format: { EAN13: "EAN13", EAN8: "EAN8", UPCA: "UPC" }[r.type] || "CODE128", width: 3, height: Math.max(30, available - 45), margin: 30, displayValue: true, fontSize: 20 });
    const ratio = Math.min(1, (c.width - 12) / code.width, available / code.height);
    if (ratio * 3 < 1.2) throw Error("Mã quá dài cho kích thước tem");
    ctx.drawImage(code, (c.width - code.width * ratio) / 2, y, code.width * ratio, code.height * ratio);
  }
  if (t.priceVisible) {
    y = c.height - bottom;
    text(new Intl.NumberFormat("vi-VN").format(p.salePrice || 0) + " đ");
  }
  return c;
}
export async function makeLabels(jobs, t, renderer = labelCanvas) {
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true }), cols = Math.floor(200 / t.width), rows = Math.floor(287 / t.height);
  if (cols < 1 || rows < 1) throw Error("Tem không vừa trang A4");
  let i = 0;
  for (const job of jobs) {
    const c = await renderer(job.product, job.barcode, t), img = c.toDataURL("image/png");
    for (let n = 0; n < job.copies; n++) {
      if (i && i % (cols * rows) === 0) pdf.addPage();
      let slot = i % (cols * rows);
      pdf.addImage(img, "PNG", 5 + slot % cols * t.width, 5 + Math.floor(slot / cols) * t.height, t.width, t.height, "label-" + job.barcode.id, "FAST");
      i++;
    }
  }
  return pdf;
}
export function createBarcodeCenter({ inventory, mode, api, onDraft, onRefresh, notify, warehouseScope = () => ({}) }) {
  let codeLimit = 200, stockLimit = 200;
  let dialog, db, inv, map, products, stocks, controls, stream, last = "", lastSeen = 0, lastAccepted = 0, tab = "scan", scanMode = "lookup", lines = [], events = [], session = null, sessionItems = [], revision = 0, docTarget = null, busy = false, jobRows = [], selectedTemplate = null, templateDraft = null, facing = "environment", saveTimer, flushPromise = null;
  const $ = (s) => dialog.querySelector(s), status = (t) => {
    if ($("[data-bc-status]")) $("[data-bc-status]").textContent = t;
  }, uid = () => crypto.randomUUID(), draftKey = () => {
    const s = warehouseScope();
    return "storvex-barcode-draft-" + mode() + "-" + (globalThis.StorvexIdentity?.user?.id || "demo") + "-" + (s.warehouseId || "all") + "-" + (s.locationId || "all");
  }, historyKey = () => "storvex-scan-queue-" + mode() + "-" + (globalThis.StorvexIdentity?.user?.id || "demo");
  async function rpc(command, data = {}, requestId = uid()) {
    if (mode() === "demo") throw Error("Chức năng ghi dữ liệu barcode cần chế độ Live");
    const body = { command, data, requestId };
    try {
      return await api("execute", body);
    } catch (e) {
      if (e.status && e.status !== 502) return Promise.reject(e);
      return api("execute", body);
    }
  }
  function refreshIndex() {
    map = C.catalog(inv.products, db.rows);
    products = new Map(inv.products.map((p) => [p.id, p]));
    stocks = /* @__PURE__ */ new Map();
    for (const l of inv.ledger) stocks.set(l.productId, (stocks.get(l.productId) || 0) + l.quantity);
  }
  async function load() {
    inv = inventory();
    if (mode() === "live") {
      inv = (await api("list", {})).data;
      db = await rpc("barcode.list");
    } else db = { rows: [], sessions: [], templates: [], history: [], jobs: [], settings: { sound: false, vibration: false, delay: 800, continuous: true } };
    const sc = warehouseScope();
    if (inv.warehouseSchema === 13 && sc.warehouseId) inv = globalThis.StorvexWarehouse.scope(inv, sc.warehouseId, sc.locationId);
    refreshIndex();
  }
  function stop() {
    if (controls) controls.stop();
    controls = null;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    const video = $("video");
    if (video) {
      video.pause();
      video.srcObject = null;
    }
  }
  function persist() {
    try {
      localStorage.setItem(draftKey(), JSON.stringify({ scanMode, lines }));
      if (warehouseScope().warehouseId === "warehouse-default" && warehouseScope().locationId === "location-default") localStorage.removeItem("storvex-barcode-draft-" + mode());
    } catch (e) {
      status("Không lưu được nháp cục bộ");
    }
  }
  function restoreDraft() {
    try {
      const d = JSON.parse(localStorage.getItem(draftKey()) || (mode() === "demo" && warehouseScope().warehouseId === "warehouse-default" && warehouseScope().locationId === "location-default" ? localStorage.getItem("storvex-barcode-draft-" + mode()) : null) || "null");
      if (d && Array.isArray(d.lines)) {
        lines = d.lines;
        scanMode = d.scanMode;
      }
    } catch {
    }
  }
  function queue() {
    try {
      return JSON.parse(localStorage.getItem(historyKey()) || "[]");
    } catch {
      return [];
    }
  }
  async function flush() {
    if (mode() !== "live") return;
    if (events.length) {
      const q = queue();
      q.push({ id: uid(), events: events.slice() });
      localStorage.setItem(historyKey(), JSON.stringify(q));
      events = [];
    }
    if (flushPromise) return flushPromise;
    flushPromise = (async () => {
      while (queue().length) {
        const q = queue(), batch = q[0];
        batch.sending = true;
        localStorage.setItem(historyKey(), JSON.stringify(q));
        await rpc("barcode.history", { events: batch.events }, batch.id);
        localStorage.setItem(historyKey(), JSON.stringify(queue().filter((x) => x.id !== batch.id)));
      }
    })();
    try {
      await flushPromise;
    } finally {
      flushPromise = null;
    }
  }
  function scheduleHistory() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => flush().catch(() => status("Lịch sử đang chờ đồng bộ")), 1500);
  }
  function record(v, source) {
    events.push({ value: v, source, mode: scanMode, at: (/* @__PURE__ */ new Date()).toISOString() });
    if (mode() === "live") {
      try {
        const q = queue(), tail = q[q.length - 1];
        if (tail && !tail.sending && tail.events.length < 100) tail.events.push(...events);
        else q.push({ id: uid(), events: events.slice() });
        localStorage.setItem(historyKey(), JSON.stringify(q));
        events = [];
      } catch {
        status("Không thể lưu lịch sử cục bộ");
      }
    }
    scheduleHistory();
  }
  function scan(value, source = "manual") {
    const v = String(value).trim();
    if (!v) return;
    if (v.startsWith("SVWH:") || v.startsWith("SVLOC:")) {
      const id = v.split(":")[1], item = (v.startsWith("SVWH:") ? inv.warehouses : inv.locations)?.find((x) => x.id === id && x.active);
      status(item ? "Đã nhận diện: " + item.name + " · Chọn kho/vị trí này trong phiếu" : "Mã kho/vị trí không hợp lệ");
      return;
    }
    record(v, source);
    const r = map.get(C.key(v)), p = r && products.get(r.productId);
    if (!p || !p.active) {
      status("Không nhận diện được mã: " + v);
      $("#bc-result").innerHTML = '<button type="button" data-bc="link-code">Liên kết mã này</button>';
      $("#bc-result").dataset.unknown = v;
      return;
    }
    if (db.settings.vibration && navigator.vibrate) navigator.vibrate(45);
    if (db.settings.sound) {
      try {
        const A = window.AudioContext || window.webkitAudioContext, a = new A(), o = a.createOscillator(), gain = a.createGain();
        gain.gain.value = 0.035;
        o.frequency.value = 880;
        o.connect(gain).connect(a.destination);
        o.start();
        o.stop(a.currentTime + 0.07);
        o.onended = () => a.close();
      } catch {
      }
    }
    const unit = inv.units.find((u) => u.id === r.unitId) || inv.units.find((u) => u.id === p.unitId), factor = unit?.ratio || 1;
    status("Đã nhận diện " + p.name);
    $("#bc-result").innerHTML = "<strong>" + esc(p.name) + "</strong><small>SKU: " + esc(p.sku) + " · Tồn: " + (stocks.get(p.id) || 0) + " · " + esc(unit?.name || "") + " × " + factor + " · Giá bán: " + (p.salePrice || 0) + "</small>";
    if (scanMode === "lookup") return;
    if (scanMode === "stocktake") {
      const item = sessionItems.find((x) => x.productId === p.id);
      if (!item) {
        status("Chọn đợt kiểm kê và sản phẩm trong phạm vi");
        return;
      }
      $("#bc-count-product").value = p.id;
      $("#bc-count-qty").value = Number($("#bc-count-product").dataset.last === p.id ? $("#bc-count-qty").value : item.counted || 0) + factor;
      $("#bc-count-product").dataset.last = p.id;
      return;
    }
    try {
      C.addLine(lines, p, { id: "unit-each" }, factor, scanMode === "receipt" ? "IN" : "OUT", stocks.get(p.id) || 0);
      persist();
      drawLines();
    } catch (e) {
      status(e.message);
    }
  }
  function drawLines() {
    const el = $("#bc-lines");
    if (!el) return;
    el.innerHTML = lines.map((l, i) => '<div class="bc-list"><span>' + esc(products.get(l.productId)?.name || l.productId) + '</span><input aria-label="Số lượng" type="number" min="1" data-bc-qty="' + i + '" value="' + l.quantity + '"><button type="button" data-bc-remove="' + i + '">Xóa</button></div>').join("") || '<p class="muted">Chưa có sản phẩm.</p>';
  }
  function btn(n, a) {
    return '<button type="button" class="secondary" data-bc="' + a + '">' + n + "</button>";
  }
  function tabs() {
    return [["scan", "Quét mã"], ["codes", "Quản lý mã"], ["stocktake", "Kiểm kê"], ["labels", "In tem"], ["history", "Lịch sử"], ["settings", "Cấu hình"]].map(([k, n]) => '<button type="button" class="' + (tab === k ? "primary" : "secondary") + '" data-bc-tab="' + k + '">' + n + "</button>").join("");
  }
  function draw() {
    stop();
    dialog.innerHTML = '<div class="dialog-head"><h2>Barcode & QR</h2>' + btn("Đóng", "close") + '</div><div class="dialog-body"><div class="actions bc-tabs">' + tabs() + '</div><p data-bc-status role="status" aria-live="polite"></p><div id="bc-body"></div></div>';
    const b = $("#bc-body");
    if (tab === "scan") {
      b.innerHTML = '<label>Nghiệp vụ<select id="bc-mode">' + [["lookup", "Tra cứu"], ["receipt", "Nhập kho"], ["issue", "Xuất kho"], ["stocktake", "Kiểm kê"]].map(([k, n]) => '<option value="' + k + '" ' + (k === scanMode ? "selected" : "") + ">" + n + "</option>").join("") + '</select></label><div class="bc-camera"><video playsinline muted></video></div><div class="actions">' + btn("Bật camera", "camera") + btn("Tắt camera", "stop") + btn("Đèn flash", "torch") + btn("Đổi camera", "switch-camera") + '</div><label>Mã vạch / QR (máy quét HID hoặc nhập tay)<input id="bc-input" autocomplete="off" placeholder="Quét mã rồi Enter / Tab"></label>' + btn("Tra cứu / thêm", "manual") + '<div id="bc-result" class="bc-result"></div><div id="bc-scan-extra"></div><div id="bc-lines"></div>';
      if (scanMode === "stocktake") {
        $("#bc-scan-extra").innerHTML = '<label>Đợt<select id="bc-session">' + opt(db.sessions.filter((s) => s.status === "IN_PROGRESS"), session?.id) + "</select></label>" + btn("Mở đợt", "open-session") + '<label>Sản phẩm<select id="bc-count-product">' + opt(sessionItems.map((x) => ({ id: x.productId, name: x.sku + " — " + x.name }))) + '</select></label><label>SL thực tế<input id="bc-count-qty" type="number" min="0" value="0"></label>' + btn("Lưu số đếm", "count");
      } else if (scanMode !== "lookup") {
        $("#bc-scan-extra").innerHTML = '<div class="actions">' + btn("Chuyển vào phiếu nháp", "draft") + btn("Xóa danh sách", "clear") + "</div>";
        drawLines();
      }
      $("#bc-input").focus();
    }
    if (tab === "codes") {
      b.innerHTML = '<label>Sản phẩm<select id="bc-product" multiple size="5">' + opt(inv.products.filter((p) => p.active).map((p) => ({ ...p, name: p.sku + " — " + p.name }))) + '</select></label><label>Quy cách<select id="bc-unit">' + opt(inv.units.filter((u) => u.active), "unit-each") + '</select></label><label>Chuẩn<select id="bc-format">' + C.formats.map((x) => "<option>" + x + "</option>").join("") + '</select></label><label>Giá trị mã<input id="bc-value" maxlength="120"></label><label><input type="checkbox" id="bc-primary"> Mã chính</label><div class="actions">' + btn("Lưu mã", "save-code") + btn("Sinh mã cho sản phẩm đã chọn", "generate") + '</div><label>Import Excel (SKU, barcode, type, unit_id)<input id="bc-import" type="file" accept=".xlsx"></label>' + btn("Nhập Excel", "import") + '<label>Tìm kiếm<input id="bc-filter"></label><div id="bc-code-list"></div>';
      drawCodes();
    }
    if (tab === "stocktake") {
      b.innerHTML = '<label>Tên đợt<input id="bc-session-name" placeholder="Kiểm kê cuối tháng"></label>' + btn("Tạo đợt", "create-session") + '<label>Đợt kiểm kê<select id="bc-session">' + opt(db.sessions.map((s) => ({ ...s, name: s.name + " · " + s.status })), session?.id) + "</select></label>" + btn("Mở đợt", "open-session") + '<div id="bc-stock"></div>';
      drawStock();
    }
    if (tab === "labels") {
      const t = templateDraft || db.templates.find((x) => x.id === selectedTemplate) || { name: "Tem 50 × 30", width: 50, height: 30, font: 9, nameVisible: true, skuVisible: true, priceVisible: true };
      b.innerHTML = '<label>Mẫu đã lưu<select id="bc-template"><option value="">Mẫu mới</option>' + opt(db.templates, t.id) + '</select></label><label>Tên mẫu<input id="bc-label-name" value="' + esc(t.name) + '"></label><div class="bc-grid"><label>Rộng mm<input id="bc-width" type="number" min="25" max="200" value="' + t.width + '"></label><label>Cao mm<input id="bc-height" type="number" min="20" max="287" value="' + t.height + '"></label><label>Cỡ chữ<input id="bc-font" type="number" min="6" max="16" value="' + t.font + '"></label></div><div class="actions">' + ["name", "sku", "price"].map((k) => '<label><input id="bc-show-' + k + '" type="checkbox" ' + (t[k + "Visible"] ? "checked" : "") + "> " + { name: "Tên", sku: "SKU", price: "Giá" }[k] + "</label>").join("") + '</div><label>Logo<select id="bc-logo"><option value="">Không dùng</option>' + opt(db.jobs.filter((j) => j.kind === "logo"), t.logoId) + '</select></label><input id="bc-logo-file" type="file" accept="image/png,image/jpeg">' + btn("Lưu logo Drive", "logo") + '<label>Mã in<select id="bc-print-code">' + opt(allCodes().map((r) => ({ ...r, name: (products.get(r.productId)?.sku || "") + " — " + r.value }))) + '</select></label><label>Số tem<input id="bc-copies" type="number" value="1" min="1" max="500"></label><div class="actions">' + btn("Xem trước", "label-preview") + btn("Tải ảnh mã", "code-image") + btn("Thêm vào lô", "label-add") + btn("Lấy từ phiếu nhập", "receipt-labels") + btn("Lưu mẫu", "template-save") + '</div><div id="bc-label-preview"></div><div id="bc-jobs">' + jobRows.map((j) => "<p>" + esc(j.barcode.value) + " × " + j.copies + "</p>").join("") + '</div><div class="actions">' + btn("Tải PDF", "pdf") + btn("Lưu PDF Drive", "pdf-drive") + btn("Xóa lô", "label-clear") + '</div><p class="muted">In PDF với tỷ lệ 100%, không Fit to page.</p>';
    }
    if (tab === "history") {
      b.innerHTML = btn("Đồng bộ lịch sử", "flush") + db.history.flatMap((h) => h.events || []).slice(0, 500).map((e) => '<div class="bc-list"><span>' + esc(e.value) + " · " + esc(e.result) + "</span><small>" + esc(e.mode) + " · " + esc(e.source) + " · " + esc(e.at) + "</small></div>").join("") + "<h3>File đã lưu Drive</h3>" + db.jobs.map((j) => "<p>" + esc(j.name) + " · " + esc(j.at) + "</p>").join("");
    }
    if (tab === "settings") {
      const s = db.settings;
      b.innerHTML = ["sound", "vibration", "continuous"].map((k) => '<label><input type="checkbox" id="bc-' + k + '" ' + (s[k] ? "checked" : "") + "> " + { sound: "Âm thanh", vibration: "Rung", continuous: "Quét liên tục" }[k] + "</label>").join("") + '<label>Chống quét trùng (ms)<input id="bc-delay" type="number" min="250" max="5000" value="' + s.delay + '"></label>' + btn("Lưu cấu hình", "settings");
    }
  }
  function allCodes() {
    return Array.from(map.values()).filter((r) => r && products.get(r.productId)?.active).map((r) => ({ ...r, id: r.id || "legacy-" + r.productId, type: r.type || "CODE128" }));
  }
  function drawCodes() {
    let q = ($("#bc-filter")?.value || "").toLowerCase();
    $("#bc-code-list").innerHTML = allCodes().filter((r) => (r.value + " " + products.get(r.productId)?.sku).toLowerCase().includes(q)).slice(0, codeLimit).map((r) => '<div class="bc-list"><span>' + esc(r.value) + " · " + esc(products.get(r.productId)?.sku) + " · " + esc(r.type) + (r.primary ? " · Mã chính" : "") + "</span>" + (r.legacy ? "" : '<button data-bc-edit="' + esc(r.id) + '">Sửa</button><button data-bc-disable="' + esc(r.id) + '">Ẩn</button>') + "</div>").join("") + (allCodes().length > codeLimit ? btn("Tải thêm 200 mã", "more-codes") : "");
  }
  function drawStock() {
    if (!session || !$("#bc-stock")) return;
    const list = sessionItems, checked = list.filter((x) => x.counted != null).length;
    $("#bc-stock").innerHTML = "<h3>" + esc(session.name) + " — " + esc(session.status) + "</h3><p>" + checked + "/" + list.length + " đã kiểm · " + list.filter((x) => x.stale).length + ' cần đếm lại</p><label>Tìm SKU<input id="bc-stock-filter"></label><div id="bc-stock-rows"></div>' + btn("Quét kiểm kê", "scan-stock") + btn("Xác nhận điều chỉnh", "complete") + btn("Hủy đợt", "cancel-session") + btn("Tải báo cáo CSV", "stock-report") + btn("Lưu báo cáo PDF Drive", "stock-pdf");
    stockRows();
  }
  function stockRows() {
    const q = ($("#bc-stock-filter")?.value || "").toLowerCase();
    $("#bc-stock-rows").innerHTML = sessionItems.filter((x) => (x.sku + " " + x.name).toLowerCase().includes(q)).slice(0, stockLimit).map((x) => '<div class="bc-list"><span>' + esc(x.sku) + " · " + esc(x.name) + "<small>Chốt " + x.system + " · Hiện " + x.current + " · Lệch " + (x.difference ?? "—") + (x.stale ? " · Cần đếm lại" : "") + '</small></span><input type="number" min="0" placeholder="Chưa kiểm" value="' + (x.counted ?? "") + '" data-bc-stock-qty="' + esc(x.productId) + '"><button data-bc-count="' + esc(x.productId) + '">Lưu</button></div>').join("") + (sessionItems.length > stockLimit ? btn("Tải thêm 200 dòng", "more-counts") : "");
  }
  async function getSession(id) {
    const r = await rpc("barcode.stocktake.get", { id });
    session = r.session;
    sessionItems = r.items;
    revision = r.revision;
  }
  async function camera() {
    stop();
    if (!navigator.mediaDevices?.getUserMedia) throw Error("Camera cần HTTPS và quyền truy cập");
    const video = $("video"), reader = new BrowserMultiFormatReader();
    last = "";
    lastSeen = 0;
    lastAccepted = 0;
    controls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: facing } }, audio: false }, video, (result, error, ctrl) => {
      if (!dialog.open) {
        ctrl.stop();
        return;
      }
      if (!result) return;
      const v = result.getText(), now = Date.now(), gap = now - lastSeen;
      lastSeen = now;
      if (v === last && (gap < 350 || now - lastAccepted < db.settings.delay)) return;
      last = v;
      lastAccepted = now;
      scan(v, "camera");
      if (!db.settings.continuous) ctrl.stop();
    });
    stream = video.srcObject;
  }
  function template() {
    const t = { id: $("#bc-template").value || void 0, name: $("#bc-label-name").value, width: Number($("#bc-width").value), height: Number($("#bc-height").value), font: Number($("#bc-font").value), nameVisible: $("#bc-show-name").checked, skuVisible: $("#bc-show-sku").checked, priceVisible: $("#bc-show-price").checked, logoId: $("#bc-logo").value };
    if (t.width < 25 || t.width > 200 || t.height < 20 || t.height > 287 || !Number.isFinite(t.width) || !Number.isFinite(t.height)) throw Error("Kích thước tem không hợp lệ");
    return t;
  }
  async function withLogo(t) {
    if (t.logoId) {
      const r = await rpc("barcode.asset", { id: t.logoId });
      t.logoData = "data:" + r.mime + ";base64," + r.base64;
    }
    return t;
  }
  function job() {
    const r = allCodes().find((r2) => r2.id === $("#bc-print-code").value), copies = Number($("#bc-copies").value);
    if (!r || !Number.isInteger(copies) || copies < 1 || copies > 500) throw Error("Chọn mã và số lượng 1–500");
    return { product: products.get(r.productId), barcode: r, copies };
  }
  async function count(id, quantity) {
    if (quantity === "" || !session) throw Error("Nhập số đếm");
    await rpc("barcode.stocktake.count", { id: session.id, productId: id, quantity: Number(quantity), revision });
    await getSession(session.id);
  }
  async function act(a) {
    if (a === "more-codes") {
      codeLimit += 200;
      drawCodes();
      return;
    }
    if (a === "more-counts") {
      stockLimit += 200;
      stockRows();
      return;
    }
    if (a === "close") {
      stop();
      dialog.close();
      return;
    }
    if (a === "stop") {
      stop();
      return;
    }
    if (a === "manual") {
      scan($("#bc-input").value);
      $("#bc-input").value = "";
      return;
    }
    if (busy) return;
    busy = true;
    try {
      if (a === "camera") {
        await camera();
        return;
      }
      if (a === "switch-camera") {
        facing = facing === "environment" ? "user" : "environment";
        await camera();
        return;
      }
      if (a === "torch") {
        const tr = stream?.getVideoTracks()[0];
        if (!tr?.getCapabilities()?.torch) throw Error("Thiết bị không hỗ trợ flash");
        await tr.applyConstraints({ advanced: [{ torch: !tr.getSettings().torch }] });
        return;
      }
      if (a === "link-code") {
        const v = $("#bc-result").dataset.unknown;
        tab = "codes";
        draw();
        $("#bc-value").value = v;
        return;
      }
      if (a === "clear") {
        if (confirm("Xóa danh sách quét?")) {
          lines = [];
          persist();
          drawLines();
        }
        return;
      }
      if (a === "draft") {
        if (!lines.length) throw Error("Chưa có sản phẩm");
        if (lines.length > 50) throw Error("Mỗi phiếu tối đa 50 mặt hàng");
        onDraft(scanMode === "receipt" ? "IN" : "OUT", lines, docTarget);
        lines = [];
        persist();
        stop();
        dialog.close();
        return;
      }
      if (a === "save-code" || a === "generate") {
        const selected = Array.from($("#bc-product").selectedOptions).map((o) => o.value);
        if (!selected.length || a === "save-code" && selected.length !== 1) throw Error("Chọn sản phẩm");
        if (a === "save-code") C.normalize($("#bc-value").value, $("#bc-format").value);
        for (const productId of selected) await rpc(a === "generate" ? "barcode.generate" : "barcode.save", { id: a === "save-code" ? $("#bc-value").dataset.id || void 0 : void 0, productId, unitId: $("#bc-unit").value, type: $("#bc-format").value, value: $("#bc-value").value, primary: $("#bc-primary").checked });
      } else if (a === "import") {
        const f = $("#bc-import").files[0];
        if (!f || f.size > 2e6) throw Error("Chọn Excel dưới 2 MB");
        const rows = parseWorkbook(new Uint8Array(await f.arrayBuffer())).slice(1);
        if (rows.length > 200) throw Error("Tối đa 200 dòng");
        let done = 0;
        for (const [sku, value, type, unitId] of rows) {
          const p = inv.products.find((x) => x.sku === String(sku));
          if (!p) throw Error("Không tìm thấy SKU " + sku + "; đã nhập " + done + " dòng");
          try {
            await rpc("barcode.save", { productId: p.id, value: String(value), type: type || "CODE128", unitId: unitId || p.unitId });
            done++;
          } catch (e) {
            throw Error(e.message + "; đã nhập " + done + " dòng");
          }
        }
      } else if (a === "settings") {
        await rpc("barcode.settings", { delay: Number($("#bc-delay").value), sound: $("#bc-sound").checked, vibration: $("#bc-vibration").checked, continuous: $("#bc-continuous").checked });
      } else if (a === "create-session") {
        const r = await rpc("barcode.stocktake.create", { name: $("#bc-session-name").value, ...warehouseScope() });
        await load();
        await getSession(r.row.id);
      } else if (a === "open-session") {
        await getSession($("#bc-session").value);
        draw();
        return;
      } else if (a === "scan-stock") {
        tab = "scan";
        scanMode = "stocktake";
        draw();
        return;
      } else if (a === "count") {
        await count($("#bc-count-product").value, $("#bc-count-qty").value);
        draw();
        return;
      } else if (a === "cancel-session") {
        if (!session || !confirm("Hủy đợt kiểm kê? Không thay đổi tồn kho.")) return;
        await rpc("barcode.stocktake.cancel", { id: session.id });
        await getSession(session.id);
      } else if (a === "complete") {
        if (!session || !confirm("Xác nhận điều chỉnh tồn kho theo toàn bộ kết quả kiểm kê?")) return;
        await rpc("barcode.stocktake.complete", { id: session.id, revision, confirm: "COMPLETE" });
        await onRefresh();
        await getSession(session.id);
      } else if (a === "stock-pdf") {
        if (!session) throw Error("Chọn đợt");
        const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
        for (let i = 0; i < sessionItems.length; i += 30) {
          if (i) pdf.addPage();
          const c = document.createElement("canvas");
          c.width = 1e3;
          c.height = 1400;
          const x = c.getContext("2d");
          x.fillStyle = "#fff";
          x.fillRect(0, 0, 1e3, 1400);
          x.fillStyle = "#111";
          x.font = "bold 26px sans-serif";
          x.fillText("Kiểm kê: " + session.name, 30, 45, 940);
          x.font = "18px sans-serif";
          sessionItems.slice(i, i + 30).forEach((r, j) => x.fillText(r.sku + "  |  Hệ thống: " + r.current + "  |  Đếm: " + (r.counted ?? "—") + "  |  Lệch: " + (r.difference ?? "—"), 30, 85 + j * 40, 940));
          pdf.addImage(c.toDataURL("image/png"), "PNG", 5, 5, 200, 280);
        }
        await rpc("barcode.export", { kind: "stocktake", copies: sessionItems.length, base64: base64(new Uint8Array(pdf.output("arraybuffer"))) });
        return status("Đã lưu PDF Drive");
      } else if (a === "stock-report") {
        const csv = ["SKU,Hệ thống,Thực tế,Chênh lệch", ...sessionItems.map((x) => [JSON.stringify(String(x.sku).replace(/^[=+@-]/, "'" + x.sku[0])), x.system, x.counted ?? "", x.difference ?? ""].join(","))].join("\n");
        saveFile(new Blob(["\uFEFF" + csv], { type: "text/csv" }), "Storvex-kiem-ke.csv");
        return;
      } else if (a === "code-image") {
        const j = job(), c = document.createElement("canvas");
        if (j.barcode.type === "QR") await QRCode.toCanvas(c, j.barcode.value, { margin: 4, width: 400 });
        else JsBarcode(c, j.barcode.value, { format: { EAN13: "EAN13", EAN8: "EAN8", UPCA: "UPC" }[j.barcode.type] || "CODE128", margin: 20 });
        c.toBlob((blob) => saveFile(blob, "Storvex-code.png"));
        return;
      } else if (a === "logo") {
        const f = $("#bc-logo-file").files[0];
        if (!f || f.size > 2e5) throw Error("Logo tối đa 200 KB");
        const t = template(), r = await rpc("barcode.logo", { mime: f.type, base64: base64(new Uint8Array(await f.arrayBuffer())) });
        templateDraft = { ...t, logoId: r.row.id };
      } else if (a === "label-preview") {
        const j = job(), canvas = await labelCanvas(j.product, j.barcode, await withLogo(template()));
        $("#bc-label-preview").replaceChildren(canvas);
        return;
      } else if (a === "receipt-labels") {
        const code = prompt("Nhập số phiếu nhập");
        if (!code) return;
        const d = inv.documents.find((x) => x.kind === "IN" && x.code === code);
        if (!d) throw Error("Không tìm thấy phiếu");
        const jobs = d.lines.map((l) => {
          const r = allCodes().find((x) => x.productId === l.productId);
          if (!r) throw Error("Sản phẩm chưa có mã");
          return { product: products.get(l.productId), barcode: r, copies: l.quantity * l.ratio };
        });
        if (jobs.reduce((s, x) => s + x.copies, 0) > 500) throw Error("Tối đa 500 tem/lô");
        jobRows = jobs;
        templateDraft = template();
        draw();
        return;
      }
      if (a === "label-add") {
        const j = job();
        if (jobRows.reduce((s, x) => s + x.copies, 0) + j.copies > 500) throw Error("Tối đa 500 tem/lô");
        jobRows.push(j);
        templateDraft = template();
        draw();
        return;
      } else if (a === "label-clear") {
        jobRows = [];
        templateDraft = template();
        draw();
        return;
      } else if (a === "template-save") {
        const r = await rpc("barcode.template", template());
        selectedTemplate = r.row.id;
        templateDraft = null;
      } else if (a === "pdf" || a === "pdf-drive") {
        const t = template(), jobs = jobRows.length ? jobRows : [job()], pdf = await makeLabels(jobs, await withLogo(t));
        if (a === "pdf") pdf.save("Storvex-tem.pdf");
        else await rpc("barcode.export", { kind: "labels", copies: jobs.reduce((s, x) => s + x.copies, 0), base64: base64(new Uint8Array(pdf.output("arraybuffer"))) });
        return status("Đã tạo PDF");
      } else if (a === "flush") await flush();
      await load();
      draw();
      status("Đã lưu");
    } catch (e) {
      status(e.message);
    } finally {
      busy = false;
    }
  }
  async function open(opts = {}) {
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "barcode-dialog";
      document.body.append(dialog);
      dialog.addEventListener("close", () => {
        stop();
        flush().catch(() => {
        });
      });
      dialog.addEventListener("cancel", () => stop());
      dialog.addEventListener("click", async (ev) => {
        const b = ev.target.closest("button");
        if (!b) return;
        if (b.dataset.bcTab) {
          tab = b.dataset.bcTab;
          draw();
          return;
        }
        if (b.dataset.bc) {
          await act(b.dataset.bc);
          return;
        }
        try {
          if (b.dataset.bcRemove !== void 0) {
            lines.splice(Number(b.dataset.bcRemove), 1);
            persist();
            drawLines();
          }
          if (b.dataset.bcEdit) {
            const r = db.rows.find((x) => x.id === b.dataset.bcEdit);
            $("#bc-product").value = r.productId;
            $("#bc-unit").value = r.unitId;
            $("#bc-format").value = r.type;
            $("#bc-value").value = r.value;
            $("#bc-value").dataset.id = r.id;
            $("#bc-primary").checked = !!r.primary;
          }
          if (b.dataset.bcDisable && confirm("Ẩn mã này?")) {
            await rpc("barcode.disable", { id: b.dataset.bcDisable });
            await load();
            draw();
          }
          if (b.dataset.bcCount) {
            const el = Array.from(dialog.querySelectorAll("[data-bc-stock-qty]")).find((x) => x.dataset.bcStockQty === b.dataset.bcCount);
            await count(b.dataset.bcCount, el.value);
            drawStock();
          }
        } catch (e) {
          status(e.message);
        }
      });
      dialog.addEventListener("keydown", (ev) => {
        if (ev.target.id === "bc-input" && ["Enter", "Tab"].includes(ev.key) && ev.target.value) {
          ev.preventDefault();
          scan(ev.target.value, "hid");
          ev.target.value = "";
        }
      });
      dialog.addEventListener("input", (ev) => {
        if (ev.target.id === "bc-filter") {
          codeLimit = 200;
          drawCodes();
        }
        if (ev.target.id === "bc-stock-filter") {
          stockLimit = 200;
          stockRows();
        }
        if (ev.target.dataset.bcQty !== void 0) {
          const n = Number(ev.target.value);
          if (Number.isSafeInteger(n) && n > 0) {
            lines[Number(ev.target.dataset.bcQty)].quantity = n;
            persist();
          }
        }
      });
      dialog.addEventListener("change", (ev) => {
        if (ev.target.id === "bc-mode") {
          if (lines.length && scanMode !== ev.target.value && !confirm("Đổi nghiệp vụ sẽ xóa danh sách quét hiện tại?")) {
            ev.target.value = scanMode;
            return;
          }
          if (scanMode !== ev.target.value) lines = [];
          scanMode = ev.target.value;
          persist();
          draw();
        }
        if (ev.target.id === "bc-template") {
          selectedTemplate = ev.target.value;
          templateDraft = null;
          draw();
        }
      });
    }
    docTarget = opts.doc || null;
    tab = "scan";
    lines = [];
    restoreDraft();
    if (opts.mode && opts.mode !== scanMode) {
      scanMode = opts.mode;
      lines = [];
    }
    dialog.innerHTML = '<div class="dialog-head"><h2>Barcode & QR</h2>' + btn("Đóng", "close") + '</div><div class="dialog-body"><p data-bc-status>Đang tải danh mục mã…</p></div>';
    dialog.showModal();
    try {
      await load();
      draw();
      flush().catch(() => {
      });
    } catch (e) {
      status(e.message);
    }
  }
  return { open };
}
