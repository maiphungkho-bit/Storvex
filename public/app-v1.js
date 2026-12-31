import { attachInventoryUX } from "./inventory-ux.js";
import {createAutomation} from "./automation-ui.js";
import {createAdvanced} from "./advanced-ui.js";
import { createWorkspace } from "./workspace-ui.js";
import { createSecurityCenter, attachPermissionHints, currentCan } from "./security-ui.js";
import "./core.js";
import "./warehouse-core.js";
import { createWarehouseCenter } from "./warehouse-ui.js";
import { createBarcodeCenter } from "./barcode-ui.js";
import { makeWorkbook, parseWorkbook } from "./excel.js";
const W = globalThis.StorvexWarehouse, Core = globalThis.StorvexCore, $ = (s) => document.querySelector(s), esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const dayVN = (x) => x ? new Date(new Date(x).getTime() + 7 * 36e5).toISOString().slice(0, 10) : "";
const fmt = (n) => n == null ? "Chưa xác định" : new Intl.NumberFormat("vi-VN").format(n), date = (s) => s ? new Date(s).toLocaleString("vi-VN") : "—";
const store = "storvex-demo-v1";
let state = { warehouseLocation: localStorage.getItem("storvex-selected-location") || "", warehouse: localStorage.getItem("storvex-selected-warehouse") || "", mode: "demo", configured: true, auth: false, data: null, page: new URLSearchParams(location.search).has("notification")?"automation":"dashboard", theme: localStorage.getItem("storvex-theme") || "light", query: "", filter: "all", from: "", to: "", ledgerProduct: "", pending: JSON.parse(sessionStorage.getItem("storvex-pending") || "null"), busy: false, menu: false };
document.documentElement.dataset.theme = state.theme;
const menu = [["advanced","Kho nâng cao"],["automation", "Tự động hóa & thông báo"], ["analytics", "Phân tích & báo cáo"], ["commerce-purchase", "Mua hàng"], ["commerce-sale", "Bán hàng"], ["commerce-pos", "Bán nhanh POS"], ["commerce-payments", "Thanh toán & công nợ"], ["commerce-prices", "Bảng giá & đối tác"], ["commerce-reports", "Báo cáo kinh doanh"], ["dashboard", "Tổng quan"], ["warehouses", "Quản lý đa kho"], ["barcode", "Barcode & QR"], ["products", "Hàng hóa"], ["categories", "Danh mục"], ["units", "Đơn vị tính"], ["suppliers", "Nhà cung cấp"], ["customers", "Khách hàng"], ["receipts", "Nhập kho"], ["issues", "Xuất kho"], ["stock", "Tồn kho"], ["ledger", "Thẻ kho"], ["reports", "Báo cáo"], ["alerts", "Cảnh báo"], ["audit", "Nhật ký"], ["settings", "Cấu hình"]];
const vn = { IN: "Nhập", OUT: "Xuất", DRAFT: "Bản nháp", POSTED: "Đã xác nhận", CANCELLED: "Đã hủy" };
function clearLiveDialogs(keepSecurity = false) {
  for (const dialog of document.querySelectorAll("dialog")) {
    if (keepSecurity && dialog.id === "security-dialog") continue;
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
  }
}
function notify(t, bad = false) {
  const el = $("#toast");
  el.textContent = t;
  el.className = bad ? "show error" : "show";
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => el.className = "", 5e3);
}
async function api(action2, body) {
  const r = await fetch("/api/index?action=" + encodeURIComponent(action2), body === void 0 ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" }), j = await r.json();
  if (!r.ok || j.ok === false) {
    const e = Error(j.error || "Lỗi kết nối");
    e.status = r.status;
    throw e;
  }
  if(j.warnings?.length)notify(j.warnings.join("; "),true);
  if (j.user) globalThis.StorvexIdentity = j;
  if (j.data?.access) globalThis.StorvexIdentity = { ...globalThis.StorvexIdentity, ...j.data.access };
  return j;
}
function demo() {
  let d = localStorage.getItem(store);
  if (d) {
    const parsed = W.migrate(JSON.parse(d));
    localStorage.setItem(store, JSON.stringify(parsed));
    return parsed;
  }
  const old = localStorage.getItem("storvex-demo-v010");
  const v = W.migrate(old ? Core.migrate(JSON.parse(old)) : Core.blank());
  localStorage.setItem(store, JSON.stringify(v));
  return v;
}
async function liveLoad() {
  if (state.pending && sessionStorage.getItem("storvex-pending-user") !== globalThis.StorvexIdentity?.user?.id) {
    state.pending = null;
    sessionStorage.removeItem("storvex-pending");
  }
  let d = (await api("list", {})).data;
  if (!d.warehouseSchema) d = (await api("execute", { command: "warehouse.setup", data: {}, requestId: crypto.randomUUID() })).data;
  return d;
}
async function start() {
  try {
    const s = await api("status");
    state.mode = s.mode;
    state.configured = s.configured;
    state.auth = s.authenticated;
    if (state.mode === "demo") {
      state.auth = true;
      globalThis.StorvexIdentity = null;
      state.data = demo();
    } else if (state.auth && !s.user?.mustChange) {
      state.data = await liveLoad();
      await syncPreferences(false);
    }
    render();
  } catch (e) {
    document.querySelector("#app").innerHTML = `<div class="gate"><h1>Lỗi khởi tạo</h1><p>${esc(e.message)}</p><button data-act="retry">Thử lại</button></div>`;
  }
}
const btn = (t, a, cl = "primary") => `<button type="button" class="${cl}" data-act="${a}">${t}</button>`;
const tag = (s) => `<span class="tag ${s === "POSTED" ? "good" : s === "CANCELLED" ? "danger" : "warn"}">${esc(vn[s] || s)}</span>`;
function base() {
  if (!state.configured) return `<div class="gate"><h1>Storvex chưa cấu hình</h1><p>Kiểm tra biến môi trường trên Vercel.</p>${btn("Thử lại", "retry")}</div>`;
  return `<div class="gate"><img src="/icon.svg" width="60" alt=""><h1>Storvex V1.8.0</h1><p>Đăng nhập tài khoản kho</p><form id="login"><label>Tài khoản<input name="username" value="admin" autocomplete="username" required></label><label>Mật khẩu<input name="password" type="password" autocomplete="current-password" required></label><label>Mã MFA (nếu đã bật)<input name="code" inputmode="numeric" autocomplete="one-time-code"></label><details><summary>Dùng mã khôi phục</summary><label>Mã khôi phục<input name="recoveryCode" autocomplete="off"></label></details><button class="primary">Đăng nhập</button></form></div>`;
}
function selectedWarehouse() {
  return state.data?.warehouses?.find((x) => x.id === state.warehouse)?.id || "";
}
function selectedLocation() {
  return state.data?.locations?.find((l) => l.id === state.warehouseLocation && l.warehouseId === selectedWarehouse())?.id || "";
}
function scopedData() {
  const w = selectedWarehouse();
  if (!w) return state.data;
  const d = W.scope(state.data, w, selectedLocation()), m = new Map((d.warehouseLimits || []).filter((x) => x.warehouseId === w).map((x) => [x.productId, x]));
  return { ...d, products: d.products.map((p) => ({ ...p, min: m.get(p.id)?.min ?? p.min, max: m.get(p.id)?.max ?? p.max })) };
}
function scopedView() {
  const full = state.data;
  try {
    state.data = scopedData();
    return view();
  } finally {
    state.data = full;
  }
}
function render() {
  if(!state.data||state.page!=="advanced")advanced.stop();
  if (state.mode === "live" && state.auth && state.data && globalThis.StorvexIdentity?.user) {
    const resource = (p) => p.startsWith("commerce-") ? "commercial" : p === "analytics" ? "reports" : ["dashboard", "stock", "ledger", "advanced"].includes(p) ? "inventory" : p;
    const allowed = menu.filter(([p]) => p === "automation" || currentCan(resource(p), "read"));
    if(state.page.startsWith("automation-"))allowed.push([state.page]);
    if (!allowed.some(([p]) => p === state.page)) state.page = allowed[0]?.[0] || "access-empty";
  }
  if (state.auth && globalThis.StorvexIdentity?.user?.mustChange) {
    $("#app").innerHTML = '<div class="gate"><h1>Đổi mật khẩu tạm</h1><p>Cần đổi mật khẩu để bắt đầu sử dụng Storvex.</p><button class="primary" data-act="account-open">Đổi mật khẩu</button><button data-act="logout">Đăng xuất</button></div>';
    return;
  }
  if (!state.auth) {
    $("#app").innerHTML = base();
    return;
  }
  if (!state.data) {
    $("#app").innerHTML = '<div class="gate">Đang tải dữ liệu…</div>';
    return;
  }
  $("#app").innerHTML = `<div class="shell"><aside class="sidebar ${state.menu ? "open" : ""}"><div class="brand"><img src="/icon.svg" width="42" alt=""><div><b>STORVEX</b><small>SMART INVENTORY</small></div></div><div class="workspace"><span class="workspace-icon">S</span><div><b>Kho làm việc</b><select id="warehouse-select" aria-label="Kho làm việc"><option value="">Tất cả kho</option>${(state.data.warehouses || []).map((w) => `<option value="${esc(w.id)}" ${selectedWarehouse() === w.id ? "selected" : ""}>${esc(w.name)}</option>`).join("")}</select>${selectedWarehouse() ? `<select id="warehouse-location-select" aria-label="Vị trí làm việc"><option value="">Mọi vị trí</option>${state.data.locations.filter((l) => l.warehouseId === selectedWarehouse()).map((l) => `<option value="${esc(l.id)}" ${selectedLocation() === l.id ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select>` : ""}</div></div><span class="nav-label">QUẢN LÝ KHO</span><nav>${menu.map(([p, n]) => `<button class="nav-item ${state.page === p ? "active" : ""}" data-page="${p}">${esc(n)}</button>`).join("")}</nav><div class="sidebar-bottom">Storvex V1.8.0<br><small>© 2026 HuyVo</small></div></aside>${state.menu ? '<button class="overlay" data-act="menu" aria-label="Đóng menu"></button>' : ""}<div class="main"><header class="topbar"><div class="top-left"><button class="icon-btn mobile" data-act="menu" aria-label="Menu">☰</button><b>Storvex / ${menu.find((m) => m[0] === state.page)?.[1]}</b></div><div class="top-right"><button type="button" class="icon-btn" data-act="automation-open" aria-label="Thông báo">🔔<span data-unread></span></button><button type="button" class="secondary" data-act="account-open">Tài khoản & quyền</button><span class="mode ${state.mode}">${state.mode === "demo" ? "Demo" : "Live"}</span><button class="icon-btn" data-act="search" title="Tìm kiếm" aria-label="Tìm kiếm">⌕</button><button class="icon-btn" data-act="theme" title="Đổi giao diện" aria-label="Đổi giao diện">◐</button><button class="icon-btn" data-act="refresh" title="Làm mới">↻</button>${state.mode === "live" ? '<button class="icon-btn" data-act="logout" title="Đăng xuất">⇥</button>' : ""}</div></header><main class="content">${state.mode === "demo" ? '<div class="notice">Chế độ demo · Dữ liệu chỉ lưu trên trình duyệt này.</div>' : ""}${state.pending ? `<div class="notice pending">Giao dịch chưa rõ trạng thái. ${btn("Thử lại cùng mã", "resume", "secondary")}</div>` : ""}${scopedView()}</main></div></div>`;
  if ($("#advanced-root")) advanced.mount($("#advanced-root"));
  if ($("#automation-root")) automation.mount($("#automation-root"),state.page.startsWith("automation-")?state.page.slice(11):"inbox");
  if ($("#workspace-root")) workspace.mount($("#workspace-root"), state.page,state.notificationTarget);
  state.notificationTarget=null;
}
function header(title, subtitle, buttons = "") {
  return `<div class="welcome"><div><span class="eyebrow">STORVEX / INVENTORY</span><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><div class="actions">${buttons}</div></div>`;
}
const tableOffsets = /* @__PURE__ */ new Map();
function table(head, rows) {
  const key = state.page + "|" + head.join("|"), offset = Math.min(tableOffsets.get(key) || 0, Math.max(0, Math.floor((rows.length - 1) / 100) * 100)), page = rows.slice(offset, offset + 100), encoded = encodeURIComponent(key);
  return rows.length ? `<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${page.map((r) => `<tr>${r.map((c, i) => `<td data-label="${esc(head[i])}">${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${rows.length > 100 ? `<div class="pager">${btn("Trước", "table-prev-" + encoded, "secondary")}<span>${offset + 1}–${Math.min(offset + 100, rows.length)} / ${rows.length}</span>${btn("Sau", "table-next-" + encoded, "secondary")}</div>` : ""}` : '<div class="empty">Chưa có dữ liệu phù hợp.</div>';
}
const valueIndexes = /* @__PURE__ */ new WeakMap();
function indexedValues(d) {
  let index = valueIndexes.get(d);
  if (index) return index;
  index = /* @__PURE__ */ new Map();
  for (const l of d.ledger) {
    const x = index.get(l.productId) || { quantity: 0, value: 0, unknown: false };
    x.quantity += l.quantity;
    if (l.unknownCost || l.totalCost === null) x.unknown = true;
    else x.value += l.totalCost || 0;
    index.set(l.productId, x);
  }
  valueIndexes.set(d, index);
  return index;
}
const product = (id) => state.data.products.find((p) => p.id === id), label = (kind, id) => state.data[kind].find((p) => p.id === id)?.name || "—", pstock = (p) => indexedValues(state.data).get(p.id)?.quantity || 0, pval = (p) => {
  const x = indexedValues(state.data).get(p.id) || { quantity: 0, value: 0, unknown: false };
  return { ...x, value: x.unknown ? null : x.value, average: x.unknown || x.quantity <= 0 ? null : Math.round(x.value / x.quantity) };
};
function filterRows(rows, fn) {
  const q = state.query.toLocaleLowerCase("vi");
  return rows.filter((x) => fn(x).toLocaleLowerCase("vi").includes(q));
}
function tools() {
  return `<div class="toolbar"><input id="query" type="search" aria-label="Tìm kiếm" placeholder="Tìm kiếm tên, mã..." value="${esc(state.query)}"><button class="secondary" data-act="export">Xuất Excel</button></div>`;
}
function dashboard() {
  const d = state.data, low = d.products.filter((p) => p.active && pstock(p) <= p.min), total = d.products.filter((p) => p.active).length, posted = d.documents.filter((x) => x.status === "POSTED"), known = d.products.reduce((s, p) => s + (pval(p).value || 0), 0), unknown = d.products.some((p) => pval(p).unknown);
  return header("Tổng quan kho", "Theo dõi hàng hóa và biến động tại một nơi.", btn("Quét mã", "barcode-open") + btn("Tạo phiếu nhập", "new-IN") + btn("Tạo phiếu xuất", "new-OUT", "secondary")) + `<div class="metrics">${[["Hàng hóa", total], ["Phiếu nhập", posted.filter((x) => x.kind === "IN").length], ["Phiếu xuất", posted.filter((x) => x.kind === "OUT").length], ["Cảnh báo tồn", low.length]].map(([n, v]) => `<article class="metric"><span>${n}</span><strong>${fmt(v)}</strong><small>Kho mặc định</small></article>`).join("")}</div><div class="dashboard-grid"><section class="panel"><div class="panel-head"><h2>Giá trị tồn kho</h2></div><div class="pad"><strong class="huge">${unknown ? "Chưa xác định" : fmt(known) + " ₫"}</strong><p>${unknown ? "Có giao dịch từ V0.1.0 chưa có đơn giá; cần định giá trước khi tin cậy báo cáo giá trị." : "Giá vốn bình quân sau giao dịch."}</p></div></section><section class="panel"><div class="panel-head"><h2>Sản phẩm cần bổ sung</h2></div>${table(["Sản phẩm", "SKU", "Tồn"], low.slice(0, 6).map((p) => [esc(p.name), esc(p.sku), fmt(pstock(p))]))}</section></div><section class="panel"><div class="panel-head"><h2>Hoạt động gần đây</h2></div>${docTable(d.documents.slice(-8).reverse())}</section>`;
}
function master(kind) {
  const title = { products: "Hàng hóa", categories: "Danh mục hàng hóa", units: "Đơn vị tính", suppliers: "Nhà cung cấp", customers: "Khách hàng" }[kind], rows = filterRows(state.data[kind], (r) => JSON.stringify(r));
  let heads, renderRow;
  if (kind === "products") {
    heads = ["Mã", "Tên sản phẩm", "Danh mục", "ĐVT", "Tồn", "Giá trị", "Trạng thái", ""];
    renderRow = (x) => [esc(x.sku), `<img class="product-thumb" src="/icon.svg" data-product-thumb="${esc(x.id)}" loading="lazy" alt=""> <button type="button" class="link-button" data-act="view-product-${esc(x.id)}">${esc(x.name)}</button>`, esc(label("categories", x.categoryId)), esc(x.legacyUnit || label("units", x.unitId)), fmt(pstock(x)), pval(x).unknown ? "Chưa rõ" : fmt(pval(x).value) + " ₫", x.active ? "Đang dùng" : "Đã ẩn", btn("Sửa", "edit-" + kind + "-" + x.id, "tiny")];
  } else {
    heads = ["Mã / ID", "Tên", "Chi tiết", "Trạng thái", ""];
    renderRow = (x) => [esc(x.code || x.id), esc(x.name), kind === "units" ? "×" + fmt(x.ratio) : esc(x.address || label("categories", x.parentId)), x.active ? "Đang dùng" : "Đã ẩn", btn("Sửa", "edit-" + kind + "-" + x.id, "tiny")];
  }
  heads = ["Chọn", ...heads];
  const renderOriginal = renderRow;
  renderRow = (x) => [`<input type="checkbox" data-master-select="${esc(kind)}" value="${esc(x.id)}" aria-label="Chọn ${esc(x.name)}">`, ...renderOriginal(x)];
  return header(title, "Quản lý thông tin và trạng thái dữ liệu.", btn("+ Thêm mới", "new-" + kind)) + `<section class="panel">${tools()}<div class="actions pad">${btn("Ẩn các mục đã chọn", "bulk-hide-" + kind, "secondary")}${btn("Hiện các mục đã chọn", "bulk-show-" + kind, "secondary")}</div>${table(heads, rows.map(renderRow))}</section>`;
}
function docTable(docs2) {
  return table(["Số phiếu", "Ngày", "Kho", "Loại", "Đối tác", "Giá trị", "Trạng thái", "Thao tác"], docs2.map((doc) => [esc(doc.code), date(doc.postedAt || doc.createdAt), esc(state.data.warehouses?.find((w) => w.id === doc.warehouseId)?.name || "Kho mặc định"), vn[doc.kind], esc(label(doc.kind === "IN" ? "suppliers" : "customers", doc.partnerId)), doc.lines.some((l) => l.unitPrice === null) ? "Chưa rõ" : fmt(doc.lines.reduce((s, l) => s + l.quantity * l.ratio * l.unitPrice, 0)) + " ₫", tag(doc.status), `<button class="tiny" data-act="view-${esc(doc.id)}">Xem phiếu</button>`]));
}
function docs(kind) {
  const list = filterRows(state.data.documents.filter((x) => x.kind === kind), (x) => JSON.stringify(x)).reverse();
  return header(kind === "IN" ? "Phiếu nhập kho" : "Phiếu xuất kho", "Phiếu nháp không ảnh hưởng tồn. Xác nhận để cập nhật tồn.", btn("+ Tạo phiếu", "new-" + kind)) + `<section class="panel">${tools()}${docTable(list)}</section>`;
}
function stock() {
  const ps = filterRows(state.data.products, (x) => x.sku + " " + x.name).filter((p) => p.active), sum = ps.reduce((s, p) => s + pstock(p), 0);
  return header("Tồn kho", "Tồn kho tính trực tiếp từ sổ giao dịch.", "") + `<section class="panel"><div class="pad"><strong>${fmt(sum)}</strong> đơn vị cơ sở · ${fmt(ps.length)} SKU</div>${tools()}${table(["SKU", "Sản phẩm", "Tồn", "Tối thiểu", "Tối đa", "Giá trị", "Trạng thái"], ps.map((p) => [esc(p.sku), esc(p.name), fmt(pstock(p)), fmt(p.min), p.max ? fmt(p.max) : "—", pval(p).unknown ? "Chưa rõ" : fmt(pval(p).value) + " ₫", pstock(p) === 0 ? "Hết hàng" : pstock(p) <= p.min ? "Sắp hết" : p.max && pstock(p) > p.max ? "Vượt mức" : "Đủ hàng"]))}</section>`;
}
function periodControls(productSelect = false) {
  return `<div class="toolbar"><label>Từ ngày <input type="date" id="period-from" value="${esc(state.from)}"></label><label>Đến ngày <input type="date" id="period-to" value="${esc(state.to)}"></label>${productSelect ? `<select id="ledger-product" aria-label="Sản phẩm"><option value="">Tất cả sản phẩm</option>${state.data.products.map((p) => `<option value="${esc(p.id)}" ${state.ledgerProduct === p.id ? "selected" : ""}>${esc(p.sku)} — ${esc(p.name)}</option>`).join("")}</select>` : ""}</div>`;
}
function inPeriod(l) {
  const day = dayVN(l.createdAt);
  return (!state.from || day >= state.from) && (!state.to || day <= state.to);
}
function reportRows() {
  return state.data.products.map((p) => {
    const ls = state.data.ledger.filter((l) => l.productId === p.id), opening = ls.filter((l) => state.from && dayVN(l.createdAt) < state.from).reduce((s, l) => s + l.quantity, 0), filtered = ls.filter(inPeriod), ins = filtered.filter((l) => l.quantity > 0).reduce((s, l) => s + l.quantity, 0), outs = -filtered.filter((l) => l.quantity < 0).reduce((s, l) => s + l.quantity, 0), closing = state.to ? ls.filter((l) => dayVN(l.createdAt) <= state.to).reduce((s, l) => s + l.quantity, 0) : pstock(p);
    return { p, opening, ins, outs, closing, value: state.to ? "—" : pval(p).unknown ? "Chưa rõ" : fmt(pval(p).value) + " ₫" };
  });
}
function ledger() {
  const q = state.query.toLocaleLowerCase("vi"), balance = /* @__PURE__ */ new Map(), ls = state.data.ledger.slice().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || a.id.localeCompare(b.id)).map((l) => {
    const next = (balance.get(l.productId) || 0) + l.quantity;
    balance.set(l.productId, next);
    return { ...l, running: next };
  }).filter((l) => inPeriod(l) && (!state.ledgerProduct || l.productId === state.ledgerProduct) && (product(l.productId)?.name || "").toLocaleLowerCase("vi").includes(q));
  return header("Thẻ kho", "Lịch sử và số dư sau từng biến động.") + `<section class="panel">${tools()}${periodControls(true)}${table(["Thời điểm", "Số phiếu", "Kho / vị trí", "Hàng hóa", "Biến động", "Giá vốn", "Tồn sau giao dịch"], ls.slice().reverse().map((l) => [date(l.createdAt), esc(state.data.documents.find((d) => d.id === l.docId)?.code || "—"), esc((state.data.warehouses?.find((w) => w.id === l.warehouseId)?.name || "Kho mặc định") + " / " + (state.data.locations?.find((x) => x.id === l.locationId)?.code || "DEFAULT")), esc(product(l.productId)?.name || "—"), (l.quantity > 0 ? "+" : "") + fmt(l.quantity), l.unknownCost ? "Chưa rõ" : fmt(l.totalCost) + " ₫", fmt(l.running)]))}${ls.length > 200 ? '<p class="pad">Hiển thị 200 giao dịch mới nhất.</p>' : ""}</section>`;
}
function reports() {
  const d = state.data, posted = d.documents.filter((x) => x.status === "POSTED" && (!state.from || dayVN(x.postedAt) >= state.from) && (!state.to || dayVN(x.postedAt) <= state.to)), rows = reportRows();
  return header("Báo cáo kho", "Nhập, xuất, tồn theo kỳ và giá trị tồn hiện tại.", btn("Xuất báo cáo Excel", "export")) + `<div class="metrics">${[["Phiếu xác nhận", posted.length], ["Nhập", posted.filter((x) => x.kind === "IN").length], ["Xuất", posted.filter((x) => x.kind === "OUT").length], ["SKU", d.products.length]].map(([n, v]) => `<article class="metric"><span>${n}</span><strong>${fmt(v)}</strong></article>`).join("")}</div><section class="panel">${periodControls()}${table(["SKU", "Sản phẩm", "Đầu kỳ", "Nhập", "Xuất", "Cuối kỳ", "Giá trị hiện tại"], rows.map(({ p, opening, ins, outs, closing, value }) => [esc(p.sku), esc(p.name), fmt(opening), fmt(ins), fmt(outs), fmt(closing), value]))}</section><section class="panel pad"><h2>Nhập danh mục Excel</h2><p>Chọn loại danh mục, tải mẫu rồi chọn file .xlsx. Tối đa 200 dòng mỗi lần; toàn bộ dòng phải hợp lệ mới ghi.</p><div class="actions"><select id="import-kind" aria-label="Loại dữ liệu"><option value="products">Sản phẩm</option><option value="categories">Danh mục</option><option value="suppliers">Nhà cung cấp</option><option value="customers">Khách hàng</option><option value="units">Đơn vị</option></select>${btn("Tải file mẫu", "template", "secondary")}<input type="file" id="xlsx-file" accept=".xlsx" aria-label="Chọn file Excel"></div><div id="import-preview"></div></section>`;
}
function alerts() {
  const ps = state.data.products.filter((p) => p.active), low = ps.filter((p) => pstock(p) <= p.min), high = ps.filter((p) => p.max && pstock(p) > p.max), quiet = ps.filter((p) => pstock(p) > 0 && !state.data.ledger.some((l) => l.productId === p.id && l.quantity < 0 && Date.now() - new Date(l.createdAt).getTime() < state.data.settings.lowDays * 864e5));
  return header("Cảnh báo kho", "Sản phẩm thiếu, vượt mức và ít phát sinh xuất.") + `<section class="panel pad"><h2>Sắp hết / hết hàng (${low.length})</h2>${table(["SKU", "Tên", "Tồn", "Tối thiểu"], low.map((p) => [esc(p.sku), esc(p.name), fmt(pstock(p)), fmt(p.min)]))}</section><section class="panel pad"><h2>Vượt mức (${high.length})</h2>${table(["SKU", "Tên", "Tồn", "Tối đa"], high.map((p) => [esc(p.sku), esc(p.name), fmt(pstock(p)), fmt(p.max)]))}</section><section class="panel pad"><h2>Chậm luân chuyển (${quiet.length})</h2><p>Không xuất trong ${state.data.settings.lowDays} ngày.</p>${table(["SKU", "Tên", "Tồn"], quiet.map((p) => [esc(p.sku), esc(p.name), fmt(pstock(p))]))}</section>`;
}
function audit() {
  return header("Nhật ký thao tác", "Thao tác được ghi cùng bản chụp dữ liệu.") + `<section class="panel">${table(["Thời gian", "Người dùng", "Hành động", "Đối tượng", "Mô tả"], state.data.audit.slice().reverse().map((x) => [date(x.at), esc(x.actor), esc(x.action), esc(x.target), esc(x.summary)]))}</section>`;
}
function settings() {
  return header("Cấu hình", "Kết nối và sao lưu.") + `<section class="panel pad"><p>Chế độ: <b>${esc(state.mode)}</b> · Revision: ${fmt(state.data.revision)} · Schema: ${fmt(state.data.schema)}</p><p>Google Sheets có giới hạn kích thước mỗi ô; hệ thống từ chối giao dịch vượt dung lượng, không tự cắt dữ liệu. Kho lớn cần chuyển PostgreSQL.</p><div class="actions">${btn("Sao lưu JSON về máy", "json", "secondary")}${state.mode === "live" ? btn("Sao lưu lên Drive", "backup", "secondary") : ""}</div></section>`;
}
function view() {
  if(state.page === "advanced")return '<div id="advanced-root"></div>';
  if(state.page === "automation" || state.page.startsWith("automation-"))return '<div id="automation-root" aria-live="polite"></div>';
  if (state.page === "access-empty") return '<section class="panel pad"><h2>Chưa được cấp quyền nghiệp vụ</h2><p>Mở Tài khoản & quyền để xem hồ sơ hoặc liên hệ quản trị.</p></section>';
  if (state.page === "analytics" || state.page.startsWith("commerce-")) return '<div id="workspace-root" aria-live="polite"></div>';
  switch (state.page) {
    case "dashboard":
      return dashboard();
    case "products":
    case "categories":
    case "units":
    case "suppliers":
    case "customers":
      return master(state.page);
    case "receipts":
      return docs("IN");
    case "issues":
      return docs("OUT");
    case "stock":
      return stock();
    case "ledger":
      return ledger();
    case "reports":
      return reports();
    case "alerts":
      return alerts();
    case "audit":
      return audit();
    default:
      return settings();
  }
}
function show(html) {
  const box = $("#dialog");
  box.innerHTML = html;
  if (!box.open) box.showModal();
}
;
function footer(label2 = "Lưu") {
  return `<div class="dialog-footer"><button type="button" class="secondary" data-act="close">Hủy</button><button class="primary" type="submit">${label2}</button></div>`;
}
const field = (name, label2, value = "", type = "text", required = false) => `<label>${label2}<input name="${name}" type="${type}" value="${esc(value)}" ${required ? "required" : ""}></label>`;
const select = (name, label2, rows, value = "", optional = true) => `<label>${label2}<select name="${name}">${optional ? '<option value="">— Không chọn —</option>' : ""}${rows.filter((r) => r.active !== false).map((r) => `<option value="${esc(r.id)}" ${r.id === value ? "selected" : ""}>${esc(r.name || r.sku)}</option>`).join("")}</select></label>`;
function masterForm(kind, record) {
  const r = record || {}, fields = kind === "products" ? `${field("sku", "Mã SKU *", r.sku, "text", true)}${field("name", "Tên hàng hóa *", r.name, "text", true)}${select("categoryId", "Danh mục", state.data.categories, r.categoryId)}${select("unitId", "Đơn vị cơ sở", state.data.units, r.unitId || "unit-each", false)}${select("supplierId", "Nhà cung cấp mặc định", state.data.suppliers, r.supplierId)}${field("barcode", "Barcode", r.barcode)}${field("location", "Vị trí lưu", r.location)}${field("min", "Tồn tối thiểu", r.min ?? 0, "number")}${field("max", "Tồn tối đa (0 = không đặt)", r.max ?? 0, "number")}${field("price", "Giá nhập tham khảo", r.price ?? 0, "number")}${field("salePrice", "Giá bán tham khảo", r.salePrice ?? 0, "number")}${field("description", "Mô tả", r.description)}` : kind === "categories" ? `${field("name", "Tên danh mục *", r.name, "text", true)}${select("parentId", "Danh mục cha", state.data.categories.filter((x) => x.id !== r.id), r.parentId)}` : kind === "units" ? `${field("name", "Tên đơn vị *", r.name, "text", true)}${field("ratio", "Tỷ lệ về đơn vị cơ sở", r.ratio || 1, "number")}` : `${field("code", "Mã đối tác *", r.code, "text", true)}${field("name", "Tên *", r.name, "text", true)}${field("phone", "Số điện thoại", r.phone)}${field("email", "Email", r.email, "email")}${field("address", "Địa chỉ", r.address)}${field("taxCode", "Mã số thuế", r.taxCode)}${field("note", "Ghi chú", r.note)}`;
  show(`<form id="master-form" data-kind="${kind}" data-id="${esc(r.id || "")}"><div class="dialog-head"><h2>${r.id ? "Sửa" : "Thêm"} ${menu.find((x) => x[0] === kind)?.[1]}</h2><button class="icon-btn" type="button" data-act="close">✕</button></div><div class="dialog-body">${fields}${r.id ? `<label class="check"><input type="checkbox" name="active" ${r.active !== false ? "checked" : ""}> Đang sử dụng</label>` : ""}<p class="form-error" role="alert"></p></div>${footer()}</form>`);
}
function lineRow(value = {}, index = 0) {
  const ps = state.data.products.filter((p) => p.active);
  return `<div class="line-row" data-row="${index}">${select("productId", "Hàng hóa", ps.map((p) => ({ ...p, name: p.sku + " — " + p.name })), value.productId, !value.productId)}${select("unitId", "Đơn vị", state.data.units, value.unitId || "unit-each", false)}${field("quantity", "Số lượng", value.quantity || 1, "number", true)}${field("unitPrice", "Đơn giá (đ)", value.unitPrice ?? 0, "number", true)}<button type="button" class="tiny" data-act="remove-line">Xóa dòng</button></div>`;
}
function docForm(doc) {
  const kind = doc?.kind || "IN", w = doc.warehouseId || selectedWarehouse() || W.DEFAULT, l = doc.lines?.[0]?.locationId || selectedLocation() || W.defaultLoc(state.data, w);
  show(`<form id="doc-form" data-id="${esc(doc?.id || "")}" data-kind="${kind}"><div class="dialog-head"><div><span class="eyebrow">STORVEX / ${kind === "IN" ? "RECEIPT" : "ISSUE"}</span><h2>${doc?.id ? "Sửa " + doc.code : "Tạo phiếu " + vn[kind].toLowerCase() + " kho"}</h2></div><button class="icon-btn" type="button" data-act="close">✕</button></div><div class="dialog-body"><label>Kho<select id="wh-doc-warehouse" name="warehouseId" ${doc.id ? "disabled" : ""}>${state.data.warehouses.filter((x) => x.active).map((x) => `<option value="${esc(x.id)}" ${x.id === w ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label><label>Vị trí<select id="wh-doc-location" name="locationId">${state.data.locations.filter((x) => x.warehouseId === w && x.active).map((x) => `<option value="${esc(x.id)}" ${x.id === l ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>${select("partnerId", kind === "IN" ? "Nhà cung cấp" : "Khách hàng", state.data[kind === "IN" ? "suppliers" : "customers"], doc?.partnerId)}<label>Loại phiếu<select name="type">${(kind === "IN" ? ["PURCHASE", "OPENING", "RETURN", "OTHER"] : ["SALE", "INTERNAL", "RETURN", "DISCARD", "OTHER"]).map((t) => `<option value="${t}" ${doc?.type === t ? "selected" : ""}>${t}</option>`).join("")}</select></label>${field("note", "Ghi chú", doc?.note)}<h3>Chi tiết hàng hóa</h3><button type="button" class="secondary" data-act="barcode-doc">Quét mã vào phiếu</button><div id="lines">${(doc?.lines?.length ? doc.lines : [{}]).map(lineRow).join("")}</div><button class="secondary" type="button" data-act="add-line">+ Thêm mặt hàng</button><p class="muted">Mỗi mặt hàng chỉ xuất hiện một lần. Chỉ phiếu đã xác nhận mới làm thay đổi tồn.</p><p class="form-error" role="alert"></p></div>${footer("Lưu nháp")}</form>`);
}
function docDetail(doc) {
  const actions = doc.status === "DRAFT" ? `<div class="actions">${btn("Sửa phiếu", "edit-doc-" + doc.id, "secondary")}${btn("Xóa nháp", "delete-" + doc.id, "secondary")}${btn("Gửi duyệt", "request-approval-" + doc.id, "secondary")}${btn("Xác nhận phiếu", "post-" + doc.id)}</div>` : doc.status === "POSTED" && !doc.legacyId && !doc.transferId && doc.type !== "STOCKTAKE" ? btn("Hủy chứng từ", "cancel-" + doc.id, "secondary") : "";
  show(`<div class="dialog-head"><div><h2>${esc(doc.code)}</h2>${tag(doc.status)}</div><button class="icon-btn" data-act="close">✕</button></div><div class="dialog-body"><p>${vn[doc.kind]} · ${esc(state.data.warehouses?.find((w) => w.id === doc.warehouseId)?.name || "Kho mặc định")} · ${date(doc.postedAt || doc.createdAt)} · ${esc(doc.note || "")}</p>${table(["Mặt hàng", "SL", "ĐVT", "Đơn giá"], doc.lines.map((l) => [esc(product(l.productId)?.name), fmt(l.quantity), esc(label("units", l.unitId)), l.unitPrice == null ? "Chưa rõ" : fmt(l.unitPrice)]))}<p>${actions}</p><p class="form-error" role="alert"></p></div><div class="dialog-footer">${btn("Đóng", "close", "secondary")}</div>`);
}
async function execute(command, data, requestId = crypto.randomUUID()) {
  if (command === "master.save" && data.kind === "products" && state.mode === "live") {
    data = structuredClone(data);
    if (!currentCan("cost", "read")) delete data.value.price;
    if (!currentCan("salePrice", "read")) delete data.value.salePrice;
  }
  if (state.busy) return;
  if (command === "document.save" && state.mode === "live" && !currentCan(data.value.kind === "OUT" ? "salePrice" : "cost", "read", void 0, data.value.warehouseId)) {
    data = structuredClone(data);
    for (const l of data.value.lines) delete l.unitPrice;
  }
  state.busy = true;
  try {
    let result;
    if (state.mode === "demo") {
      result = Core.action(state.data, command, data, { requestId, actor: "admin" });
      state.data = result.data;
      localStorage.setItem(store, JSON.stringify(state.data));
    } else {
      state.pending = { command, data, requestId };
      sessionStorage.setItem("storvex-pending-user", globalThis.StorvexIdentity?.user?.id || "");
      sessionStorage.setItem("storvex-pending", JSON.stringify(state.pending));
      result = await api("execute", { command, data, requestId });
      state.data = result.data;
      state.pending = null;
      sessionStorage.removeItem("storvex-pending");
    }
    $("#dialog").close();
    render();
    notify("Đã lưu thành công.");
  } catch (e) {
    if (state.mode === "live" && state.pending && e.status === 422) {
      try {
        const latest = (await api("list", {})).data;
        state.data = latest;
        const seen = latest.audit.some((x) => x.id === requestId);
        state.pending = null;
        sessionStorage.removeItem("storvex-pending");
        if (seen) {
          $("#dialog").close();
          render();
          notify("Giao dịch đã ghi nhận.");
          return;
        }
      } catch {
      }
    }
    const box = $("#advanced-root [data-adv-error]") || $("#dialog .form-error");
    if (box) box.textContent = e.message;
    notify(e.message, true);
    if (e.status === 401) {
      state.auth = false;
      render();
    }
  } finally {
    state.busy = false;
  }
}
function importPreview(rows) {
  const preview = $("#import-preview");
  try {
    if (rows.length > 200) throw Error("Chỉ nhập tối đa 200 dòng mỗi lần.");
    Core.action(state.data, "import.master", { kind: state.importKind, rows }, { requestId: crypto.randomUUID(), actor: "preview" });
    state.importRows = rows;
    preview.innerHTML = `<p class="success">${rows.length} dòng hợp lệ. ${btn("Xác nhận nhập", "import-products")}</p>${table(["SKU", "Name", "Min", "Price"], rows.slice(0, 10).map((r) => [esc(r.sku), esc(r.name), esc(r.min), esc(r.price)]))}`;
  } catch (e) {
    state.importRows = null;
    preview.innerHTML = `<p class="form-error">${esc(e.message)}</p>`;
  }
}
async function excel(kind) {
  let headers, rows;
  if (kind === "template") {
    const k = $("#import-kind")?.value || "products";
    headers = k === "products" ? ["sku", "name", "min", "price"] : k === "categories" ? ["name", "parentId"] : k === "units" ? ["name", "ratio"] : ["code", "name", "phone", "email"];
    rows = k === "products" ? [["SP-100", "Sản phẩm mẫu", 10, 1e4]] : k === "categories" ? [["Danh mục mẫu", ""]] : k === "units" ? [["Hộp", 10]] : [["DTS-001", "Đối tác mẫu", "", ""]];
  } else if (state.page === "products") {
    headers = ["SKU", "Name", "Category", "Unit", "Stock", "Min", "Max", "Value"];
    rows = state.data.products.map((p) => [p.sku, p.name, label("categories", p.categoryId), p.legacyUnit || label("units", p.unitId), pstock(p), p.min, p.max, pval(p).value ?? "Chưa rõ"]);
  } else if (state.page === "reports" || state.page === "stock") {
    headers = ["SKU", "Name", "Opening", "Total IN", "Total OUT", "Closing", "Value"];
    rows = reportRows().map(({ p, opening, ins, outs, closing, value }) => [p.sku, p.name, opening, ins, outs, closing, value]);
  } else {
    headers = ["Code", "Type", "Status", "Date", "Partner", "Value"];
    rows = state.data.documents.map((x) => [x.code, x.kind, x.status, x.postedAt || x.createdAt || "", label(x.kind === "IN" ? "suppliers" : "customers", x.partnerId), x.lines.reduce((s, l) => s + l.quantity * l.ratio * (l.unitPrice || 0), 0)]);
  }
  const bytes = makeWorkbook(headers, rows);
  download(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), kind === "template" ? "Storvex-Products-Template.xlsx" : "Storvex-" + state.page + ".xlsx");
}
function download(blob, name) {
  const a = document.createElement("a"), url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1e3);
}
async function action(a) {
  if(a==="automation-open"){globalThis.StorvexNavigate("automation");return;}
  if (a.startsWith("view-product-")) {
    const p = state.data.products.find((x) => x.id === a.slice(13));
    if (!p) return;
    show(`<div class="dialog-head"><h2>${esc(p.name)}</h2><button type="button" data-act="close">Đóng</button></div><div class="dialog-body"><p>${esc(p.sku)} · ${esc(p.description || "")}</p><p>Tồn ${fmt(pstock(p))} · Giá trị ${fmt(pval(p).value)}</p>${table(["Số phiếu", "Trạng thái", "Thao tác"], state.data.documents.filter((d) => d.lines.some((l) => l.productId === p.id)).map((d) => [esc(d.code), tag(d.status), btn("Chi tiết", "view-" + d.id, "secondary")]))}</div>`);
    return;
  }
  if (a.startsWith("bulk-hide-") || a.startsWith("bulk-show-")) {
    if (state.busy) return;
    const active = a.startsWith("bulk-show-"), kind = a.slice(10), ids = [...document.querySelectorAll('[data-master-select="' + kind + '"]:checked')].map((x) => x.value);
    if (!ids.length) {
      notify("Chọn ít nhất một mục.", true);
      return;
    }
    state.busy = true;
    let done = 0;
    try {
      for (const id of ids) {
        let value = state.data[kind].find((x) => x.id === id);
        if (!value) continue;
        value = { ...value, active };
        if (state.mode === "demo") {
          state.data = Core.action(state.data, "master.save", { kind, value }, { requestId: crypto.randomUUID(), actor: "demo" }).data;
          localStorage.setItem(store, JSON.stringify(state.data));
        } else {
          if (kind === "products") {
            if (!currentCan("cost", "read")) delete value.price;
            if (!currentCan("salePrice", "read")) delete value.salePrice;
          }
          const body = { command: "master.save", data: { kind, value }, requestId: crypto.randomUUID() };
          state.pending = body;
          sessionStorage.setItem("storvex-pending", JSON.stringify(body));
          sessionStorage.setItem("storvex-pending-user", globalThis.StorvexIdentity?.user?.id || "");
          state.data = (await api("execute", body)).data;
          state.pending = null;
          sessionStorage.removeItem("storvex-pending");
        }
        done++;
      }
      notify("Đã cập nhật " + done + " mục.");
    } catch (err) {
      notify("Đã cập nhật " + done + " mục; dừng tại lỗi: " + err.message, true);
    } finally {
      state.busy = false;
      render();
    }
    return;
  }
  if (state.busy) return;
  try {
    if (a.startsWith("table-prev-") || a.startsWith("table-next-")) {
      const next = a.startsWith("table-next-"), key = decodeURIComponent(a.slice(11));
      tableOffsets.set(key, Math.max(0, (tableOffsets.get(key) || 0) + (next ? 100 : -100)));
      render();
      return;
    }
    if (a === "account-open") return securityCenter.open();
    if (a.startsWith("request-approval-")) {
      await api("execute", { command: "approval.request", data: { documentId: a.slice(17) }, requestId: crypto.randomUUID() });
      notify("Đã gửi yêu cầu duyệt.");
      return;
    }
    if (a === "barcode-open") return barcodeCenter.open();
    if (a === "barcode-doc") {
      const f = $("#doc-form");
      return barcodeCenter.open({ mode: f.dataset.kind === "IN" ? "receipt" : "issue", doc: f });
    }
    if (a === "retry") return start();
    if (a === "close") {
      if ($("#dialog").open) $("#dialog").close();
      return;
    }
    if (a === "menu") {
      state.menu = !state.menu;
      render();
      return;
    }
    if (a === "theme") {
      state.theme = state.theme === "light" ? "dark" : "light";
      localStorage.setItem("storvex-theme", state.theme);
      document.documentElement.dataset.theme = state.theme;
      render();
      return;
    }
    if (a === "refresh") {
      state.data = state.mode === "demo" ? demo() : await liveLoad();
      render();
      notify("Đã làm mới dữ liệu.");
      return;
    }
    if (a === "logout") {
      await api("logout", {});
      clearLiveDialogs(false);
      state.auth = false;
      state.data = null;
      state.pending = null;
      sessionStorage.removeItem("storvex-pending");
      sessionStorage.removeItem("storvex-pending-user");
      globalThis.StorvexIdentity = null;
      render();
      return;
    }
    if (a === "search") {
      show(`<div class="dialog-head"><h2>Tìm kiếm nhanh (Ctrl + K)</h2><button data-act="close" class="icon-btn">✕</button></div><div class="dialog-body"><input id="global-query" placeholder="SKU, tên hàng, số phiếu..." autofocus><div id="global-results"></div></div>`);
      $("#global-query").focus();
      return;
    }
    if (a === "resume") {
      if (!state.pending) return;
      const { command, data, requestId } = state.pending;
      await execute(command, data, requestId);
      return;
    }
    if (a === "json") {
      download(new Blob([JSON.stringify({ version: "1.8.0", exportedAt: (/* @__PURE__ */ new Date()).toISOString(), data: state.data }, null, 2)], { type: "application/json" }), "Storvex-backup.json");
      return;
    }
    if (a === "backup") {
      const r = await api("backup", {});
      notify("Đã sao lưu: " + r.fileName);
      return;
    }
    if (a === "export" || a === "template") {
      const full = state.data;
      try {
        state.data = scopedData();
        await excel(a);
      } finally {
        state.data = full;
      }
      return;
    }
    if (a === "import-products") {
      if (state.importRows) await execute("import.master", { kind: state.importKind, rows: state.importRows });
      return;
    }
    if (a === "new-IN" || a === "new-OUT") {
      docForm({ kind: a.slice(4) });
      return;
    }
    if (a.startsWith("new-")) {
      masterForm(a.slice(4));
      return;
    }
    if (a.startsWith("edit-doc-")) {
      docForm(state.data.documents.find((d) => d.id === a.slice(9)));
      return;
    }
    if (a.startsWith("edit-")) {
      const [kind, ...id] = a.slice(5).split("-");
      masterForm(kind, state.data[kind].find((x) => x.id === id.join("-")));
      return;
    }
    if (a.startsWith("view-")) {
      docDetail(state.data.documents.find((x) => x.id === a.slice(5)));
      return;
    }
    if (a.startsWith("delete-")) {
      const doc = state.data.documents.find((x) => x.id === a.slice(7));
      if (confirm("Xóa phiếu nháp " + doc.code + "?")) await execute("document.delete", { id: doc.id });
      return;
    }
    if (a.startsWith("post-")) {
      const doc = state.data.documents.find((x) => x.id === a.slice(5));
      if (confirm("Xác nhận " + doc.code + "? Tồn kho sẽ được cập nhật.")) await execute("document.post", { id: doc.id });
      return;
    }
    if (a.startsWith("cancel-")) {
      const doc = state.data.documents.find((x) => x.id === a.slice(7));
      const reason = prompt("Nhập lý do hủy " + doc.code);
      if (reason?.trim()) await execute("document.cancel", { id: doc.id, reason });
      return;
    }
    if (a === "global-product") {
      $("#dialog").close();
      state.page = "products";
      state.query = "";
      render();
      return;
    }
    if (a === "add-line") {
      $("#lines").insertAdjacentHTML("beforeend", lineRow({}, $("#lines").children.length));
      return;
    }
    if (a === "remove-line") {
      const rows = $("#lines").querySelectorAll(".line-row");
      if (rows.length > 1) document.activeElement.closest(".line-row").remove();
      else notify("Phiếu cần ít nhất một mặt hàng.", true);
      return;
    }
  } catch (e) {
    notify(e.message, true);
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.page === "warehouses") {
    warehouseCenter.open();
    return;
  }
  if (b.dataset.page === "barcode") {
    barcodeCenter.open();
    return;
  }
  if (b.dataset.page) {
    state.page = b.dataset.page;
    state.query = "";
    state.menu = false;
    render();
    window.scrollTo(0, 0);
  } else if (b.dataset.act) action(b.dataset.act);
});
document.addEventListener("input", (e) => {
  if (e.target.id === "query") {
    state.query = e.target.value;
    tableOffsets.clear();
    const input = e.target;
    const start2 = input.selectionStart;
    render();
    const target = $("#query");
    target.focus();
    target.setSelectionRange(start2, start2);
  }
  if (e.target.id === "global-query") {
    const q = e.target.value.toLocaleLowerCase("vi");
    $("#global-results").innerHTML = q ? state.data.products.filter((p) => (p.sku + " " + p.name).toLocaleLowerCase("vi").includes(q)).slice(0, 10).map((p) => `<button class="nav-item" data-act="global-product">${esc(p.sku)} — ${esc(p.name)}</button>`).join("") + state.data.documents.filter((d) => d.code.toLocaleLowerCase("vi").includes(q)).slice(0, 5).map((d) => `<button class="nav-item" data-act="view-${esc(d.id)}">${esc(d.code)}</button>`).join("") : "";
  }
});
document.addEventListener("change", async (e) => {
  if (e.target.id === "warehouse-select") {
    state.warehouse = e.target.value;
    state.warehouseLocation = "";
    localStorage.removeItem("storvex-selected-location");
    localStorage.setItem("storvex-selected-warehouse", state.warehouse);
    render();
    return;
  }
  if (e.target.id === "warehouse-location-select") {
    state.warehouseLocation = e.target.value;
    localStorage.setItem("storvex-selected-location", state.warehouseLocation);
    render();
    return;
  }
  if (e.target.id === "wh-doc-warehouse") {
    const w = e.target.value;
    const sel = $("#wh-doc-location");
    sel.innerHTML = state.data.locations.filter((l) => l.active && l.warehouseId === w).map((l) => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join("");
    return;
  }
  if (e.target.id === "period-from" || e.target.id === "period-to") {
    state[e.target.id === "period-from" ? "from" : "to"] = e.target.value;
    render();
    return;
  }
  if (e.target.id === "ledger-product") {
    state.ledgerProduct = e.target.value;
    render();
    return;
  }
  if (e.target.id === "import-kind") {
    state.importKind = e.target.value;
    state.importRows = null;
    $("#import-preview").innerHTML = "";
  }
  if (e.target.id === "xlsx-file" && e.target.files?.[0]) {
    try {
      if (e.target.files[0].size > 2e6) throw Error("File tối đa 2 MB.");
      const excelRows = parseWorkbook(new Uint8Array(await e.target.files[0].arrayBuffer()));
      if (!excelRows.length) throw Error("Workbook trống.");
      let rows = [];
      excelRows.forEach((row, n) => {
        if (n === 0) return;
        const kind = $("#import-kind").value;
        const cols = kind === "products" ? ["sku", "name", "min", "price"] : kind === "categories" ? ["name", "parentId"] : kind === "units" ? ["name", "ratio"] : ["code", "name", "phone", "email"];
        const obj = Object.fromEntries(cols.map((key, i) => [key, row[i] ?? ""]));
        if (cols.some((key) => obj[key] !== "")) rows.push(obj);
      });
      state.importKind = $("#import-kind").value;
      importPreview(rows);
    } catch (err) {
      $("#import-preview").textContent = err.message;
    }
  }
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === "login") {
    try {
      const login = await api("login", Object.fromEntries(new FormData(f)));
      state.auth = true;
      state.data = login.user.mustChange ? null : await liveLoad();
      if (!login.user.mustChange) await syncPreferences(false);
      render();
    } catch (err) {
      notify(err.message, true);
    }
    return;
  }
  if (f.id === "master-form") {
    const data = Object.fromEntries(new FormData(f));
    data.id = f.dataset.id || void 0;
    data.active = f.querySelector("[name=active]") ? f.querySelector("[name=active]").checked : true;
    await execute("master.save", { kind: f.dataset.kind, value: data });
    return;
  }
  if (f.id === "doc-form") {
    const fields = Object.fromEntries(new FormData(f));
    const real = [...f.querySelectorAll(".line-row")].map((row) => Object.fromEntries([...row.querySelectorAll("input,select")].map((el) => [el.name, el.value])));
    await execute("document.save", { value: { id: f.dataset.id || void 0, kind: f.dataset.kind, warehouseId: $("#wh-doc-warehouse").value, partnerId: fields.partnerId, type: fields.type, note: fields.note, lines: real.map((l) => ({ ...l, locationId: $("#wh-doc-location").value })) } });
  }
});
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    action("search");
  }
});
$("#dialog").addEventListener("cancel", (e) => {
  if (state.busy) e.preventDefault();
});
const warehouseCenter = createWarehouseCenter({ inventory: () => state.data, notify, saveReport: async (bytes, copies) => {
  if (state.mode !== "live") throw Error("Cần chế độ Live");
  if (bytes.length > 2e6) throw Error("PDF vượt 2 MB");
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return api("execute", { command: "barcode.export", data: { kind: "warehouse", copies, base64: btoa(raw) }, requestId: crypto.randomUUID() });
}, mutate: async (command, data) => {
  if (state.pending) throw Error("Cần xử lý giao dịch đang chờ trước khi tạo giao dịch mới");
  const requestId = crypto.randomUUID();
  if (state.mode === "demo") {
    state.data = Core.action(state.data, command, data, { requestId, actor: "admin" }).data;
    localStorage.setItem(store, JSON.stringify(state.data));
  } else {
    const body = { command, data, requestId };
    state.pending = body;
    sessionStorage.setItem("storvex-pending-user", globalThis.StorvexIdentity?.user?.id || "");
    sessionStorage.setItem("storvex-pending", JSON.stringify(body));
    try {
      state.data = (await api("execute", body)).data;
      state.pending = null;
      sessionStorage.removeItem("storvex-pending");
    } catch (e) {
      if (e.status === 422) {
        state.pending = null;
        sessionStorage.removeItem("storvex-pending");
      }
      throw e;
    }
  }
  render();
} });
const barcodeCenter = createBarcodeCenter({ warehouseScope: () => {
  const warehouseId = $("#dialog").open && $("#wh-doc-warehouse") ? $("#wh-doc-warehouse").value : selectedWarehouse() || W.DEFAULT;
  return { warehouseId, locationId: $("#dialog").open && $("#wh-doc-location") ? $("#wh-doc-location").value : selectedLocation() || W.defaultLoc(state.data, warehouseId) };
}, inventory: () => state.data, mode: () => state.mode, api, notify, onRefresh: async () => {
  state.data = await liveLoad();
  render();
}, onDraft: (kind, lines, target) => {
  if (!target || !target.isConnected) {
    docForm({ kind, lines });
    return;
  }
  const f = target, container = f.querySelector("#lines"), existing = [...container.querySelectorAll(".line-row")];
  for (const l of lines) {
    const row = existing.find((r) => r.querySelector("[name=productId]").value === l.productId);
    if (row) {
      const u = state.data.units.find((u2) => u2.id === row.querySelector("[name=unitId]").value), qty = row.querySelector("[name=quantity]");
      qty.value = Number(qty.value) * (u?.ratio || 1) + l.quantity;
      row.querySelector("[name=unitId]").value = "unit-each";
    } else container.insertAdjacentHTML("beforeend", lineRow(l, container.children.length));
  }
  if (container.children.length > 1) existing.filter((r) => !r.querySelector("[name=productId]").value).forEach((r) => r.remove());
} });
const advanced=createAdvanced({inventory:()=>state.data,mode:()=>state.mode,execute,notify,selectedWarehouse});
const automation=createAutomation({api,inventory:()=>state.data,mode:()=>state.mode,notify});
setInterval(()=>automation.badge(),30000);
const workspace = createWorkspace({ api, inventory: () => state.data, mode: () => state.mode, notify, onRefresh: async () => {
  state.data = state.mode === "demo" ? demo() : await liveLoad();
  render();
} });
globalThis.StorvexNavigate = (page) => {
  workspace.stop();
  automation.stop();
  advanced.stop();
  state.page = page;
  state.menu = false;
  state.query = "";
  render();
};
globalThis.StorvexOpenAnalytics = () => globalThis.StorvexNavigate("analytics");
const securityCenter = createSecurityCenter({ api, inventory: () => state.data || Core.blank(), mode: () => state.mode, notify, onChanged: async (relogin = false) => {
  if (relogin) {
    clearLiveDialogs(true);
    state.auth = false;
    state.data = null;
    state.pending = null;
    sessionStorage.removeItem("storvex-pending");
    sessionStorage.removeItem("storvex-pending-user");
    globalThis.StorvexIdentity = null;
    render();
    return;
  }
  const status = await api("status");
  state.auth = status.authenticated;
  state.theme = localStorage.getItem("storvex-theme") || state.theme;
  if (state.auth) state.data = await liveLoad();
  render();
} });
globalThis.StorvexInventory = () => state.data;
globalThis.StorvexOpenSecurity = (initial) => securityCenter.open(initial);
globalThis.StorvexOpenNotification=async (page,target)=>{
 if(state.mode==="live")state.data=await liveLoad();
 const doc=state.data.documents.find(x=>x.id===target),order=(state.data.commercialOrders||[]).find(x=>x.id===target),product=state.data.products.find(x=>x.id===target);
 if(doc){globalThis.StorvexNavigate(doc.kind==="IN"?"receipts":"issues");await action("view-"+doc.id);}
 else if(order){state.notificationTarget=order.id;globalThis.StorvexNavigate(order.kind==="SALE"?"commerce-sale":"commerce-purchase");}
 else if(product){globalThis.StorvexNavigate("products");await action("view-product-"+product.id);}
 else globalThis.StorvexNavigate(page);
};
attachPermissionHints();
attachInventoryUX({ api, mode: () => state.mode });
let preferenceVersion = -1;
async function syncPreferences(redraw = true) {
  if (state.mode !== "live" || !state.auth || globalThis.StorvexIdentity?.user?.mustChange) return;
  const result = await api("execute", { command: "preferences.get", data: {}, requestId: crypto.randomUUID() }), v = result.value;
  if (v.version === preferenceVersion) return;
  preferenceVersion = v.version;
  const device = globalThis.matchMedia?.("(max-width: 760px)").matches ? "mobile" : "desktop", settings2 = v[device] || {}, theme = v.shared?.theme || settings2.theme;
  if (theme) {
    state.theme = theme;
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("storvex-theme", theme);
  }
  if (Array.isArray(settings2.pins)) localStorage.setItem("storvex-nav-v15", JSON.stringify(settings2.pins));
  if (redraw) render();
}
setInterval(() => {
  if (document.visibilityState === "visible" && !state.busy && !document.querySelector("dialog[open]")) syncPreferences().catch((e) => {
    if (e.status === 401) {
      state.auth = false;
      state.data = null;
      globalThis.StorvexIdentity = null;
      render();
    }
  });
}, 6e4);
start();
navigator.serviceWorker?.addEventListener('message',ev=>{if(ev.data?.type==='storvex-notification'&&state.auth)globalThis.StorvexNavigate('automation');});
