import "./security-core.js";
import QRCode from "qrcode";
const P = globalThis.StorvexSecurity;
const e = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const labels = { products: "Sản phẩm", categories: "Danh mục", units: "Đơn vị", suppliers: "Nhà cung cấp", customers: "Khách hàng", receipts: "Nhập kho", issues: "Xuất kho", inventory: "Tồn kho", warehouses: "Kho & vị trí", transfers: "Chuyển kho", commercial: "Mua bán & công nợ", barcode: "Barcode & QR", stocktake: "Kiểm kê", files: "Tài liệu", reports: "Báo cáo", audit: "Nhật ký", settings: "Cấu hình", security: "Người dùng & quyền", cost: "Giá vốn", salePrice: "Giá bán", contacts: "Liên hệ", export: "Xuất dữ liệu" };
const actLabels = { read: "Xem", create: "Thêm", update: "Sửa", delete: "Xóa", post: "Xác nhận", cancel: "Hủy", approve: "Duyệt", manage: "Quản trị" };
const scopeLabels = { all: "Toàn phạm vi kho", own: "Cá nhân tạo", assigned: "Được phân công", department: "Cùng phòng ban", team: "Cùng nhóm" };
export function currentCan(resource, action = "read", record, wh) {
  const a = globalThis.StorvexIdentity;
  if (!a?.user) return true;
  const hint = record || { createdBy: a.user.id, actor: a.user.id, assignedTo: [a.user.id], departmentId: a.user.departmentId, groupIds: a.user.groupIds };
  return P.can({ ...a.user, roleIds: ["effective"] }, { roles: [{ id: "effective", grants: a.grants }] }, resource, action, hint, wh);
}
globalThis.StorvexCan = currentCan;
export function createSecurityCenter({ api, inventory, mode, notify, onChanged }) {
  let dialog, tab = "profile", overview = null, rows = [], cursor = null, busy = false, prefs = null, editing = null;
  const rpc = (command, data = {}, requestId = crypto.randomUUID()) => api("execute", { command, data, requestId });
  const button = (text, action, id = "", cls = "secondary") => `<button type="button" class="${cls}" data-sec="${action}" data-id="${e(id)}">${e(text)}</button>`;
  const input = (name, label, value = "", type = "text", required = false) => `<label>${e(label)}<input name="${name}" type="${type}" value="${e(value)}" ${required ? "required" : ""}></label>`;
  const checks = (name, label, values, selected = []) => `<fieldset><legend>${e(label)}</legend><div class="sec-checks">${values.map((x) => `<label><input type="checkbox" name="${name}" value="${e(x.id)}" ${selected.includes(x.id) ? "checked" : ""}> ${e(x.name)}</label>`).join("")}</div></fieldset>`;
  const select = (name, label, values, value = "", blank = true) => `<label>${e(label)}<select name="${name}">${blank ? '<option value="">— Không chọn —</option>' : ""}${values.map((x) => `<option value="${e(x.id)}" ${value === x.id ? "selected" : ""}>${e(x.name)}</option>`).join("")}</select></label>`;
  const fields = () => dialog.querySelector("[data-sec-form]");
  const footer = (label = "Lưu") => `<footer class="dialog-footer">${button("Hủy", "cancel-edit")}<button class="primary" type="submit">${e(label)}</button></footer>`;
  function message(t, bad = false) {
    const node = dialog?.querySelector("[data-sec-status]");
    if (node) {
      node.textContent = t;
      node.classList.toggle("form-error", bad);
    } else notify(t, bad);
  }
  function shell(body) {
    const admin = currentCan("security", "manage"), tabs = [["profile", "Hồ sơ & bảo mật"], ["sessions", "Phiên đăng nhập"], ["devices", "Thiết bị"], ["loginHistory", "Lịch sử đăng nhập"], ["activity", "Hoạt động"], ["approvals", "Phê duyệt"], ["delegations", "Ủy quyền"], ...admin ? [["users", "Tài khoản"], ["roles", "Vai trò"], ["groups", "Nhóm"], ["departments", "Phòng ban"], ["assign", "Phân công"], ["audit", "Nhật ký bảo mật"], ["settings", "Chính sách"], ["workflows", "Luồng duyệt"]] : []];
    dialog.innerHTML = `<div class="dialog-head"><div><span class="eyebrow">STORVEX / ACCESS</span><h2>Người dùng & phân quyền</h2></div>${button("Đóng", "close")}</div><nav class="sec-tabs" aria-label="Quản lý tài khoản">${tabs.map(([id, t]) => button(t, "tab", id, id === tab ? "primary" : "secondary")).join("")}</nav><div class="dialog-body"><p role="status" aria-live="polite" data-sec-status></p>${body}</div>`;
  }
  function card(title, detail, actions = "") {
    return `<article class="sec-card"><div><strong>${e(title)}</strong><p class="muted">${e(detail)}</p></div><div class="actions">${actions}</div></article>`;
  }
  function form(title, html, kind, id = "", version = 0) {
    editing = { kind, id, version };
    shell(`<form data-sec-form="${kind}" data-id="${e(id)}" data-version="${version}"><h3>${e(title)}</h3>${html}${footer()}</form>`);
  }
  function profile() {
    const u = globalThis.StorvexIdentity.user;
    shell(`<section class="panel pad"><h3>${e(u.name)}</h3><p>${e(u.username)} · ${u.mfa ? "Đã bật xác thực hai bước" : "Chưa bật xác thực hai bước"}</p>${u.mustChange ? '<p class="notice">Cần đổi mật khẩu tạm để bắt đầu sử dụng.</p>' : ""}<div class="actions">${button("Sửa hồ sơ", "profile-edit")}${button("Đổi mật khẩu", "password")}${button("Đăng ký MFA", "mfa-start")}${u.mfa ? button("Tắt MFA", "mfa-disable") : ""}${button("Tùy chọn PC/mobile", "preferences")}</div></section>`);
  }
  async function load() {
    editing = null;
    message("Đang tải…");
    if (mode() !== "live") {
      shell('<p class="notice">Quản lý tài khoản hoạt động ở chế độ Live. Dữ liệu demo trên trình duyệt vẫn độc lập.</p>');
      return;
    }
    if (["users", "roles", "groups", "departments", "settings", "assign", "workflows"].includes(tab)) overview = await rpc("security.overview");
    if (tab === "profile") {
      profile();
      return;
    }
    if (tab === "users") shell(`<div class="sec-toolbar">${button("Thêm tài khoản", "edit-user")}<label>Tìm tài khoản<input data-sec-search placeholder="Tên hoặc tài khoản"></label></div><div data-sec-list>${overview.users.map((x) => `<div data-search="${e((x.name + " " + x.username).toLowerCase())}">${card(x.name, x.username + " · " + (x.active ? "Đang hoạt động" : "Đã khóa") + " · " + x.roleIds.map((id) => overview.roles.find((r) => r.id === id)?.name || id).join(", "), button("Chỉnh sửa", "edit-user", x.id))}</div>`).join("")}</div>`);
    if (["roles", "groups", "departments"].includes(tab)) shell(`${button("Thêm mới", "edit-" + tab)}${overview[tab].map((x) => card(x.name, x.system ? "Vai trò hệ thống được bảo vệ" : x.active === false ? "Ngừng sử dụng" : "Đang sử dụng", x.system ? "" : button("Chỉnh sửa", "edit-" + tab, x.id))).join("")}`);
    if (tab === "devices") {
      const r = await rpc("security.devices");
      rows = r.rows;
      shell("<p>Thiết bị được nhóm theo trình duyệt và địa chỉ kết nối; không dùng để bỏ qua MFA.</p>" + rows.map((x) => card(x.name + (x.current ? " · Đang dùng" : ""), x.active + " phiên còn hiệu lực · " + x.latest, x.active ? button("Thu hồi thiết bị", "revoke-device", x.id) : "")).join(""));
    }
    if (tab === "loginHistory" || tab === "activity") {
      const r = await rpc(tab === "loginHistory" ? "security.loginHistory" : "security.activity");
      rows = r.rows;
      cursor = r.nextCursor;
      drawHistory();
    }
    if (tab === "workflows") {
      shell(button("Thêm luồng duyệt", "edit-workflow") + overview.workflows.map((x) => card(x.name, (x.mode === "parallel" ? "Song song" : "Tuần tự") + " · " + x.min + " → " + (x.max === null ? "Không giới hạn" : x.max) + " · " + x.steps.length + " cấp", button("Chỉnh sửa", "edit-workflow", x.id))).join(""));
    }
    if (tab === "sessions") {
      const r = await rpc("security.sessions");
      rows = r.rows;
      shell(rows.map((x) => card(x.userId + (x.current ? " · Phiên hiện tại" : ""), x.device + " · Hết hạn " + new Date(x.expires).toLocaleString("vi-VN") + (x.revoked ? " · Đã thu hồi" : ""), x.revoked ? "" : button("Thu hồi", "revoke", x.id))).join("") || "<p>Chưa có phiên đăng nhập.</p>");
    }
    if (tab === "approvals") {
      const r = await rpc("approval.list");
      rows = r.rows;
      shell(`<p>Người yêu cầu và người duyệt phải là hai tài khoản khác nhau.</p>${rows.map((x) => card(x.code || x.documentId, x.status + " · " + (x.steps || []).filter((s) => s.status === "APPROVED").length + "/" + (x.steps || []).length + " cấp · " + new Date(x.at).toLocaleString("vi-VN"), x.status === "APPROVED" && x.operationId && x.requestedBy === globalThis.StorvexIdentity.user.id ? button("Thực hiện kế hoạch", "execute-operation", x.operationId) : x.status === "PENDING" ? x.requestedBy === globalThis.StorvexIdentity.user.id ? button("Thu hồi", "recall", x.id) : button("Duyệt", "approve", x.id) + button("Từ chối", "reject", x.id) + button("Trả lại", "return", x.id) + button("Bổ sung thông tin", "needs-info", x.id) : "")).join("") || "<p>Chưa có yêu cầu phê duyệt.</p>"}`);
    }
    if (tab === "delegations") {
      const r = await rpc("delegation.list");
      rows = r.rows;
      overview = { ...overview, delegationUsers: r.users };
      shell(`${button("Tạo ủy quyền", "edit-delegation")}<p>Ủy quyền tối đa 31 ngày và giới hạn trong quyền, kho đang được cấp.</p>${rows.map((x) => card((r.users.find((u) => u.id === x.from)?.name || x.from) + " → " + (r.users.find((u) => u.id === x.to)?.name || x.to), x.fromAt + " — " + x.until + (x.active === false ? " · Đã thu hồi" : ""), x.from === globalThis.StorvexIdentity.user.id ? button("Chỉnh sửa", "edit-delegation", x.id) : "")).join("")}`);
    }
    if (tab === "audit") {
      const r = await rpc("security.audit", {});
      rows = r.rows;
      cursor = r.nextCursor;
      drawAudit();
    }
    if (tab === "settings") {
      const v = overview.settings;
      form("Chính sách bảo mật", select("sessionHours", "Thời hạn phiên đăng nhập", [1, 2, 4, 8, 12].map((n) => ({ id: String(n), name: n + " giờ" })), String(v.sessionHours), false) + checks("approvalWarehouses", "Kho yêu cầu duyệt trước khi xác nhận phiếu", overview.warehouses, v.approvalWarehouses) + `<label class="check"><input type="checkbox" name="requireMfa" ${v.requireMfa ? "checked" : ""}> Yêu cầu MFA với tài khoản thường (đăng ký trước khi bật)</label>`, "settings", "global", v.version);
    }
    if (tab === "assign") {
      const d = inventory();
      form("Phân công chứng từ", select("record", "Chứng từ", [...d.documents.map((x) => ({ id: P.resourceFor(x) + ":" + x.id, name: x.code })), ...(d.transfers || []).map((x) => ({ id: "transfers:" + x.id, name: x.code })), ...(d.commercialOrders || []).map((x) => ({ id: "commercial:" + x.id, name: x.code }))], "", false) + checks("assignedTo", "Nhân sự được giao", overview.users) + select("departmentId", "Phòng ban", overview.departments) + checks("groupIds", "Nhóm", overview.groups), "assign");
      syncAssignmentForm();
    }
  }
  function drawHistory() {
    shell((rows.map((x) => card(new Date(x.at).toLocaleString("vi-VN") + " · " + x.status, x.actor + " · " + x.command + " · " + x.device)).join("") || "<p>Chưa có bản ghi trong trang này.</p>") + (cursor ? button("Tải thêm", "history-more") : ""));
  }
  function drawAudit() {
    shell(`<p>Nhật ký ghi trạng thái INTENT trước khi ghi dữ liệu và APPLIED sau khi hoàn tất. INTENT còn lại cần đối chiếu chứng từ khi kết nối bị gián đoạn.</p>${rows.map((x) => `<details class="sec-card"><summary>${e(new Date(x.at).toLocaleString("vi-VN") + " · " + x.actor + " · " + x.command + " · " + x.status)}</summary><pre class="sec-json">${e(JSON.stringify({ before: x.before, after: x.after }, null, 2))}</pre></details>`).join("")}${cursor ? button("Tải thêm", "audit-more") : ""}`);
  }
  function workflowStep(x, index) {
    const id = crypto.randomUUID();
    return `<fieldset data-workflow-step="${id}"><legend>Cấp duyệt</legend><label>Tên cấp<input data-step-name value="${e(x.name)}" required></label><label>Điều kiện hoàn tất<select data-step-mode><option value="any" ${x.mode === "any" ? "selected" : ""}>Một người đồng ý</option><option value="all" ${x.mode === "all" ? "selected" : ""}>Tất cả người duyệt đồng ý</option></select></label><div class="sec-checks">${overview.users.filter((u) => u.active).map((u) => `<label><input type="checkbox" data-step-user value="${e(u.id)}" ${(x.approvers || []).includes(u.id) ? "checked" : ""}> ${e(u.name)}</label>`).join("")}</div><div class="actions">${button("Lên", "workflow-up", id)}${button("Xuống", "workflow-down", id)}${button("Xóa cấp", "workflow-remove", id)}</div></fieldset>`;
  }
  function grantEntry(resource, gr = { actions: [], scope: "all" }) {
    const id = crypto.randomUUID();
    return `<fieldset data-grant-entry="${id}" data-resource="${e(resource)}"><legend>Quy tắc quyền</legend><div class="sec-checks">${P.actions.map((action) => `<label><input type="checkbox" name="grant-${resource}" value="${action}" ${gr.actions.includes(action) || gr.actions.includes("*") ? "checked" : ""}> ${e(actLabels[action])}</label>`).join("")}</div>${select("scope-" + resource, "Phạm vi", P.scopes.map((id2) => ({ id: id2, name: scopeLabels[id2] })), gr.scope, false)}${checks("grant-wh-" + resource, "Kho áp dụng", [{ id: "*", name: "Tất cả kho trong phạm vi tài khoản" }, ...overview?.warehouses || inventory()?.warehouses || []], gr.warehouseIds || ["*"])}${button("Xóa quy tắc", "grant-remove", id)}</fieldset>`;
  }
  function grantEditor(grants = []) {
    const resources = grants.some((g) => g.resource === "*") ? ["*", ...P.resources] : P.resources;
    return `<fieldset><legend>Quyền chức năng</legend><p class="muted">Có thể thêm nhiều quy tắc cho cùng chức năng để cấp phạm vi khác nhau theo kho. Không chọn thao tác nghĩa là không cấp quyền.</p><div class="sec-permissions">${resources.map((resource) => {
      const matches = grants.filter((g) => g.resource === resource);
      return `<details data-grant="${e(resource)}"><summary><strong>${e(labels[resource] || "Toàn bộ chức năng")}</strong></summary><div data-grant-entries>${(matches.length ? matches : [{ actions: [], scope: "all" }]).map((g) => grantEntry(resource, g)).join("")}</div>${button("Thêm quy tắc theo kho", "grant-add", resource)}</details>`;
    }).join("")}</div></fieldset>`;
  }
  function readGrants(f) {
    return [...f.querySelectorAll("[data-grant-entry]")].map((row) => {
      const resource = row.dataset.resource;
      return { resource, actions: [...row.querySelectorAll(`[name="grant-${resource}"]:checked`)].map((x) => x.value), scope: row.querySelector(`[name="scope-${resource}"]`).value, warehouseIds: [...row.querySelectorAll(`[name="grant-wh-${resource}"]:checked`)].map((x) => x.value) };
    }).filter((g) => g.actions.length);
  }
  function syncAssignmentForm() {
    const f = dialog.querySelector("[data-sec-form=assign]");
    if (!f) return;
    const record = f.elements.record.value, old = (overview.recordAccess || []).find((x) => x.id === record && !x.deleted);
    f.dataset.version = old?.version || 0;
    f.elements.departmentId.value = old?.departmentId || "";
    for (const el of f.querySelectorAll("[name=assignedTo]")) el.checked = old?.assignedTo?.includes(el.value) || false;
    for (const el of f.querySelectorAll("[name=groupIds]")) el.checked = old?.groupIds?.includes(el.value) || false;
  }
  async function act(action, id) {
    if (busy) return;
    if (action === "grant-add") {
      dialog.querySelector(`[data-grant="${id}"] [data-grant-entries]`).insertAdjacentHTML("beforeend", grantEntry(id));
      return;
    }
    if (action === "grant-remove") {
      dialog.querySelector(`[data-grant-entry="${id}"]`)?.remove();
      return;
    }
    if (action === "execute-operation") {
      await rpc("operation.execute", { id });
      await onChanged();
      await load();
      return;
    }
    if (action === "close") {
      dialog.close();
      return;
    }
    if (action === "tab") {
      tab = id;
      await load();
      return;
    }
    if (action === "cancel-edit") {
      await load();
      return;
    }
    if (action === "profile-edit") {
      const u = globalThis.StorvexIdentity.user;
      form("Hồ sơ cá nhân", input("name", "Họ tên", u.name, "text", true) + input("email", "Email", u.email, "email"), "profile", u.id, u.version);
      return;
    }
    if (action === "password") {
      form("Đổi mật khẩu", input("currentPassword", "Mật khẩu hiện tại", "", "password", true) + input("newPassword", "Mật khẩu mới (từ 12 ký tự)", "", "password", true) + input("confirmPassword", "Nhập lại mật khẩu mới", "", "password", true) + input("code", "Mã MFA (nếu đã bật)") + input("recoveryCode", "Hoặc mã khôi phục"), "password");
      return;
    }
    if (action === "mfa-start" || action === "mfa-disable") {
      form(action === "mfa-start" ? "Đăng ký xác thực hai bước" : "Tắt xác thực hai bước", input("password", "Mật khẩu hiện tại", "", "password", true) + input("code", "Mã MFA hiện có (nếu đã bật)") + input("recoveryCode", "Hoặc mã khôi phục"), action);
      return;
    }
    if (action === "preferences") {
      const r = await rpc("preferences.get");
      prefs = r.value;
      const device = matchMedia("(max-width: 760px)").matches ? "mobile" : "desktop", v = prefs[device] || {};
      form("Tùy chọn " + (device === "mobile" ? "điện thoại" : "máy tính"), `<input type="hidden" name="device" value="${device}">` + select("theme", "Giao diện", [{ id: "light", name: "Sáng" }, { id: "dark", name: "Tối" }], v.theme || document.documentElement.dataset.theme, false) + input("pins", "Tối đa 4 mục trên thanh điều hướng, phân cách dấu phẩy", (v.pins || ["dashboard", "stock", "receipts", "issues"]).join(",")), "preferences", prefs.id, prefs.version);
      return;
    }
    if (action === "edit-user") {
      const x = overview.users.find((x2) => x2.id === id) || { active: true, roleIds: ["viewer"], warehouseIds: [], groupIds: [] };
      form(id ? "Chỉnh sửa tài khoản" : "Thêm tài khoản", input("username", "Tài khoản", x.username, "text", true) + input("name", "Họ tên", x.name, "text", true) + input("email", "Email", x.email, "email") + input("password", id ? "Mật khẩu tạm mới (để trống nếu giữ nguyên)" : "Mật khẩu tạm (từ 12 ký tự)", "", "password", !id) + checks("roleIds", "Vai trò", overview.roles, x.roleIds) + checks("warehouseIds", "Kho được phép", [{ id: "*", name: "Tất cả kho" }, ...overview.warehouses], x.warehouseIds) + select("departmentId", "Phòng ban", overview.departments, x.departmentId) + checks("groupIds", "Nhóm", overview.groups, x.groupIds) + `<label class="check"><input type="checkbox" name="active" ${x.active ? "checked" : ""}> Đang hoạt động</label>`, "user", id, x.version || 0);
      return;
    }
    if (["edit-roles", "edit-groups", "edit-departments"].includes(action)) {
      const key = action.slice(5), x = overview[key].find((x2) => x2.id === id) || { active: true };
      form(id ? "Chỉnh sửa" : "Thêm mới", input("name", "Tên", x.name, "text", true) + (key === "roles" ? grantEditor(x.grants) : key === "groups" ? checks("roleIds", "Vai trò qua nhóm", overview.roles.filter((r) => !["super", "administrator"].includes(r.id)), x.roleIds) : "") + `<label class="check"><input name="active" type="checkbox" ${x.active !== false ? "checked" : ""}> Đang sử dụng</label>`, key, id, x.version || 0);
      return;
    }
    if (action === "edit-delegation") {
      const x = rows.find((x2) => x2.id === id) || { active: true, grants: [], warehouseIds: [], fromAt: (/* @__PURE__ */ new Date()).toISOString(), until: new Date(Date.now() + 864e5).toISOString() };
      form(id ? "Chỉnh sửa ủy quyền" : "Tạo ủy quyền", select("to", "Người nhận", overview.delegationUsers, x.to, false) + input("fromAt", "Hiệu lực từ", new Date(Date.parse(x.fromAt) - new Date(x.fromAt).getTimezoneOffset() * 6e4).toISOString().slice(0, 16), "datetime-local", true) + input("until", "Hiệu lực đến", new Date(Date.parse(x.until) - new Date(x.until).getTimezoneOffset() * 6e4).toISOString().slice(0, 16), "datetime-local", true) + checks("warehouseIds", "Kho ủy quyền", inventory().warehouses, x.warehouseIds) + grantEditor(x.grants) + `<label class="check"><input name="active" type="checkbox" ${x.active ? "checked" : ""}> Có hiệu lực</label>`, "delegation", id, x.version || 0);
      return;
    }
    if (["approve", "reject", "return", "needs-info", "recall"].includes(action)) {
      const x = rows.find((x2) => x2.id === id), decision = { approve: "APPROVED", reject: "REJECTED", return: "RETURNED", "needs-info": "NEEDS_INFO", recall: "RECALLED" }[action];
      form("Quyết định: " + x.code, input("reason", "Lý do / ghi chú", "", "text", decision !== "APPROVED") + (action === "recall" ? "" : select("stepIndex", "Cấp duyệt", (x.steps || []).map((s, i) => ({ id: String(i), name: i + 1 + ". " + s.name + " · " + s.status })), String((x.steps || []).findIndex((s) => s.status === "PENDING")), false)) + `<input type="hidden" name="decision" value="${decision}">`, "decision", id, x.version);
      return;
    }
    if (action === "revoke-device") {
      form("Thu hồi tất cả phiên trên thiết bị", "<p>Các phiên trong nhóm thiết bị này sẽ hết hiệu lực.</p>", "revoke-device", id);
      return;
    }
    if (action === "edit-workflow") {
      const x = overview.workflows.find((x2) => x2.id === id) || { active: true, min: 0, max: null, mode: "sequential", steps: [{ name: "Cấp 1", mode: "any", approvers: [] }] };
      form(id ? "Chỉnh sửa luồng duyệt" : "Thêm luồng duyệt", input("name", "Tên luồng duyệt", x.name, "text", true) + select("warehouseId", "Kho", overview.warehouses, x.warehouseId, false) + input("min", "Giá trị từ (bao gồm)", x.min, "number", true) + input("max", "Đến dưới (để trống nếu không giới hạn)", x.max ?? "", "number") + select("mode", "Thứ tự duyệt", [{ id: "sequential", name: "Tuần tự" }, { id: "parallel", name: "Song song" }], x.mode, false) + `<section data-workflow-steps>${x.steps.map(workflowStep).join("")}</section>${button("Thêm cấp duyệt", "workflow-add")}<label class="check"><input name="active" type="checkbox" ${x.active ? "checked" : ""}> Có hiệu lực</label>`, "workflow", id, x.version || 0);
      return;
    }
    if (action === "workflow-add") {
      const section = dialog.querySelector("[data-workflow-steps]");
      section.insertAdjacentHTML("beforeend", workflowStep({ name: "Cấp " + (section.children.length + 1), mode: "any", approvers: [] }, section.children.length));
      return;
    }
    if (action === "workflow-remove" || action === "workflow-up" || action === "workflow-down") {
      const row = dialog.querySelector(`[data-workflow-step="${id}"]`), section = row.parentElement;
      if (action === "workflow-remove") {
        if (section.children.length > 1) row.remove();
      } else if (action === "workflow-up" && row.previousElementSibling) section.insertBefore(row, row.previousElementSibling);
      else if (action === "workflow-down" && row.nextElementSibling) section.insertBefore(row.nextElementSibling, row);
      return;
    }
    if (action === "revoke") {
      form("Thu hồi phiên đăng nhập", `<p>Phiên được chọn sẽ hết hiệu lực khi gọi API tiếp theo.</p>`, "revoke", id);
      return;
    }
    if (action === "history-more") {
      const r = await rpc(tab === "loginHistory" ? "security.loginHistory" : "security.activity", { cursor });
      rows.push(...r.rows);
      cursor = r.nextCursor;
      drawHistory();
    }
    if (action === "audit-more") {
      const r = await rpc("security.audit", { cursor });
      const known = new Set(rows.map((x) => x.id));
      rows.push(...r.rows.filter((x) => !known.has(x.id)));
      cursor = r.nextCursor;
      drawAudit();
    }
  }
  async function submit(f) {
    if (busy) return;
    busy = true;
    for (const b of f.querySelectorAll("button")) b.disabled = true;
    const data = Object.fromEntries(new FormData(f)), kind = f.dataset.secForm;
    data.id = f.dataset.id || void 0;
    data.version = Number(f.dataset.version);
    const checked = (name) => [...f.querySelectorAll(`[name="${name}"]:checked`)].map((x) => x.value);
    try {
      message("Đang lưu…");
      if (kind === "password") {
        if (data.newPassword !== data.confirmPassword) throw Error("Mật khẩu nhập lại chưa khớp.");
        await api("password", data);
        shell("<p>Đã đổi mật khẩu và thu hồi các phiên cũ. Hãy đăng nhập lại.</p>");
        await onChanged(true);
        return;
      }
      if (kind === "mfa-start") {
        const r = await api("mfa.start", data), qr = await QRCode.toDataURL(r.uri, { width: 220, margin: 1 });
        form("Xác nhận MFA", `<p>Quét bằng ứng dụng xác thực, sau đó nhập mã 6 số.</p><img class="sec-qr" alt="Mã đăng ký xác thực hai bước" src="${qr}"><p>Khóa nhập thủ công: <code>${e(r.secret)}</code></p>` + input("code", "Mã xác thực", "", "text", true), "mfa-confirm");
        return;
      }
      if (kind === "mfa-confirm") {
        const r = await api("mfa.confirm", data);
        shell(`<h3>Đã bật MFA</h3><p>Lưu các mã khôi phục dưới đây ở nơi an toàn. Mỗi mã chỉ dùng một lần; hệ thống chỉ hiển thị lần này.</p><pre class="sec-json">${e(r.recoveryCodes.join("\n"))}</pre><p>Đăng nhập lại với mật khẩu và mã MFA.</p>`);
        await onChanged(true);
        return;
      }
      if (kind === "mfa-disable") {
        await api("mfa.disable", data);
        shell("<p>Đã tắt MFA và thu hồi phiên. Hãy đăng nhập lại.</p>");
        await onChanged(true);
        return;
      }
      if (kind === "user") {
        data.roleIds = checked("roleIds");
        data.warehouseIds = checked("warehouseIds");
        data.groupIds = checked("groupIds");
        data.active = f.elements.active.checked;
        await rpc("security.user.save", data);
      } else if (["roles", "groups", "departments"].includes(kind)) {
        data.active = f.elements.active.checked;
        if (kind === "roles") data.grants = readGrants(f);
        if (kind === "groups") data.roleIds = checked("roleIds");
        await rpc("security." + { roles: "role", groups: "group", departments: "department" }[kind] + ".save", data);
      } else if (kind === "settings") {
        data.sessionHours = Number(data.sessionHours);
        data.approvalWarehouses = checked("approvalWarehouses");
        data.requireMfa = f.elements.requireMfa.checked;
        await rpc("security.settings.save", data);
      } else if (kind === "profile") {
        await rpc("profile.save", data);
        await onChanged();
      } else if (kind === "preferences") {
        data.pins = data.pins.split(",").map((x) => x.trim()).filter(Boolean);
        await rpc("preferences.save", data);
        localStorage.setItem("storvex-theme", data.theme);
        localStorage.setItem("storvex-nav-v15", JSON.stringify(data.pins));
        document.documentElement.dataset.theme = data.theme;
        await onChanged();
      } else if (kind === "revoke-device") {
        await rpc("security.device.revoke", data);
      } else if (kind === "workflow") {
        data.min = Number(data.min);
        data.max = data.max === "" ? null : Number(data.max);
        data.steps = [...f.querySelectorAll("[data-workflow-step]")].map((row) => ({ name: row.querySelector("[data-step-name]").value.trim(), mode: row.querySelector("[data-step-mode]").value, approvers: [...row.querySelectorAll("[data-step-user]:checked")].map((x) => x.value) }));
        data.active = f.elements.active.checked;
        await rpc("workflow.save", data);
      } else if (kind === "revoke") {
        await rpc("security.session.revoke", data);
      } else if (kind === "decision") {
        await rpc("approval.decide", data);
      } else if (kind === "delegation") {
        data.fromAt = new Date(data.fromAt).toISOString();
        data.until = new Date(data.until).toISOString();
        data.grants = readGrants(f).map(({ warehouseIds, ...grant }) => grant);
        data.warehouseIds = checked("warehouseIds");
        data.active = f.elements.active.checked;
        await rpc("delegation.save", data);
      } else if (kind === "assign") {
        const [resource, recordId] = data.record.split(":");
        await rpc("security.assign", { ...data, resource, recordId, assignedTo: checked("assignedTo"), groupIds: checked("groupIds") });
      }
      await load();
      message("Đã lưu thành công.");
    } catch (err) {
      message(err.message, true);
    } finally {
      busy = false;
      for (const b of f.querySelectorAll("button")) b.disabled = false;
    }
  }
  async function open(initial = "profile") {
    tab = initial;
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "security-dialog";
      document.body.append(dialog);
      dialog.addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-sec]");
        if (b) act(b.dataset.sec, b.dataset.id).catch((err) => message(err.message, true));
      });
      dialog.addEventListener("submit", (ev) => {
        if (ev.target.matches("[data-sec-form]")) {
          ev.preventDefault();
          ev.stopPropagation();
          submit(ev.target);
        }
      });
      dialog.addEventListener("change", (ev) => {
        if (ev.target.name === "record") syncAssignmentForm();
      });
      dialog.addEventListener("input", (ev) => {
        if (ev.target.matches("[data-sec-search]")) for (const node of dialog.querySelectorAll("[data-search]")) node.hidden = !node.dataset.search.includes(ev.target.value.toLowerCase());
      });
      dialog.addEventListener("cancel", (ev) => {
        if (busy) ev.preventDefault();
      });
    }
    shell("<p>Đang tải…</p>");
    if (!dialog.open) dialog.showModal();
    try {
      await load();
    } catch (err) {
      message(err.message, true);
    }
  }
  return { open };
}
export function attachPermissionHints() {
  const mapping = { dashboard: "inventory", stock: "inventory", ledger: "inventory", products: "products", categories: "categories", units: "units", suppliers: "suppliers", customers: "customers", receipts: "receipts", issues: "issues", warehouses: "warehouses", barcode: "barcode", reports: "reports", analytics: "reports", audit: "audit", settings: "settings" };
  function apply() {
    if (!globalThis.document || !globalThis.StorvexIdentity?.user) return;
    for (const b of document.querySelectorAll("[data-page]")) {
      const r = mapping[b.dataset.page];
      if (r) b.hidden = !currentCan(r, "read");
    }
    for (const b of document.querySelectorAll("[data-storage-open]")) b.hidden = !currentCan("files", "read");
    for (const b of document.querySelectorAll("[data-commercial-open]")) b.hidden = !currentCan("commercial", "read");
    for (const b of document.querySelectorAll("[data-act]")) {
      const a = b.dataset.act;
      if (a === "export" || a === "template" || a === "json" || a === "backup") b.hidden = !currentCan("export", "read");
      if (a.startsWith("new-")) {
        const k = a.slice(4), r = k === "IN" ? "receipts" : k === "OUT" ? "issues" : k;
        b.hidden = !currentCan(r, "create", { createdBy: globalThis.StorvexIdentity.user.id, actor: globalThis.StorvexIdentity.user.id });
      }
      const docAction = [["edit-doc-", "update"], ["post-", "post"], ["cancel-", "cancel"], ["delete-", "delete"]].find(([prefix]) => a.startsWith(prefix));
      if (docAction) {
        const doc = globalThis.StorvexInventory?.()?.documents.find((x) => x.id === a.slice(docAction[0].length));
        if (doc) b.hidden = !currentCan(P.resourceFor(doc), docAction[1], doc, doc.warehouseId);
      }
      if (a.startsWith("edit-") && !a.startsWith("edit-doc-")) {
        const k = a.slice(5).split("-")[0];
        b.hidden = !currentCan(k, "update");
      }
    }
    for (const b of document.querySelectorAll("[data-act^=bulk-hide-],[data-act^=bulk-show-]")) b.hidden = !currentCan(b.dataset.act.slice(10), "update") || !globalThis.StorvexIdentity.user.warehouseIds.includes("*");
    for (const b of document.querySelectorAll("[data-bc=save-code],[data-bc=generate],[data-bc=link-code]")) b.hidden = !currentCan("barcode", "create") || !globalThis.StorvexIdentity.user.warehouseIds.includes("*");
    for (const b of document.querySelectorAll("[data-bc-tab=settings]")) b.hidden = !currentCan("barcode", "manage");
    for (const b of document.querySelectorAll("[data-bc-disable]")) b.hidden = !currentCan("barcode", "delete");
    for (const b of document.querySelectorAll("[data-bc-edit]")) b.hidden = !currentCan("barcode", "update");
    for (const b of document.querySelectorAll("#a-export,[data-wh=xlsx],[data-wh=transfer-xlsx],[data-wh=pdf],[data-c=print],[data-c=report],[data-bc=print],[data-bc=export],[data-bc=pdf]")) b.hidden = !currentCan("export", "read");
    for (const b of document.querySelectorAll("[data-c=create]")) b.hidden = !currentCan("commercial", "create");
    for (const b of document.querySelectorAll("[data-c=fulfill],[data-c=payment],[data-c=refund],[data-c=return],[data-c=cancel],[data-c=price],[data-c=partner],[data-c=allocate]")) b.hidden = !currentCan("commercial", "update");
  }
  new MutationObserver(apply).observe(document.body, { childList: true, subtree: true });
  globalThis.addEventListener("storvex-identity", apply);
  apply();
}
