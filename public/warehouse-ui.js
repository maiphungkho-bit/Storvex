import QRCode from "qrcode";
import { makeWorkbook } from "./excel.js";
import { jsPDF } from "jspdf";
const W = globalThis.StorvexWarehouse, C = globalThis.StorvexCore;
const e = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]), f = (x) => x == null ? "Chưa rõ" : Number(x).toLocaleString("vi-VN");
const btn = (n, a, id = "") => '<button type="button" class="secondary" data-wh="' + a + '" data-id="' + e(id) + '">' + n + "</button>";
const opts = (xs, val) => xs.map((x) => '<option value="' + e(x.id) + '" ' + (x.id === val ? "selected" : "") + ">" + e(x.code ? x.code + " — " + x.name : x.name) + "</option>").join("");
const download = (bytes, name, type) => {
  const u = URL.createObjectURL(new Blob([bytes], { type })), a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1e4);
};
export function createWarehouseCenter({ inventory, mutate, notify, saveReport }) {
  let reportLimit = 200;
  let tab = "overview", dialog, editing = null, transferEdit = null, query = "", busy = false;
  const $ = (s) => dialog.querySelector(s), status = (t) => $("#wh-status").textContent = t;
  function draw() {
    const d = inventory(), wh = d.warehouses || [], loc = d.locations || [], active = wh.filter((x) => x.active), ps = d.products.filter((x) => x.active);
    dialog.innerHTML = '<div class="dialog-head"><h2>Quản lý đa kho</h2>' + btn("Đóng", "close") + '</div><div class="dialog-body"><div class="actions wh-tabs">' + [["overview", "Tổng quan"], ["master", "Kho"], ["locations", "Vị trí"], ["transfers", "Chuyển kho"], ["limits", "Định mức"], ["reports", "Báo cáo"]].map(([k, n]) => '<button type="button" class="' + (tab === k ? "primary" : "secondary") + '" data-wh-tab="' + k + '">' + n + "</button>").join("") + '</div><p id="wh-status" role="status"></p><div id="wh-body"></div></div>';
    const b = $("#wh-body");
    if (tab === "overview") {
      const transit = W.inTransit(d), bs = Array.from(W.balances(d).values()), total = bs.reduce((s, x) => s + x.qty, 0), value = bs.some((x) => x.qty && x.unknown) ? null : bs.reduce((s, x) => s + x.value, 0);
      b.innerHTML = '<div class="metrics"><article class="metric"><span>Tại kho</span><strong>' + f(total) + '</strong></article><article class="metric"><span>Đang chuyển</span><strong>' + f(transit.qty) + '</strong></article><article class="metric"><span>Tổng giá trị (kể cả đang chuyển)</span><strong>' + f(value == null || transit.value == null ? null : value + transit.value) + "</strong></article></div>" + wh.map((w) => {
        const rows = bs.filter((x) => x.warehouseId === w.id), v = rows.some((x) => x.qty && x.unknown) ? null : rows.reduce((s, x) => s + x.value, 0), counts = /* @__PURE__ */ new Map();
        rows.forEach((x) => counts.set(x.productId, (counts.get(x.productId) || 0) + x.qty));
        return '<section class="panel pad"><h3>' + e(w.name) + "</h3><p>Tồn " + f(rows.reduce((s, x) => s + x.qty, 0)) + " · SKU có hàng " + Array.from(counts.values()).filter((q) => q > 0).length + " · Giá trị " + f(v) + "</p><p>" + w.active.toString().replace("true", "Hoạt động").replace("false", "Ngừng hoạt động") + "</p></section>";
      }).join("");
    }
    if (tab === "master") {
      const r = editing || {};
      b.innerHTML = '<div class="wh-grid"><label>Mã kho<input id="wh-code" value="' + e(r.code) + '"></label><label>Tên kho<input id="wh-name" value="' + e(r.name) + '"></label><label>Địa chỉ<input id="wh-address" value="' + e(r.address) + '"></label><label>Người phụ trách<input id="wh-manager" value="' + e(r.manager) + '"></label><label>Điện thoại<input id="wh-phone" value="' + e(r.phone) + '"></label><label><input type="checkbox" id="wh-active" ' + (r.active !== false ? "checked" : "") + '> Hoạt động</label></div><div class="actions">' + btn("Lưu kho", "save-warehouse") + btn("Tạo mới", "reset") + "</div>" + wh.map((w) => '<div class="wh-row"><span><strong>' + e(w.code) + " · " + e(w.name) + "</strong><small>" + e(w.address) + " " + (w.isDefault ? "· Mặc định" : "") + "</small></span>" + btn("Sửa", "edit-warehouse", w.id) + btn("QR", "qr-wh", w.id) + "</div>").join("");
    }
    if (tab === "locations") {
      const r = editing || {}, w = r.warehouseId || active[0]?.id;
      b.innerHTML = '<div class="wh-grid"><label>Kho<select id="wh-location-warehouse">' + opts(active, w) + '</select></label><label>Mã vị trí<input id="wh-code" value="' + e(r.code) + '"></label><label>Tên vị trí<input id="wh-name" value="' + e(r.name) + '"></label><label>Loại<select id="wh-type">' + ["AREA", "AISLE", "RACK", "LEVEL", "BIN"].map((x) => "<option " + (x === r.type ? "selected" : "") + ">" + x + "</option>").join("") + '</select></label><label>Vị trí cha<select id="wh-parent"><option value="">Không</option>' + opts(loc.filter((x) => x.warehouseId === w && x.active && x.id !== r.id), r.parentId) + '</select></label><label><input type="checkbox" id="wh-active" ' + (r.active !== false ? "checked" : "") + '> Hoạt động</label></div><div class="actions">' + btn("Lưu vị trí", "save-location") + btn("Tạo mới", "reset") + "</div>" + loc.map((l) => '<div class="wh-row"><span><strong>' + e(wh.find((w2) => w2.id === l.warehouseId)?.code) + " / " + e(l.code) + " · " + e(l.name) + "</strong><small>" + e(l.type) + " " + (l.active ? "" : "· Ngừng sử dụng") + "</small></span>" + btn("Sửa", "edit-location", l.id) + btn("QR", "qr-loc", l.id) + "</div>").join("");
    }
    if (tab === "transfers") {
      const t = transferEdit || {}, source = t.source || active[0]?.id, dest = t.destination || active[1]?.id || source;
      b.innerHTML = '<div class="wh-grid"><label>Kho nguồn<select id="wh-source">' + opts(active, source) + '</select></label><label>Kho đích<select id="wh-destination">' + opts(active, dest) + '</select></label></div><label>Ghi chú<input id="wh-note" value="' + e(t.note) + '"></label><div id="wh-lines"></div><div class="actions">' + btn("Thêm dòng", "add-line") + btn("Lưu nháp", "transfer-save") + btn("Tạo mới", "reset") + "</div><h3>Danh sách chuyển kho</h3>" + d.transfers.slice().reverse().map((t2) => '<section class="panel pad"><strong>' + e(t2.code) + " · " + e(t2.status) + "</strong><p>" + e(wh.find((w) => w.id === t2.source)?.name) + " → " + e(wh.find((w) => w.id === t2.destination)?.name) + "</p><p>Đang chuyển: " + W.pending(t2) + "</p>" + (t2.status === "DRAFT" ? btn("Sửa", "edit-transfer", t2.id) + btn("Xác nhận", "confirm", t2.id) + btn("Hủy", "cancel", t2.id) : t2.status === "CONFIRMED" ? btn("Xuất chuyển", "dispatch", t2.id) + btn("Hủy", "cancel", t2.id) : ["IN_TRANSIT", "PARTIAL", "DISCREPANCY"].includes(t2.status) ? btn("Nhận hàng", "receive", t2.id) + btn("Ghi nhận chênh lệch", "discrepancy", t2.id) + btn("Hoàn hàng còn lại", "return", t2.id) + btn("Xử lý thất thoát còn lại", "loss", t2.id) : "") + btn("Chi tiết", "detail", t2.id) + "</section>").join("");
      for (const x of t.items || [{}]) addLine(x);
    }
    if (tab === "limits") {
      b.innerHTML = '<div class="wh-grid"><label>Kho<select id="wh-limit-warehouse">' + opts(active) + '</select></label><label>Sản phẩm<select id="wh-product">' + opts(ps.map((x) => ({ ...x, code: x.sku }))) + '</select></label><label>Tối thiểu<input id="wh-min" type="number" min="0" value="0"></label><label>Tối đa<input id="wh-max" type="number" min="0" value="0"></label></div>' + btn("Lưu định mức", "limit") + d.warehouseLimits.map((l) => {
        const q = C.stock(W.scope(d, l.warehouseId), l.productId);
        return '<div class="wh-row"><span>' + e(wh.find((w) => w.id === l.warehouseId)?.name) + " · " + e(ps.find((p) => p.id === l.productId)?.sku) + " · " + q + " / " + l.min + "–" + l.max + "</span><strong>" + (q < l.min ? "Thiếu" : l.max && q > l.max ? "Vượt" : "Đủ") + "</strong></div>";
      }).join("");
    }
    if (tab === "reports") {
      b.innerHTML = '<label>Kho<select id="wh-report"><option value="">Toàn hệ thống</option>' + opts(wh) + '</select></label><label>Tìm SKU / tên<input id="wh-search" value="' + e(query) + '"></label><div class="actions">' + btn("Excel tồn kho", "xlsx") + btn("PDF tồn kho", "pdf") + btn("Lưu PDF Drive", "pdf-drive") + btn("Excel chuyển kho", "transfer-xlsx") + '</div><div id="wh-report-rows"></div>';
      report();
    }
    function addLine(x = {}) {
      const w = $("#wh-source").value, v = $("#wh-destination").value, div = document.createElement("div");
      div.className = "wh-line wh-grid";
      div.innerHTML = '<label>Sản phẩm<select data-field="productId">' + opts(ps.map((x2) => ({ ...x2, code: x2.sku })), x.productId) + '</select></label><label>Vị trí xuất<select data-field="from">' + opts(loc.filter((l) => l.warehouseId === w && l.active), x.from) + '</select></label><label>Vị trí nhận<select data-field="to">' + opts(loc.filter((l) => l.warehouseId === v && l.active), x.to) + '</select></label><label>SL cơ sở<input data-field="quantity" min="1" type="number" value="' + (x.quantity || 1) + '"></label>' + btn("Xóa dòng", "remove-line");
      $("#wh-lines").append(div);
    }
    dialog._addLine = addLine;
  }
  function reportRows() {
    const d = inventory(), w = $("#wh-report").value, q = query.toLowerCase(), p = new Map(d.products.map((x) => [x.id, x])), wh = new Map(d.warehouses.map((x) => [x.id, x])), loc = new Map(d.locations.map((x) => [x.id, x]));
    return Array.from(W.balances(d).values()).filter((x) => (!w || x.warehouseId === w) && (p.get(x.productId)?.sku + " " + p.get(x.productId)?.name).toLowerCase().includes(q)).map((x) => [wh.get(x.warehouseId)?.name, loc.get(x.locationId)?.code, p.get(x.productId)?.sku, p.get(x.productId)?.name, x.qty, x.unknown ? "Chưa rõ" : x.value]);
  }
  function report() {
    $("#wh-report-rows").innerHTML = reportRows().slice(0, reportLimit).map((x) => '<div class="wh-row"><span>' + e(x[0]) + " / " + e(x[1]) + " · " + e(x[2]) + "<small>" + e(x[3]) + "</small></span><strong>" + f(x[4]) + "</strong></div>").join("") || "<p>Chưa có tồn kho.</p>";
    if (reportRows().length > reportLimit) $("#wh-report-rows").insertAdjacentHTML("beforeend", btn("Tải thêm 200 vị trí", "more-reports"));
  }
  async function act(a, id, b) {
    if (a === "more-reports") {
      reportLimit += 200;
      report();
      return;
    }
    if (a === "close") {
      dialog.close();
      return;
    }
    if (busy) return;
    busy = true;
    try {
      const d = inventory(), v = (s) => $(s)?.value || "", checked = (s) => $(s).checked, t = d.transfers.find((x) => x.id === id);
      let cmd, args;
      if (a === "reset") {
        editing = null;
        transferEdit = null;
        draw();
        return;
      }
      if (a === "edit-warehouse" || a === "edit-location") {
        editing = (a === "edit-warehouse" ? d.warehouses : d.locations).find((x) => x.id === id);
        draw();
        return;
      }
      if (a === "qr-wh" || a === "qr-loc") {
        const c = document.createElement("canvas");
        await QRCode.toCanvas(c, (a === "qr-wh" ? "SVWH:" : "SVLOC:") + id, { width: 260, margin: 4 });
        const out = document.createElement("div");
        out.className = "pad";
        out.append(c);
        const button = document.createElement("button");
        button.textContent = "Tải QR PNG";
        button.onclick = () => c.toBlob((blob) => download(blob, "Storvex-QR.png", "image/png"));
        out.append(button);
        $("#wh-body").prepend(out);
        return;
      }
      if (a === "save-warehouse") {
        cmd = "warehouse.save";
        args = { id: editing?.id, code: v("#wh-code"), name: v("#wh-name"), address: v("#wh-address"), manager: v("#wh-manager"), phone: v("#wh-phone"), active: checked("#wh-active") };
      }
      if (a === "save-location") {
        cmd = "warehouse.location";
        args = { id: editing?.id, warehouseId: v("#wh-location-warehouse"), code: v("#wh-code"), name: v("#wh-name"), type: v("#wh-type"), parentId: v("#wh-parent"), active: checked("#wh-active") };
      }
      if (a === "limit") {
        cmd = "warehouse.limit";
        args = { warehouseId: v("#wh-limit-warehouse"), productId: v("#wh-product"), min: Number(v("#wh-min")), max: Number(v("#wh-max")) };
      }
      if (a === "add-line") {
        dialog._addLine({});
        return;
      }
      if (a === "remove-line") {
        b.closest(".wh-line").remove();
        return;
      }
      if (a === "edit-transfer") {
        transferEdit = t;
        draw();
        return;
      }
      if (a === "transfer-save") {
        cmd = "warehouse.transfer.save";
        args = { id: transferEdit?.id, source: v("#wh-source"), destination: v("#wh-destination"), note: v("#wh-note"), items: [...dialog.querySelectorAll(".wh-line")].map((r) => Object.fromEntries([...r.querySelectorAll("[data-field]")].map((x) => [x.dataset.field, x.value]))) };
      }
      if (["confirm", "dispatch", "cancel", "discrepancy", "return", "loss"].includes(a)) {
        if (!confirm("Xác nhận thao tác " + a + " cho " + t.code + "?")) return;
        cmd = "warehouse.transfer." + a;
        args = { id, ...["discrepancy", "return", "loss"].includes(a) ? { reason: prompt("Lý do chênh lệch") || "" } : {} };
      }
      if (a === "receive") {
        const items = [];
        for (const x of t.items) {
          const remain = x.dispatched - x.received - (x.returned || 0) - (x.lost || 0);
          if (!remain) continue;
          const raw = prompt("Nhận " + (d.products.find((p) => p.id === x.productId)?.name || "") + " (còn " + remain + ")", String(remain));
          if (raw === null) return;
          const q = Number(raw);
          if (q) items.push({ id: x.id, quantity: q });
        }
        cmd = "warehouse.transfer.receive";
        args = { id, items };
      }
      if (a === "detail") {
        status(t.code + " · " + t.items.map((x) => (d.products.find((p) => p.id === x.productId)?.sku || "") + " : " + x.quantity + " / xuất " + x.dispatched + " / nhận " + x.received).join(" | "));
        return;
      }
      if (a === "xlsx" || a === "transfer-xlsx") {
        const rows = a === "xlsx" ? reportRows() : d.transfers.flatMap((t2) => t2.items.map((x) => [t2.code, t2.status, t2.source, t2.destination, x.productId, x.quantity, x.dispatched, x.received]));
        download(makeWorkbook(a === "xlsx" ? ["Kho", "Vị trí", "SKU", "Tên", "Tồn", "Giá trị"] : ["Phiếu", "Trạng thái", "Nguồn", "Đích", "Sản phẩm", "Yêu cầu", "Xuất", "Nhận"], rows), "Storvex-warehouse.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        return;
      }
      if (a === "pdf" || a === "pdf-drive") {
        const rows = reportRows(), pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
        for (let i = 0; i < Math.max(1, rows.length); i += 30) {
          if (i) pdf.addPage();
          const c = document.createElement("canvas");
          c.width = 1e3;
          c.height = 1400;
          const x = c.getContext("2d");
          x.fillStyle = "#fff";
          x.fillRect(0, 0, 1e3, 1400);
          x.fillStyle = "#111";
          x.font = "bold 28px sans-serif";
          x.fillText("Báo cáo tồn kho", 25, 45);
          x.font = "18px sans-serif";
          rows.slice(i, i + 30).forEach((r, j) => x.fillText(r.join(" | "), 25, 90 + j * 40, 950));
          pdf.addImage(c.toDataURL("image/png"), "PNG", 5, 5, 200, 280);
        }
        if (a === "pdf") pdf.save("Storvex-warehouse.pdf");
        else {
          await saveReport(new Uint8Array(pdf.output("arraybuffer")), rows.length);
          status("Đã lưu PDF Drive");
        }
        return;
      }
      if (cmd) {
        await mutate(cmd, args);
        editing = null;
        transferEdit = null;
        draw();
        status("Đã lưu");
      }
    } catch (err) {
      status(err.message);
      notify(err.message, true);
    } finally {
      busy = false;
    }
  }
  function open() {
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "warehouse-dialog";
      document.body.append(dialog);
      dialog.addEventListener("click", (ev) => {
        const b = ev.target.closest("button");
        if (!b) return;
        if (b.dataset.whTab) {
          tab = b.dataset.whTab;
          editing = null;
          transferEdit = null;
          draw();
        } else if (b.dataset.wh) act(b.dataset.wh, b.dataset.id, b);
      });
      dialog.addEventListener("change", (ev) => {
        if (ev.target.id === "wh-report") report();
        if (ev.target.id === "wh-location-warehouse") {
          editing = { warehouseId: ev.target.value };
          draw();
        }
        if (["wh-source", "wh-destination"].includes(ev.target.id)) {
          transferEdit = { ...transferEdit, source: $("#wh-source").value, destination: $("#wh-destination").value, items: [] };
          draw();
        }
      });
      dialog.addEventListener("input", (ev) => {
        if (ev.target.id === "wh-search") {
          query = ev.target.value;
          report();
        }
      });
    }
    draw();
    dialog.showModal();
  }
  return { open };
}
