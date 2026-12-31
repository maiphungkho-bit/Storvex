import "./core.js";
import "./warehouse-core.js";
import "./commercial-core.js";
import "./analytics-core.js";
import "./automation-core.js";
import { download } from "./report-export.js";
const A = globalThis.StorvexAutomation, e = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const types = { inventory: "Tồn kho", expiry: "Hạn sử dụng", slow: "Chậm luân chuyển", debt: "Công nợ", approval: "Phê duyệt", event: "Sự kiện", schedule: "Định kỳ" }, states = { PENDING: "Chờ", RUNNING: "Đang chạy", WAITING: "Chờ kênh gửi", DISPATCHING: "Đang gửi", DONE: "Hoàn thành", RETRY: "Chờ thử lại", PAUSED: "Tạm dừng", CANCELLED: "Đã hủy", UNKNOWN: "Chưa rõ kết quả", FAILED: "Thất bại" };
export function createAutomation({ api, inventory, mode, notify }) {
  let host, tab = "inbox", overview, rows = [], offset = 0, next = null, filter = {}, editing = null, formRule = null, formTemplate = null, busy = false, generation = 0, requestId = null;
  const rpc = (command, data = {}, rid = crypto.randomUUID()) => api("execute", { command, data, requestId: rid });
  const b = (text, act, id = "", cls = "secondary") => `<button type="button" class="${cls}" data-auto="${act}" data-id="${e(id)}">${e(text)}</button>`;
  const input = (n, t, v = "", type = "text") => `<label>${e(t)}<input name="${n}" type="${type}" value="${e(v)}"></label>`;
  const opts = (xs, v) => xs.map((x) => {
    const [id, name] = Array.isArray(x) ? x : [x.id, x.name];
    return `<option value="${e(id)}" ${String(v) === String(id) ? "selected" : ""}>${e(name)}</option>`;
  }).join("");
  const sel = (n, t, x, v = "") => `<label>${e(t)}<select name="${n}">${opts(x, v)}</select></label>`;
  const checks = (n, t, x, v = []) => `<fieldset><legend>${e(t)}</legend><div class="auto-checks">${x.map((z) => `<label class="check"><input type="checkbox" name="${n}" value="${e(z.id)}" ${v.includes(z.id) ? "checked" : ""}>${e(z.name)}</label>`).join("")}</div></fieldset>`;
  const foot = () => `<footer class="dialog-footer">${b("Hủy", "cancel")}<button class="primary" type="submit">Lưu</button></footer>`;
  const tabs = () => [["inbox", "Thông báo"], ["preferences", "Tùy chọn"], ["proposals", "Đề xuất nhập"], ["lots", "Lô & hạn dùng"], ["reports", "Báo cáo tự động"], ["jobs", "Tác vụ & lịch sử"], ...overview?.manager ? [["rules", "Quy tắc & lịch"], ["templates", "Mẫu thông báo"], ["settings", "Vận hành"], ["diagnostics","Chẩn đoán gửi"]] : []];
  function shell(body) {
    host.innerHTML = `<header class="welcome"><div><span class="eyebrow">STORVEX / AUTOMATION</span><h1>Tự động hóa & thông báo</h1></div>${b("Làm mới", "refresh")}</header><nav class="auto-tabs" aria-label="Tự động hóa">${tabs().map(([id, n]) => b(n, "tab", id, tab === id ? "primary" : "secondary")).join("")}</nav><p data-auto-status role="status" aria-live="polite"></p>${body}`;
  }
  function msg(s, bad = false) {
    const n = host?.querySelector("[data-auto-status]");
    if (n) {
      n.textContent = s;
      n.className = bad ? "form-error" : "";
    } else notify(s, bad);
  }
  function pager() {
    return `<div class="pager">${offset ? b("Trước", "prev") : ""}<span>Trang ${Math.floor(offset / 50) + 1}</span>${next != null ? b("Sau", "next") : ""}</div>`;
  }
  function cell(r,k){if(k==='productId')return inventory().products.find(p=>p.id===r[k])?.name||r[k];if(k==='warehouseId')return inventory().warehouses.find(w=>w.id===r[k])?.name||r[k];if(k==='kind')return {notify:'Thông báo',reorder:'Đề xuất nhập',email:'Email',push:'Push',report:'Báo cáo',backup:'Sao lưu'}[r[k]]||r[k];if(k==='active')return r[k]?'Bật':'Tắt';return k==='status'?states[r[k]]||r[k]:r[k];}
  function table(cols, rs, acts) {
    return rs.length ? `<div class="table-wrap"><table><thead><tr>${cols.map(([k, n]) => `<th>${e(n)}</th>`).join("")}<th>Thao tác</th></tr></thead><tbody>${rs.map((r) => `<tr>${cols.map(([k, n]) => `<td data-label="${e(n)}">${e(cell(r,k))}</td>`).join("")}<td data-label="Thao tác">${acts(r)}</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">Chưa có dữ liệu phù hợp.</div>';
  }
  async function load() {
    editing = null;
    requestId = null;
    const mine = ++generation;
    if (mode() !== "live") {
      shell('<section class="panel pad"><h2>Tự động hóa chạy phía máy chủ</h2><p>Chế độ demo không gửi email, Push hoặc chạy lịch nền. Cấu hình Live và migration V1.8.0 để sử dụng. Mọi dữ liệu demo cũ được giữ.</p></section>');
      return;
    }
    shell('<div class="empty">Đang tải…</div>');
    try {
      const o = await rpc("automation.overview");
      if (mine !== generation) return;
      overview = o;
      let body = "";
      if (tab === "inbox") {
        const r = await rpc("notifications.list", { ...filter, offset, limit: 50 });
        rows = r.rows;
        next = r.nextOffset;
        body = `<form data-auto-form="filter" class="auto-filters">${input("q", "Tìm thông báo", filter.q)}${sel("kind", "Loại", [["", "Tất cả"], ...Object.entries(types)], filter.kind)}${input("from", "Từ ngày", filter.from, "date")}${input("to", "Đến ngày", filter.to, "date")}<label class="check"><input type="checkbox" name="unread" ${filter.unread ? "checked" : ""}>Chưa đọc</label><button class="primary">Lọc</button></form><div class="actions">${b("Đánh dấu tất cả đã đọc", "read-all")}<span>${r.unread} chưa đọc</span></div><div class="auto-inbox">${rows.length ? rows.map((n) => `<article class="panel pad ${n.read ? "" : "auto-unread"}"><span class="tag">${e(types[n.kind] || "Hệ thống")}</span><h3>${e(n.title)}</h3><p>${e(n.body)}</p><small>${e(new Date(n.at).toLocaleString("vi-VN"))}</small><div class="actions">${b("Mở nghiệp vụ", "open", n.id)}${!n.read ? b("Đã đọc", "read", n.id) : ""}</div></article>`).join("") : '<div class="empty">Chưa có thông báo.</div>'}</div>${pager()}`;
      } else if (tab === "rules") {
        rows = o.rules;
        body = `<div class="actions">${b("Thêm quy tắc", "rule-new", "", "primary")}${b("Kiểm tra & chạy hàng đợi", "tick")}</div>${table([["name", "Quy tắc"], ["type", "Loại"], ["active", "Bật"], ["version", "Phiên bản"]], rows, (r) => b("Sửa", "rule-edit", r.id) + b("Sao chép", "rule-copy", r.id) + b("Chạy ngay", "rule-run", r.id) + b(r.active ? "Tắt" : "Bật", "rule-toggle", r.id))}`;
      } else if (tab === "jobs") {
        const r = await rpc("automation.jobs", { offset, limit: 50, status: filter.jobStatus || "" });
        rows = r.rows;
        next = r.nextOffset;
        body = `<form data-auto-form="jobs-filter">${sel("jobStatus", "Trạng thái", [["", "Tất cả"], ...Object.entries(states)], filter.jobStatus)}<button class="primary">Lọc</button></form>${table([["kind", "Loại"], ["status", "Trạng thái"], ["attempts", "Lần chạy"], ["at", "Tạo lúc"], ["nextAt", "Lần kế"], ["completedAt", "Hoàn tất"], ["error", "Chi tiết"],["pushAccepted","Push được nhà cung cấp chấp nhận"],["pushExpired","Subscription hết hiệu lực"]], rows, (r2) => o.manager ? ["FAILED", "UNKNOWN", "PAUSED"].includes(r2.status) ? b("Thử lại", "job-retry", r2.id) : ["PENDING", "RETRY", "WAITING"].includes(r2.status) ? b("Tạm dừng", "job-pause", r2.id) + b("Hủy", "job-cancel", r2.id) : "" : "")}${pager()}`;
      } else if (tab === "proposals") {
        const r = await rpc("automation.proposals", { offset, limit: 50 });
        rows = r.rows;
        next = r.nextOffset;
        body = "<p>Đề xuất không làm tăng tồn kho. Tạo đơn mua theo quy trình hiện hành, sau đó đóng đề xuất.</p>" + table([["productId", "Sản phẩm"], ["warehouseId", "Kho"], ["quantity", "Cần nhập"], ["physical", "Tồn"], ["incoming", "Đang về"], ["reserved", "Cam kết"], ["status", "Trạng thái"]], rows, (r2) => r2.status === "OPEN" ? b("Xem & xử lý", "proposal", r2.id) : "") + pager();
      } else if (tab === "lots") {
        const r = await rpc("automation.lots", { offset, limit: 50 });
        rows = r.rows;
        next = r.nextOffset;
        body = "<p>FEFO dùng hạn gần nhất trước. Hàng cũ chưa gắn hạn hiển thị là chưa theo dõi. Gắn lô cho dòng nhập còn chưa phát sinh xuất; không sửa hồi tố lô đã xuất.</p>" + table([["productId", "Sản phẩm"], ["warehouseId", "Kho"], ["lotCode", "Mã lô"], ["expiry", "Hạn dùng"], ["quantity", "Còn lại"]], rows, (r2) => b("Gắn lô / hạn", "lot-edit", r2.ledgerId)) + pager();
      } else if (tab === "reports") {
        const r = await rpc("automation.reports", { offset, limit: 50 });
        rows = r.rows;
        next = r.nextOffset;
        body = "<p>Bản xuất riêng theo quyền lúc tạo. Nếu quyền thay đổi, cần tạo lại báo cáo.</p>" + table([["name", "Báo cáo"], ["at", "Tạo lúc"]], rows, (r2) => b("Tải xuống", "report-download", r2.id)) + pager();
      } else if (tab === "templates") {
        rows = o.templates;
        body = `<p>Biến hỗ trợ: ${A.vars.map((x) => "{{" + x + "}}").join(", ")}. Nội dung email luôn được escape HTML.</p>${b("Thêm mẫu", "template-new", "", "primary")}${table([["name", "Mẫu"], ["title", "Tiêu đề"], ["body", "Nội dung"]], rows, (r) => b("Sửa", "template-edit", r.id) + b("Gửi thử cho tôi", "template-test", r.id))}`;
      } else if (tab === "preferences") {
        body = prefForm(o.preferences);
        const r = await rpc("automation.subscriptions");
        body += `<section class="panel pad"><h2>Thiết bị Push</h2><p>Chỉ đăng ký sau khi bấm nút và cấp quyền trình duyệt. Mobile/PWA tùy nền tảng hỗ trợ.</p>${b("Bật Push trên thiết bị này", "push-register")}${table([["device", "Thiết bị"], ["active", "Hoạt động"]], r.rows, (r2) => r2.active ? b("Thu hồi", "push-revoke", r2.id) : "")}</section>`;
      } else if(tab==="diagnostics"){
        const r=await rpc("automation.diagnostics");
        body=`<section class="panel pad"><h2>Chẩn đoán kênh gửi</h2><p>Kiểm tra lúc ${e(r.checkedAt)} · trigger: ${e(r.trigger??"chưa xác minh")} · quota email còn: ${e(r.quota??"chưa xác minh")} · dispatcher: ${r.dispatcherConfigured?"có URL":"chưa cấu hình"}</p><p>Trạng thái UNKNOWN cần kiểm tra thủ công, không tự gửi lại. Cấu hình URL không đồng nghĩa kết nối thành công.</p>${table([["name","Kênh / trạng thái"],["count","Số tác vụ"]],Object.entries(r.channels).map(([name,count])=>({name,count})))}</section>`;
      } else if (tab === "settings") {
        const s = o.settings;
        body = `<form data-auto-form="settings" class="panel pad"><h2>Vận hành</h2><label class="check"><input type="checkbox" name="paused" ${s.paused ? "checked" : ""}>Tạm dừng bộ lập lịch</label>${sel("expiryPolicy", "Khi FEFO chọn lô hết hạn", [["warn", "Cảnh báo khi xuất"], ["block", "Chặn xuất"]], s.expiryPolicy)}<p>Scheduler: ${e(o.scheduler?.at || "Chưa chạy")}. Cần cài trigger trong Apps Script một lần; lịch sử dụng giờ Việt Nam.</p><p>Kênh: Email ${o.channels.email ? "có dịch vụ" : "chưa có"} · Dispatcher ${o.channels.dispatcher ? "đã cấu hình URL" : "chưa cấu hình URL"}.</p>${foot()}</form><section class="panel pad"><h3>Dọn dữ liệu</h3><p>Xóa tác vụ hoàn thành/hủy, thông báo đã đọc và tín hiệu đã đóng quá 90 ngày. Giữ audit bảo mật và tác vụ lỗi/chưa rõ.</p>${b("Xem xác nhận dọn dữ liệu", "cleanup")}</section>`;
      }
      if (mine !== generation) return;
      shell(body);
    } catch (err) {
      if (mine === generation) {
        shell('<div class="empty">Không tải được dữ liệu. Kiểm tra kết nối, quyền và migration.</div>');
        msg(err.message, true);
      }
    }
  }
  function prefForm(p) {
    return `<form data-auto-form="preferences" class="panel pad"><h2>Tùy chọn nhận thông báo</h2><div class="table-wrap"><table><thead><tr><th>Loại</th><th>App</th><th>Email</th><th>Push</th></tr></thead><tbody>${Object.entries({ ...types, system: "Hệ thống" }).map(([id, n]) => `<tr><td>${e(n)}</td>${["app", "email", "push"].map((ch) => `<td><input aria-label="${e(n + " " + ch)}" type="checkbox" name="${id}-${ch}" ${p.channels[id][ch] ? "checked" : ""}></td>`).join("")}</tr>`).join("")}</tbody></table></div><label class="check"><input name="quiet" type="checkbox" ${p.quiet.enabled ? "checked" : ""}>Không làm phiền Email/Push (thông báo App vẫn lưu)</label><div class="form-grid">${input("quietFrom", "Từ giờ", p.quiet.from, "time")}${input("quietTo", "Đến giờ", p.quiet.to, "time")}</div>${foot()}</form>`;
  }
  function ruleForm(r = {}) {
    formRule = { ...r };
    requestId = crypto.randomUUID();
    editing = "rule";
    const schedule = r.schedule || { frequency: "daily", time: "07:00", weekday: 1, day: 1 }, o = r.options || {};
    const conditions = r.conditions || [], rec = r.recipients || {};
    shell(`<form data-auto-form="rule" class="panel pad"><h2>${r.id ? "Sửa" : "Thêm"} quy tắc</h2><div class="form-grid">${input("name", "Tên quy tắc", r.name)}${sel("type", "Khi / loại cảnh báo", Object.entries(types), r.type || "inventory")}${sel("warehouseId", "Kho", [{ id: "", name: "Các kho người nhận được phép" }, ...overview.warehouses], r.warehouseId)}${sel("templateId", "Mẫu thông báo", overview.templates, r.templateId || "default")}${sel("frequency", "Lịch chạy", [["hourly", "Mỗi giờ"], ["daily", "Hằng ngày"], ["weekly", "Hằng tuần"], ["monthly", "Hằng tháng"]], schedule.frequency)}${input("time", "Giờ (Việt Nam)", schedule.time, "time")}${sel("weekday", "Thứ", [[1, "Thứ Hai"], [2, "Thứ Ba"], [3, "Thứ Tư"], [4, "Thứ Năm"], [5, "Thứ Sáu"], [6, "Thứ Bảy"], [0, "Chủ nhật"]], schedule.weekday ?? 1)}${input("day", "Ngày trong tháng", schedule.day || 1, "number")}${input("days", "Ngưỡng ngày (hạn dùng / tuổi tồn / công nợ)", o.days ?? 30, "number")}${input("target", "Tồn mục tiêu", o.target ?? 50, "number")}${input("near", "Biên sắp thiếu", o.near ?? 0, "number")}${input("remindHours", "Nhắc lại sau (giờ)", o.remindHours ?? 24, "number")}${input("approvalHours", "Hạn duyệt (giờ)", o.approvalHours ?? 24, "number")}${input("escalateHours", "Cảnh báo cấp quản lý sau (giờ)", o.escalateHours ?? 72, "number")}${input("priority", "Ưu tiên (0–9)", o.priority ?? 5, "number")}</div><p>Ngưỡng tồn lấy từ định mức từng sản phẩm/kho; tồn dự kiến = tồn thực + đang về − cam kết. Sự kiện được xử lý ở lần tick kế tiếp.</p><fieldset><legend>Nếu thỏa điều kiện</legend>${sel("logic", "Kết hợp", [["AND", "Tất cả (AND)"], ["OR", "Một trong (OR)"]], r.logic || "AND")}<div data-conditions>${conditions.map(conditionRow).join("")}</div>${b("Thêm điều kiện", "condition-add")}</fieldset>${checks("actions", "Thực hiện", [{ id: "notify", name: "Thông báo" }, { id: "reorder", name: "Đề xuất nhập (chỉ cảnh báo tồn)" }, { id: "report", name: "Xuất báo cáo" }, { id: "backup", name: "Backup (super admin)" }], r.actions || ["notify"])}${checks("channels", "Kênh", [{ id: "app", name: "Trong app" }, { id: "email", name: "Email" }, { id: "push", name: "Push" }], Object.keys(r.channels || { app: true }).filter((k) => (r.channels || { app: true })[k]))}${checks("userIds", "Người nhận", overview.users, rec.userIds || [])}${input("emailList", "Hoặc email tài khoản (cách nhau bằng dấu phẩy)", (rec.emailList || []).join(", "))}${checks("roleIds", "Theo vai trò", overview.roles, rec.roleIds || [])}${checks("departmentIds", "Theo phòng ban", overview.departments, rec.departmentIds || [])}${checks("groupIds", "Theo nhóm", overview.groups, rec.groupIds || [])}<fieldset><legend>Nếu xuất báo cáo</legend><div class="form-grid">${sel("reportType", "Báo cáo", [["inventory", "Tồn kho"], ["rows", "Mua bán"], ["debts", "Công nợ"], ["aging", "Tuổi tồn"], ["forecast", "Dự báo"], ["cash", "Dòng tiền"]], r.report?.type || "inventory")}${sel("reportFormat", "Định dạng", [["xlsx", "Excel"], ["pdf", "PDF"]], r.report?.format || "xlsx")}${sel("period", "Kỳ", [["current", "Hiện tại"], ["yesterday", "Hôm qua"], ["last7", "7 ngày"], ["previousMonth", "Tháng trước"]], r.report?.period || "current")}</div></fieldset><label class="check"><input type="checkbox" name="active" ${r.active !== false ? "checked" : ""}>Đang bật</label><div class="actions">${b("Chạy thử điều kiện (không gửi)", "preview")}</div><div data-preview></div>${foot()}</form>`);
  }
  function conditionRow(c = {}) {
    return `<div class="auto-condition">${sel("field", "Trường", A.fields.map((x) => [x, x]), c.field || "quantity")}${sel("op", "So sánh", [["eq", "="], ["ne", "≠"], ["gt", ">"], ["gte", "≥"], ["lt", "<"], ["lte", "≤"], ["contains", "Chứa"]], c.op || "lte")}${input("value", "Giá trị", c.value ?? 0)}${b("Bỏ", "condition-remove")}</div>`;
  }
  function readRule(form) {
    const f = new FormData(form), checked = (n) => f.getAll(n), num = (n) => Number(f.get(n));
    return { ...formRule, name: f.get("name"), type: f.get("type"), warehouseId: f.get("warehouseId"), templateId: f.get("templateId"), active: f.has("active"), logic: f.get("logic"), conditions: [...form.querySelectorAll(".auto-condition")].map((el) => ({ field: el.querySelector("[name=field]").value, op: el.querySelector("[name=op]").value, value: el.querySelector("[name=value]").value })), schedule: { frequency: f.get("frequency"), time: f.get("time"), weekday: num("weekday"), day: num("day") }, options: { ...formRule.options, days: num("days"), target: num("target"), near: num("near"), remindHours: num("remindHours"), approvalHours: num("approvalHours"), escalateHours: num("escalateHours"), priority: num("priority") }, actions: checked("actions"), channels: Object.fromEntries(["app", "email", "push"].map((x) => [x, checked("channels").includes(x)])), recipients: { ...Object.fromEntries(["userIds", "roleIds", "groupIds", "departmentIds"].map((n) => [n, checked(n)])), emailList: String(f.get("emailList") || "").split(",").map((x) => x.trim()).filter(Boolean) }, report: { type: f.get("reportType"), format: f.get("reportFormat"), period: f.get("period") } };
  }
  function confirm(kind, id, text, extra = "") {
    editing = { kind, id };
    shell(`<form data-auto-form="confirm" class="panel pad"><h2>Xác nhận</h2><p>${e(text)}</p>${extra}${foot()}</form>`);
  }
  async function click(ev) {
    const el = ev.target.closest("[data-auto]");
    if (!el || busy) return;
    const act = el.dataset.auto, id = el.dataset.id;
    try {
      if (act === "tab") {
        tab = id;
        offset = 0;
        filter = {};
        await load();
        return;
      }
      if (["refresh", "cancel"].includes(act)) {
        await load();
        return;
      }
      if (act === "next" || act === "prev") {
        offset = act === "next" ? next : Math.max(0, offset - 50);
        await load();
        return;
      }
      if (act === "rule-new") {
        ruleForm();
        return;
      }
      if (act === "rule-edit" || act === "rule-copy") {
        const r = rows.find((x) => x.id === id);
        ruleForm(act === "rule-copy" ? { ...r, id: void 0, version: void 0, name: r.name + " (bản sao)" } : r);
        return;
      }
      if (act === "condition-add") {
        host.querySelector("[data-conditions]").insertAdjacentHTML("beforeend", conditionRow());
        return;
      }
      if (act === "condition-remove") {
        el.closest(".auto-condition").remove();
        return;
      }
      if (act === "preview") {
        const r = await rpc("automation.rule.preview", readRule(host.querySelector("form")));
        host.querySelector("[data-preview]").textContent = r.total + " kết quả: " + r.rows.slice(0, 5).map((x) => x.title + " · " + x.text).join("; ");
        return;
      }
      if (act === "rule-toggle") {
        const r = rows.find((x) => x.id === id);
        await rpc("automation.rule.save", { ...r, active: !r.active });
      } else if (act === "rule-run") {
        confirm("rule-run", id, "Chạy ngay quy tắc này theo quyền hiện tại? Có thể tạo tác vụ gửi Email/Push.");
        return;
      } else if (act === "tick") {
        confirm("tick", "", "Kiểm tra điều kiện và xử lý tối đa 5 tác vụ? Các kênh đã cấu hình có thể gửi thật.");
        return;
      } else if (act === "read" || act === "read-all") {
        await rpc("notifications.read", act === "read" ? { id } : { all: true });
      } else if (act === "open") {
        const n = rows.find((x) => x.id === id);
        await rpc("notifications.read", { id });
        if (n.page === "approvals") {
          globalThis.StorvexOpenSecurity?.("approvals");
          return;
        }
        if (n.page.startsWith("automation-")) {
          tab = n.page.slice(11);
          await load();
          return;
        }
        await globalThis.StorvexOpenNotification?.(n.page, n.target);
        return;
      } else if (act.startsWith("job-")) {
        const j = rows.find((x) => x.id === id);
        confirm(act, id, j.status === "UNKNOWN" ? "Kết quả gửi chưa rõ. Chỉ gửi lại sau khi kiểm tra để tránh gửi trùng. Nhập RESEND để xác nhận." : "Xác nhận thay đổi trạng thái tác vụ?", j.status === "UNKNOWN" ? input("confirm", "Nhập RESEND") : "");
        return;
      } else if (act === "cleanup") {
        confirm("cleanup", "", "Xóa dữ liệu kết thúc quá 90 ngày? Audit bảo mật được giữ.");
        return;
      } else if (act === "lot-edit") {
        const x = rows.find((x2) => x2.ledgerId === id);
        editing = { kind: "lot", id };
        shell(`<form data-auto-form="lot" class="panel pad"><h2>Gắn lô / hạn sử dụng</h2><p>${e(x.productId)} · ${e(x.quantity)} còn lại</p>${input("lotCode", "Mã lô", x.lotCode)}${input("expiry", "Hạn dùng", x.expiry, "date")}${foot()}</form>`);
        return;
      } else if (act === "proposal") {
        const x = rows.find((x2) => x2.id === id);
        confirm("proposal-close", id, "Tạo đơn mua ở màn hình Mua hàng theo đề xuất " + x.quantity + " sản phẩm " + x.productId + ". Chỉ đóng đề xuất sau khi đã xử lý; thao tác này không ghi kho.");
        return;
      } else if (act === "template-new" || act === "template-edit") {
        const t = rows.find((x) => x.id === id) || {};
        formTemplate = t;
        editing = "template";
        shell(`<form data-auto-form="template" class="panel pad"><h2>Mẫu thông báo</h2>${input("name", "Tên mẫu", t.name)}${input("title", "Tiêu đề", t.title || "{{title}}")}<label>Nội dung<textarea name="body" rows="5">${e(t.body || "{{text}}")}</textarea></label><div class="actions">${b("Xem trước", "template-preview")}${b("Mẫu mặc định", "template-reset")}</div><p data-preview></p>${foot()}</form>`);
        return;
      } else if (act === "template-test") {
        confirm("template-test", id, "Tạo tác vụ gửi thử cho chính tài khoản này theo kênh đã bật trong tùy chọn?");
        return;
      } else if (act === "template-preview") {
        const f = new FormData(host.querySelector("form"));
        host.querySelector("[data-preview]").textContent = A.template(f.get("title"), { title: "Cảnh báo tồn kho" }) + " · " + A.template(f.get("body"), { text: "Sản phẩm mẫu còn 5", quantity: 5 });
        return;
      } else if (act === "template-reset") {
        host.querySelector("[name=title]").value = "{{title}}";
        host.querySelector("[name=body]").value = "{{text}}";
        return;
      } else if (act === "report-download") {
        const r = await rpc("automation.report.file", { id });
        download(new Blob([Uint8Array.from(atob(r.base64), (x) => x.charCodeAt(0))], { type: r.mime }), r.name);
        return;
      } else if (act === "push-register") {
        if (!("serviceWorker" in navigator) || !("PushManager" in window)) throw Error("Thiết bị chưa hỗ trợ Web Push; thử PWA/trình duyệt tương thích");
        const status = await api("status");
        if (!status.pushPublicKey) throw Error("Chưa cấu hình VAPID trên máy chủ");
        const permission = await Notification.requestPermission();
        if (permission !== "granted") throw Error("Chưa được cấp quyền thông báo");
        const reg = await navigator.serviceWorker.ready;
        const bytes = Uint8Array.from(atob(status.pushPublicKey.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
        let sub = await reg.pushManager.getSubscription();
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
        await rpc("automation.subscription.save", { subscription: sub.toJSON() });
      } else if (act === "push-revoke") await rpc("automation.subscription.revoke", { id });
      await load();
    } catch (err) {
      msg(err.message, true);
    }
  }
  async function submit(ev) {
    const form = ev.target;
    if (!form.dataset.autoForm) return;
    ev.preventDefault();
    if (busy) return;
    busy = true;
    form.querySelectorAll("button").forEach((x) => x.disabled = true);
    try {
      const f = new FormData(form), kind = form.dataset.autoForm;
      if (kind === "filter") {
        filter = { ...Object.fromEntries(f), unread: f.has("unread") };
        offset = 0;
      } else if (kind === "jobs-filter") {
        filter.jobStatus = f.get("jobStatus");
        offset = 0;
      } else if (kind === "rule") {
        await rpc("automation.rule.save", readRule(form), requestId);
      } else if (kind === "preferences") {
        const channels = Object.fromEntries([...Object.keys(types), "system"].map((t) => [t, Object.fromEntries(["app", "email", "push"].map((c) => [c, f.has(t + "-" + c)]))]));
        await rpc("notifications.preferences.save", { channels, quiet: { enabled: f.has("quiet"), from: f.get("quietFrom"), to: f.get("quietTo") }, version: overview.preferenceVersion });
      } else if (kind === "settings") await rpc("automation.settings.save", { paused: f.has("paused"), expiryPolicy: f.get("expiryPolicy"), version: overview.settings.version });
      else if (kind === "lot") await rpc("automation.lot.save", { ledgerId: editing.id, lotCode: f.get("lotCode"), expiry: f.get("expiry"), revision: inventory().revision });
      else if (kind === "template") await rpc("automation.template.save", { ...formTemplate, ...Object.fromEntries(f) });
      else if (kind === "confirm") {
        const { kind: k, id } = editing;
        if (k === "template-test") await rpc("automation.template.test", { templateId: id });
        else if (k === "rule-run") await rpc("automation.rule.run", { id });
        else if (k === "tick") await rpc("automation.tick");
        else if (k === "cleanup") await rpc("automation.cleanup", { confirm: "CLEANUP" });
        else if (k === "proposal-close") {
          const r = await rpc("automation.proposals");
          const p = r.rows.find((x) => x.id === id);
          await rpc("automation.proposal.close", { id, version: p.version });
        } else if (k.startsWith("job-")) await rpc("automation.job.control", { id, control: k.slice(4), confirm: f.get("confirm") });
      }
      await load();
      notify("Đã cập nhật");
    } catch (err) {
      msg(err.message, true);
      form.querySelectorAll("button").forEach((x) => x.disabled = false);
    } finally {
      busy = false;
    }
  }
  return { async mount(node, initial) {
    host = node;
    tab = initial || "inbox";
    offset = 0;
    host.onclick = click;
    host.onsubmit = submit;
    await load();
  }, stop() {
    generation++;
    host = null;
  }, async badge() {
    if (mode() !== "live" || document.hidden || !globalThis.StorvexIdentity?.user || globalThis.StorvexIdentity.user.mustChange) return;
    try {
      const r = await rpc("notifications.list", { limit: 1 });
      const n = document.querySelector("[data-unread]");
      if (n) n.textContent = r.unread ? String(r.unread) : "";
    } catch {
    }
  } };
}
