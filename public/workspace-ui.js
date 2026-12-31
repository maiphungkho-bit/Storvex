import "./core.js";
import "./warehouse-core.js";
import "./commercial-core.js";
import "./analytics-core.js";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { exportXlsx, exportPdf, fieldLabel, display } from "./report-export.js";
const C = globalThis.StorvexCore, M = globalThis.StorvexCommercial, A = globalThis.StorvexAnalytics, e = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export function createWorkspace({ api, inventory, mode, onRefresh, notify }) {
  let activeView=null;
  let barcodeIndex = null;
  let host, section = "", orders = [], total = 0, cursor = null, previous = [], busy = false, editing = null, rows = [], columns = [], reportTotal = 0, reportOffset = null, reportRevision, views = [], config = { type: "inventory", from: "", to: "", warehouseId: "", columns: [], filters: [] }, widgets = ["revenue", "profit", "inventoryValue", "receivable", "payable", "cashIn"], chartType = "bars", camera = null, lastScan = "", lastAt = 0;
  const can = (r, a = "read") => globalThis.StorvexCan?.(r, a) ?? true, $ = (s) => host?.querySelector(s), button = (text, action, id = "", cls = "secondary") => `<button type="button" class="${cls}" data-work="${action}" data-id="${e(id)}">${e(text)}</button>`, input = (name, label, v = "", type = "text", required = false) => `<label>${e(label)}<input name="${name}" type="${type}" value="${e(v)}" ${required ? "required" : ""}></label>`, select = (name, label, rs, value = "") => `<label>${e(label)}<select name="${name}">${rs.map((x) => `<option value="${e(x.id)}" ${x.id === value ? "selected" : ""}>${e(x.name || x.code || x.id)}</option>`).join("")}</select></label>`, rpc = (command, data = {}, requestId = crypto.randomUUID()) => api("execute", { command, data, requestId });
  function status(t, bad = false) {
    const n = $("[data-work-status]");
    if (n) {
      n.textContent = t;
      n.classList.toggle("form-error", bad);
    } else notify(t, bad);
  }
  function shell(title, body, actions = "") {
    host.innerHTML = `<header class="welcome"><div><span class="eyebrow">STORVEX / ${section === "analytics" ? "REPORTS" : "BUSINESS"}</span><h1>${e(title)}</h1></div><div class="actions">${actions}</div></header><p data-work-status role="status" aria-live="polite"></p>${body}`;
  }
  function table(cols, rs, actions) {
    return rs.length ? `<div class="table-wrap"><table><thead><tr>${cols.map((k) => `<th>${e(fieldLabel(k))}</th>`).join("")}${actions ? "<th>Thao tác</th>" : ""}</tr></thead><tbody>${rs.map((r) => `<tr>${cols.map((k) => `<td data-label="${e(fieldLabel(k))}">${e(display(r[k]))}</td>`).join("")}${actions ? `<td data-label="Thao tác">${actions(r)}</td>` : ""}</tr>`).join("")}</tbody></table></div>` : '<div class="empty">Chưa có dữ liệu phù hợp.</div>';
  }
  function footer(text = "Lưu") {
    return `<footer class="dialog-footer">${button("Hủy", "cancel-form")}<button type="submit" class="primary">${e(text)}</button></footer>`;
  }
  function form(title, kind, body, id = "") {
    editing = { kind, id };
    shell(title, `<form data-work-form="${kind}" data-id="${e(id)}" class="panel pad">${body}${footer()}</form>`);
  }
  function stop() {
    if (camera) {
      camera.stop();
      camera = null;
    }
  }
  async function loadOrders(next = false) {
    const d = inventory(), kind = section === "commerce-purchase" ? "PURCHASE" : section === "commerce-sale" ? "SALE" : "";
    if (mode() === "demo") {
      const all = (d.commercialOrders || []).filter((o) => !kind || o.kind === kind);
      total = all.length;
      const start = next ? orders.length : 0;
      orders = next ? orders.concat(all.slice(start, start + 50)) : all.slice(0, 50);
      cursor = orders.length < total ? { offset: orders.length } : null;
      return;
    }
    const r = await rpc("query.page", { collection: "commercialOrders", kind, limit: 50, ...next && cursor ? { cursor } : {} });
    orders = next ? orders.concat(r.rows) : r.rows;
    total = r.total;
    cursor = r.nextCursor;
  }
  async function mutate(command, data) {
    const key = "storvex-workspace-pending-" + (globalThis.StorvexIdentity?.user?.id || "demo"), body = { command, data, requestId: crypto.randomUUID() };
    if (mode() === "demo") {
      const r = C.action(M.migrate(inventory()), command, data, { requestId: body.requestId, actor: "demo" });
      localStorage.setItem("storvex-demo-v1", JSON.stringify(r.data));
      await onRefresh();
      return r;
    }
    sessionStorage.setItem(key, JSON.stringify(body));
    try {
      const r = await api("execute", body);
      sessionStorage.removeItem(key);
      await onRefresh();
      return r;
    } catch (err) {
      if (err.status && err.status !== 502) sessionStorage.removeItem(key);
      throw err;
    }
  }
  async function paint() {
    editing = null;
    stop();
    if (section === "analytics") {
      await reportHome();
      return;
    }
    if (section === "commerce-pos") {
      orderForm("SALE", true);
      return;
    }
    if (section === "commerce-prices") {
      prices();
      return;
    }
    await loadOrders();
    drawOrders();
  }
  function drawOrders() {
    const title = { "commerce-purchase": "Đơn mua hàng", "commerce-sale": "Đơn bán hàng", "commerce-payments": "Thanh toán & công nợ", "commerce-reports": "Báo cáo kinh doanh" }[section] || "Mua bán";
    const d = inventory();
    if (section === "commerce-reports") {
      const r = M.report(M.migrate(d), config);
      shell(title, table(["date", "code", "kind", "productId", "quantity", "net", "cost"], r.rows), button("Mở phân tích đầy đủ", "analytics"));
      return;
    }
    shell(title, `<section class="panel pad"><div class="toolbar"><input data-work-search placeholder="Tìm số đơn, đối tác"><span>${orders.length}/${total} đơn</span></div><div data-order-list>${table(["code", "kind", "status", "warehouseId", "partnerId"], orders, (o) => button("Chi tiết", "detail", o.id))}</div>${cursor ? button("Tải thêm 50 đơn", "more-orders") : ""}</section>`, can("commercial", "create") ? button("Tạo đơn", "new-order") : "");
  }
  function detail(id) {
    const o = orders.find((x) => x.id === id) || (inventory().commercialOrders || []).find((x) => x.id === id);
    if (!o) throw Error("Không tìm thấy đơn");
    const d = inventory();
    shell(o.code, `<section class="panel pad"><p>${e(o.kind)} · ${e(o.status)} · Hạn ${e(o.dueDate || "—")}</p>${table(["name", "quantity", "fulfilled", "returned", "price", "cost"], o.lines.map((l) => ({ ...l, name: d.products.find((p) => p.id === l.productId)?.name || l.productId })), (l) => can("commercial", "update") ? button("Giao/nhận", "fulfill", o.id + ":" + l.id) + button("Trả hàng", "return", o.id + ":" + l.id) : "")}<div class="actions">${can("commercial", "update") ? button("Thanh toán", "payment", o.id) + button("Hoàn tiền", "refund", o.id) + button("Hủy đơn", "cancel-order", o.id) : ""}${button("Gửi duyệt thao tác", "operation-help", o.id)}${can("export") ? button("Excel", "order-xlsx", o.id) + button("PDF", "order-pdf", o.id) : ""}</div></section>`, button("Quay lại", "back"));
  }
  function line(l = {}) {
    const d = inventory();
    return `<div class="work-line">${select("productId", "Sản phẩm", [{ id: "", name: "Chọn sản phẩm" }, ...d.products.filter((p) => p.active).map((p) => ({ ...p, name: p.sku + " · " + p.name }))], l.productId)}${input("quantity", "Số lượng", l.quantity || 1, "number", true)}${input("price", "Đơn giá", l.price ?? 0, "number", true)}${input("discount", "Giảm mỗi đơn vị", l.discount || 0, "number")}${button("Xóa dòng", "remove-line")}</div>`;
  }
  function orderForm(kind, pos = false) {
    const d = inventory();
    form(pos ? "Bán hàng nhanh POS" : kind === "PURCHASE" ? "Tạo đơn mua" : "Tạo đơn bán", pos ? "pos" : "order", `<input type="hidden" name="kind" value="${kind}">${select("partnerId", kind === "PURCHASE" ? "Nhà cung cấp" : "Khách hàng", d[kind === "PURCHASE" ? "suppliers" : "customers"].filter((x) => x.active))}${select("warehouseId", "Kho", d.warehouses.filter((x) => x.active))}${select("locationId", "Vị trí", d.locations.filter((x) => x.active && x.warehouseId === d.warehouses.find((w) => w.active)?.id))}${input("dueDate", "Ngày đến hạn", "", "date")}<section class="work-scan">${input("barcode", "Quét barcode / nhập SKU")}<div class="actions">${button("Nhận mã", "scan")}${button("Mở camera", "camera")}${button("Dừng camera", "stop-camera")}</div><video data-work-video playsinline muted></video></section><div data-work-lines>${line()}</div>${button("Thêm sản phẩm", "add-line")}${kind === "PURCHASE" ? input("freight", "Phí vận chuyển", 0, "number") + '<label class="check"><input type="checkbox" name="freightPaid"> Đã trả phí vận chuyển</label>' + select("freightMethod", "Phương thức phí vận chuyển", [{ id: "cash", name: "Tiền mặt" }, { id: "bank", name: "Chuyển khoản" }, { id: "other", name: "Khác" }]) : ""}${pos ? input("paid", "Thanh toán ngay", 0, "number") + select("method", "Phương thức", [{ id: "cash", name: "Tiền mặt" }, { id: "bank", name: "Chuyển khoản" }, { id: "other", name: "Khác" }]) : ""}`);
  }
  function scan(code) {
    const now = Date.now();
    if (code === lastScan && now - lastAt < 800) return;
    lastScan = code;
    lastAt = now;
    const d = inventory(), alias = barcodeIndex?.get(globalThis.StorvexBarcode?.key(code)), p = d.products.find((p2) => p2.active && (p2.id === alias?.productId || p2.sku === code || p2.barcode === code)), factor = d.units.find((u) => u.id === alias?.unitId)?.ratio || 1;
    if (!p) throw Error("Không nhận diện được mã");
    const container = $("[data-work-lines]");
    let row = [...container.querySelectorAll(".work-line")].find((x) => x.querySelector("[name=productId]").value === p.id);
    const empty = [...container.querySelectorAll(".work-line")].find((x) => !x.querySelector("[name=productId]").value);
    if (!row && empty) {
      empty.querySelector("[name=productId]").value = p.id;
      empty.querySelector("[name=quantity]").value = factor;
      empty.querySelector("[name=price]").value = M.priceFor(d, p.id);
      status("Đã thêm " + p.name);
      return;
    }
    if (row) row.querySelector("[name=quantity]").value = Number(row.querySelector("[name=quantity]").value) + factor;
    else {
      container.insertAdjacentHTML("beforeend", line({ productId: p.id, quantity: factor, price: M.priceFor(d, p.id) }));
    }
    status("Đã thêm " + p.name);
  }
  function prices() {
    const d = inventory();
    shell("Bảng giá & đối tác", `<section class="panel pad">${table(["productId", "type", "price", "from", "to"], d.commercialPrices || [])}</section>`, can("commercial", "update") ? button("Thêm giá", "new-price") + button("Thêm / sửa đối tác", "new-partner") : "");
  }
  const reportTypes = { inventory: "Tồn kho & đề xuất nhập", products: "ABC & lợi nhuận sản phẩm", customers: "Khách hàng", suppliers: "Nhà cung cấp", warehouses: "So sánh kho", debts: "Công nợ theo ngày kết thúc", trend: "Xu hướng doanh thu", rows: "Chi tiết mua bán", cash: "Dòng tiền", aging: "Tuổi tồn FIFO", turnover: "Vòng quay tồn kho", stockout: "Lịch sử hết hàng", forecast: "Dự báo & XYZ", comparison: "So sánh kỳ" };
  function chart(rs) {
    const values = rs.slice(0, 18).map((x) => ({ name: x.name || x.id || x.month || x.metric || x.code || "", value: Number(x.net ?? x.value ?? x.quantity ?? x.current ?? x.balance ?? 0) })), max = Math.max(1, ...values.map((x) => Math.abs(x.value))), width = 720, height = 220, step = width / Math.max(1, values.length), points = values.map((x, i) => `${(i + 0.5) * step},${180 - x.value / max * 140}`).join(" ");
    return `<svg class="work-chart" role="img" aria-label="Biểu đồ ${e(reportTypes[config.type])}" viewBox="0 0 ${width} ${height}">${chartType === "line" ? `<polyline points="${points}" fill="none" stroke="currentColor" stroke-width="3"/>` : values.map((x, i) => `<rect x="${i * step + 5}" y="${180 - Math.max(0, x.value) / max * 140}" width="${Math.max(2, step - 10)}" height="${Math.abs(x.value) / max * 140}" fill="currentColor"><title>${e(x.name + ": " + display(x.value))}</title></rect>`).join("")}${values.map((x, i) => `<text x="${(i + 0.5) * step}" y="201" text-anchor="middle" font-size="9">${e(String(x.name).slice(0, 12))}</text>`).join("")}</svg>`;
  }
  async function reportHome() {
    const d = inventory();
    if (mode() === "live") {
      const v = await rpc("report.views");
      views = v.rows;
    } else views = JSON.parse(localStorage.getItem("storvex-report-views") || "[]");
    const dashboards = views.filter((x) => x.kind === "dashboard");
    if (dashboards.length) widgets = dashboards[0].config.widgets || widgets;
    shell("Báo cáo & phân tích", `<form data-work-form="report" class="panel pad work-filter">${select("type", "Báo cáo", Object.entries(reportTypes).map(([id, name]) => ({ id, name })), config.type)}${input("from", "Từ ngày", config.from, "date")}${input("to", "Đến ngày", config.to, "date")}${select("warehouseId", "Kho", [{ id: "", name: "Tất cả kho được phép" }, ...d.warehouses], config.warehouseId)}<button class="primary" type="submit">Xem báo cáo</button></form><div class="work-presets">${views.filter((x) => x.kind === "report").map((v) => button(v.name, "load-view", v.id)+button("Xóa mẫu", "delete-view", v.id)).join("")}</div><div data-work-metrics></div><section class="panel pad"><div class="actions">${button("Chọn cột & bộ lọc", "builder")}${button("Lưu báo cáo", "save-view")}${button("Lưu mẫu mới", "save-new-view")}${button("Tùy chỉnh dashboard", "dashboard")}${button(chartType === "bars" ? "Đổi sang đường" : "Đổi sang cột", "chart")}${can("export") ? button("Excel", "report-xlsx") + button("PDF", "report-pdf") : ""}</div><div data-work-chart></div><div data-work-result></div></section>`);
    await runReport();
  }
  async function runReport(next = false) {
    try {
      status("Đang tính báo cáo…");
      const d = inventory(), full = A.analyze(d, config), metricNames = { revenue: "Doanh thu", profit: "Lợi nhuận", inventoryValue: "Giá trị tồn", receivable: "Phải thu", payable: "Phải trả", cashIn: "Thu tiền", cashOut: "Chi tiền", cogs: "Giá vốn" };
      const metrics = $("[data-work-metrics]");
      if (metrics) metrics.innerHTML = '<div class="metrics">' + widgets.filter((k) => k in metricNames).map((k) => `<article class="metric"><span>${metricNames[k]}</span><strong>${e(display(full[k]))}</strong></article>`).join("") + "</div>";
      if (mode() === "live") {
        const r = await rpc("report.run", { ...config, offset: next ? reportOffset : 0, limit: 100, ...next ? { revision: reportRevision } : {} });
        columns = r.columns;
        rows = next ? rows.concat(r.rows) : r.rows;
        reportTotal = r.total;
        reportOffset = r.nextOffset;
        reportRevision = r.revision;
      } else {
        const r = A.buildReport(d, config);
        columns = r.columns;
        rows = r.rows;
        reportTotal = r.total;
        reportOffset = null;
      }
      if ($("[data-work-chart]")) $("[data-work-chart]").innerHTML = chart(rows);
      if ($("[data-work-result]")) $("[data-work-result]").innerHTML = table(columns, rows) + `<p>${rows.length}/${reportTotal} dòng${full.issues.length ? " · " + full.issues.map((x) => e(x.message)).join("; ") : ""}</p>` + (reportOffset !== null ? button("Tải thêm", "more-report") : "");
      status("Báo cáo chốt đến " + full.to + ". Dự báo Holt và tồn an toàn là ước tính từ lịch sử quan sát.");
    } catch (err) {
      status(err.message, true);
    }
  }
  async function allReportRows() {
    if (!can("export")) throw Error("Không có quyền xuất dữ liệu");
    if (mode() === "demo") return A.buildReport(inventory(), config).rows;
    let out = [], offset = 0, revision;
    do {
      const r = await rpc("report.run", { ...config, offset, limit: 200, ...revision === void 0 ? {} : { revision } });
      revision = r.revision;
      columns = r.columns;
      out.push(...r.rows);
      offset = r.nextOffset;
    } while (offset !== null);
    return out;
  }
  async function act(action, id) {
    if (busy) return;
    if (action === "stop-camera") {
      stop();
      return;
    }
    if (action === "camera") {
      stop();
      if (!navigator.mediaDevices?.getUserMedia) throw Error("Camera cần HTTPS và quyền truy cập; có thể nhập SKU hoặc dùng máy quét USB.");
      const reader = new BrowserMultiFormatReader();
      camera = await reader.decodeFromVideoDevice(void 0, $("[data-work-video]"), (r) => {
        if (r) try {
          scan(r.getText());
        } catch (err) {
          status(err.message, true);
        }
      });
      return;
    }
    if (action === "back" || action === "cancel-form") {
      await paint();
      return;
    }
    if (action === "new-order") {
      orderForm(section === "commerce-purchase" ? "PURCHASE" : "SALE");
      return;
    }
    if (action === "detail") {
      detail(id);
      return;
    }
    if (action === "more-orders") {
      await loadOrders(true);
      drawOrders();
      return;
    }
    if (action === "add-line") {
      $("[data-work-lines]").insertAdjacentHTML("beforeend", line());
      return;
    }
    if (action === "remove-line") {
      if ($("[data-work-lines]").children.length > 1) globalThis.document.activeElement.closest(".work-line")?.remove();
      return;
    }
    if (action === "scan") {
      scan($("[name=barcode]").value.trim());
      $("[name=barcode]").value = "";
      return;
    }
    if (["fulfill", "return"].includes(action)) {
      const [orderId, lineId] = id.split(":"), o = orders.find((x) => x.id === orderId), l = o.lines.find((x) => x.id === lineId);
      form(action === "fulfill" ? "Giao / nhận hàng" : "Trả hàng", action, input("quantity", "Số lượng", action === "fulfill" ? l.quantity - l.fulfilled : l.fulfilled - l.returned, "number", true), id);
      return;
    }
    if (action === "payment" || action === "refund") {
      form(action === "payment" ? "Thanh toán" : "Hoàn tiền", action, input("amount", "Số tiền", 0, "number", true) + select("method", "Phương thức", [{ id: "cash", name: "Tiền mặt" }, { id: "bank", name: "Chuyển khoản" }, { id: "other", name: "Khác" }]), id);
      return;
    }
    if (action === "cancel-order") {
      form("Xác nhận hủy đơn chưa giao", "cancel-order", "<p>Chỉ đơn chưa giao/nhận hàng mới được hủy.</p>", id);
      return;
    }
    if (action === "new-price") {
      form("Bảng giá mới", "price", select("productId", "Sản phẩm", inventory().products) + select("type", "Loại giá", [{ id: "retail", name: "Bán lẻ" }, { id: "wholesale", name: "Bán sỉ" }, { id: "group", name: "Theo nhóm" }]) + input("group", "Nhóm khách") + input("price", "Giá", 0, "number", true) + input("from", "Hiệu lực từ", M.day((/* @__PURE__ */ new Date()).toISOString()), "date", true) + input("to", "Đến ngày", "", "date"));
      return;
    }
    if (action === "new-partner") {
      form("Đối tác kinh doanh", "partner", select("kind", "Loại", [{ id: "customers", name: "Khách hàng" }, { id: "suppliers", name: "Nhà cung cấp" }]) + input("code", "Mã", "", "text", true) + input("name", "Tên", "", "text", true) + input("phone", "Điện thoại") + input("email", "Email", "", "email") + input("creditLimit", "Hạn mức tín dụng", 0, "number") + input("terms", "Số ngày thanh toán", 0, "number"));
      return;
    }
    if (action === "order-xlsx" || action === "order-pdf") {
      const o = orders.find((x) => x.id === id), rs = o.lines.map((x) => ({ ...x, name: inventory().products.find((p) => p.id === x.productId)?.name })), cs = ["name", "quantity", "fulfilled", "returned", "price", "cost"];
      if (action === "order-xlsx") exportXlsx(cs, rs, o.code);
      else await exportPdf(o.code, cs, rs, o.code);
      return;
    }
    if (action === "analytics") {
      globalThis.StorvexNavigate("analytics");
      return;
    }
    if (action === "operation-help") {
      status("Nếu thao tác cần duyệt, hệ thống tự tạo yêu cầu khi gửi. Theo dõi và thực hiện kế hoạch đã duyệt trong Tài khoản & quyền → Phê duyệt.");
      return;
    }
    if (action === "more-report") {
      await runReport(true);
      return;
    }
    if (action === "chart") {
      chartType = chartType === "bars" ? "line" : "bars";
      $("[data-work-chart]").innerHTML = chart(rows);
      return;
    }
    if (action === "report-xlsx" || action === "report-pdf") {
      const rs = await allReportRows();
      if (action === "report-xlsx") exportXlsx(columns, rs, "Storvex-" + config.type);
      else await exportPdf(reportTypes[config.type], columns, rs, "Storvex-" + config.type);
      return;
    }
    if (action === "builder") {
      const all = A.analyze(inventory(), config)[config.type], keys = Object.keys(all[0] || {});
      form("Thiết kế báo cáo", "builder", `<fieldset><legend>Cột hiển thị</legend>${keys.map((k) => `<label class="check"><input type="checkbox" name="columns" value="${e(k)}" ${!config.columns.length || config.columns.includes(k) ? "checked" : ""}> ${e(fieldLabel(k))}</label>`).join("")}</fieldset>${select("filterField", "Lọc theo", [{ id: "", name: "Không lọc" }, ...keys.map((id2) => ({ id: id2, name: fieldLabel(id2) }))], config.filters[0]?.field)}${select("filterOp", "Điều kiện", [{ id: "contains", name: "Có chứa" }, { id: "eq", name: "Bằng" }, { id: "gte", name: "Lớn hơn hoặc bằng" }, { id: "lte", name: "Nhỏ hơn hoặc bằng" }], config.filters[0]?.op)}${input("filterValue", "Giá trị lọc", config.filters[0]?.value)}${select("sortField", "Sắp xếp", [{ id: "", name: "Mặc định" }, ...keys.map((id2) => ({ id: id2, name: fieldLabel(id2) }))], config.sort?.field)}<label class="check"><input type="checkbox" name="desc" ${config.sort?.desc ? "checked" : ""}> Giảm dần</label>`);
      return;
    }
    if(action==="save-new-view"){activeView=null;form("Lưu mẫu mới","save-view",input("name","Tên mẫu","","text",true));return;}
    if(action==="delete-view"){form("Xóa mẫu báo cáo","delete-view","<p>Xóa mẫu đã chọn khỏi danh sách cá nhân?</p>",id);return;}
    if (action === "save-view") {
      form(activeView?"Cập nhật mẫu báo cáo":"Lưu mẫu báo cáo", "save-view", input("name", "Tên mẫu", activeView?.name||"", "text", true));
      return;
    }
    if (action === "load-view") {
      const v = views.find((x) => x.id === id);
      config = v.config;activeView=v;
      await reportHome();
      return;
    }
    if (action === "dashboard") {
      form("Tùy chỉnh dashboard", "dashboard", `<fieldset><legend>Chỉ tiêu hiển thị</legend>${["revenue", "profit", "inventoryValue", "receivable", "payable", "cashIn", "cashOut", "cogs"].map((k) => `<label class="check"><input type="checkbox" name="widgets" value="${k}" ${widgets.includes(k) ? "checked" : ""}> ${e(fieldLabel(k))}</label>`).join("")}</fieldset>`);
      return;
    }
  }
  async function submit(f) {
    if (busy) return;
    busy = true;
    const values = Object.fromEntries(new FormData(f)), kind = f.dataset.workForm, id = f.dataset.id;
    try {
      status("Đang xử lý…");
      if (kind === "report") {
        config = { ...config, ...values, columns: config.type === values.type ? config.columns : [], filters: config.type === values.type ? config.filters : [] };
        await runReport();
        return;
      }
      if (kind === "builder") {
        config.columns = [...f.querySelectorAll("[name=columns]:checked")].map((x) => x.value);
        if(!config.columns.length)throw Error("Chọn ít nhất một cột hiển thị.");
        config.filters = values.filterField ? [{ field: values.filterField, op: values.filterOp, value: values.filterValue }] : [];
        config.sort = values.sortField ? { field: values.sortField, desc: f.elements.desc.checked } : null;
        await reportHome();
        return;
      }
      if(kind==='delete-view'){const old=views.find(v=>v.id===id);if(mode()==='live')await rpc('report.view.save',{id:old.id,version:old.version,name:old.name,config:old.config,deleted:true});else localStorage.setItem('storvex-report-views',JSON.stringify(views.filter(v=>v.id!==id)));if(activeView?.id===id)activeView=null;await reportHome();return;}
      if (kind === "save-view" || kind === "dashboard") {
        const dashboard = kind === "dashboard", old = dashboard ? views.find((x) => x.kind === "dashboard") : activeView, value = { id: old?.id, name: dashboard ? "Dashboard cá nhân" : values.name, version: old?.version, config: dashboard ? { widgets: [...f.querySelectorAll("[name=widgets]:checked")].map((x) => x.value) } : config };
        if (mode() === "live") await rpc(dashboard ? "dashboard.save" : "report.view.save", value);
        else {
          const list = views.filter((x) => x.id !== old?.id);
          list.push({ ...value, id: value.id || crypto.randomUUID(), kind: dashboard ? "dashboard" : "report" });
          localStorage.setItem("storvex-report-views", JSON.stringify(list));
        }
        await reportHome();
        return;
      }
      if (kind === "order" || kind === "pos") {
        const lines = [...f.querySelectorAll(".work-line")].filter((row) => row.querySelector("[name=productId]").value).map((row) => ({ productId: row.querySelector("[name=productId]").value, quantity: Number(row.querySelector("[name=quantity]").value), price: Number(row.querySelector("[name=price]").value), discount: Number(row.querySelector("[name=discount]").value), locationId: values.locationId }));
        stop();
        await mutate(kind === "pos" ? "commercial.pos" : "commercial.order", { ...values, lines, freight: Number(values.freight || 0), freightPaid: !!f.elements.freightPaid?.checked, paid: Number(values.paid || 0) });
        return;
      }
      if (kind === "fulfill") {
        const [orderId, lineId] = id.split(":");
        await mutate("commercial.fulfill", { id: orderId, lines: [{ id: lineId, quantity: Number(values.quantity) }] });
        return;
      }
      if (kind === "return") {
        const [orderId, lineId] = id.split(":");
        await mutate("commercial.return", { id: orderId, lineId, quantity: Number(values.quantity) });
        return;
      }
      if (kind === "payment" || kind === "refund") {
        await mutate("commercial." + kind, { id, amount: Number(values.amount), method: values.method });
        return;
      }
      if (kind === "cancel-order") {
        await mutate("commercial.cancel", { id });
        return;
      }
      if (kind === "price") {
        await mutate("commercial.price", { ...values, price: Number(values.price) });
        return;
      }
      if (kind === "partner") {
        await mutate("commercial.partner", { kind: values.kind, partner: { code: values.code, name: values.name, phone: values.phone, email: values.email, active: true }, creditLimit: Number(values.creditLimit), terms: Number(values.terms) });
        return;
      }
    } catch (err) {
      status(err.message, true);
    } finally {
      busy = false;
    }
  }
  async function mount(node, route, targetId) {
    stop();
    host = node;
    section = route;
    if (!host) return;
    if (!host.dataset.workBound) {
      host.dataset.workBound = "1";
      host.addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-work]");
        if (b) act(b.dataset.work, b.dataset.id).catch((err) => status(err.message, true));
      });
      host.addEventListener("submit", (ev) => {
        if (ev.target.matches("[data-work-form]")) {
          ev.preventDefault();
          ev.stopPropagation();
          submit(ev.target);
        }
      });
      host.addEventListener("change", (ev) => {
        if (ev.target.name === "warehouseId" && $("[name=locationId]")) {
          $("[name=locationId]").innerHTML = inventory().locations.filter((x) => x.active && x.warehouseId === ev.target.value).map((x) => `<option value="${e(x.id)}">${e(x.name)}</option>`).join("");
        }
        if (ev.target.name === "productId") {
          const p = inventory().products.find((x) => x.id === ev.target.value);
          if (p) ev.target.closest(".work-line").querySelector("[name=price]").value = M.priceFor(inventory(), p.id);
        }
      });
      host.addEventListener("keydown", (ev) => {
        if (ev.target.name === "barcode" && ev.key === "Enter") {
          ev.preventDefault();
          try {
            scan(ev.target.value.trim());
            ev.target.value = "";
          } catch (err) {
            status(err.message, true);
          }
        }
      });
      host.addEventListener("input", (ev) => {
        if (ev.target.matches("[data-work-search]")) {
          const q = ev.target.value.toLocaleLowerCase("vi");
          $("[data-order-list]").innerHTML = table(["code", "kind", "status", "warehouseId", "partnerId"], orders.filter((x) => JSON.stringify(x).toLocaleLowerCase("vi").includes(q)), (o) => button("Chi tiết", "detail", o.id));
        }
      });
    }
    try {
      await paint();
      if(targetId)detail(targetId);
      if (section === "commerce-pos" && mode() === "live" && can("barcode")) {
        const data = await rpc("barcode.list");
        barcodeIndex = globalThis.StorvexBarcode.catalog(inventory().products, data.rows);
      }
    } catch (err) {
      shell("Không tải được dữ liệu", '<div class="panel pad">' + e(err.message) + "</div>", button("Thử lại", "back"));
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  return { mount, stop };
}
