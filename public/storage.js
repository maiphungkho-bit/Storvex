(() => {
  const e = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  let inventory, storage, dialog, busy = false;
  const rpc = async (command, data = {}) => {
    const r = await fetch("/api/index?action=execute", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command, data, requestId: crypto.randomUUID() }) });
    const j = await r.json();
    if (!r.ok || !j.ok) throw Error(j.error || "Lỗi kết nối");
    return j;
  };
  const status = (t) => {
    dialog.querySelector("[data-storage-status]").textContent = t;
  };
  const button = (name, action, id = "") => `<button type="button" class="secondary" data-storage-action="${action}" data-id="${e(id)}">${name}</button>`;
  async function load() {
    inventory = (await rpc("list")).data;
    storage = await rpc("storage.list");
    draw();
  }
  function draw() {
    const s = storage.settings;
    dialog.innerHTML = `<div class="dialog-head"><h2>Tài liệu & sao lưu</h2>${button("Đóng", "close")}</div><div class="dialog-body"><p data-storage-status role="status"></p><section class="panel pad"><h3>Thư viện tài liệu</h3><label>Tìm kiếm<input id="storage-search" placeholder="Tên file, đối tượng"></label><label>Đối tượng<select id="storage-owner">${inventory.products.map((p) => `<option value="product:${e(p.id)}">${e(p.sku)} — ${e(p.name)}</option>`).join("")}${inventory.documents.map((d) => `<option value="document:${e(d.id)}">${e(d.code)}</option>`).join("")}${(inventory.transfers || []).map((d) => `<option value="transfer:${e(d.id)}">Chuyển kho — ${e(d.code)}</option>`).join("")}${(inventory.warehouses || []).map((d) => `<option value="warehouse:${e(d.id)}">Kho — ${e(d.name)}</option>`).join("")}</select></label><input id="storage-upload" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple>${button("Tải lên (tối đa 2 MB/file)", "upload")}<div id="storage-files">${storage.media.map((r) => `<article class="storage-file" data-search="${e(r.name + " " + r.ownerId)}"><strong>${e(r.name)}</strong><small>${e(r.kind)} · ${Math.ceil(r.size / 1024)} KB ${r.deleted ? "· Đã ẩn" : ""}</small><div class="actions">${r.deleted ? button("Khôi phục", "undelete", r.id) : button("Xem / tải", "file", r.id) + button("Đổi tên", "rename", r.id) + button("Ẩn", "delete", r.id)}</div></article>`).join("")}</div><div id="storage-preview"></div></section><section class="panel pad"><h3>Sao lưu & khôi phục</h3><label><input type="checkbox" id="storage-auto" ${s.auto ? "checked" : ""}> Sao lưu tự động</label><label>Tần suất<select id="storage-frequency">${["daily", "weekly", "monthly"].map((x) => `<option ${s.frequency === x ? "selected" : ""}>${x}</option>`).join("")}</select></label><label>Giờ (VN)<input type="number" min="0" max="23" id="storage-hour" value="${s.hour}"></label><label>Giữ bản tự động (ngày)<select id="storage-retention">${[0, 7, 15, 30, 90].map((x) => `<option ${s.retention === x ? "selected" : ""}>${x}</option>`).join("")}</select></label><div class="actions">${button("Lưu cấu hình", "settings")}${button("Sao lưu ngay", "backup")}${button("Kiểm tra toàn vẹn", "integrity")}${button("Dọn lịch sử quét cũ", "maintenance")}</div>${storage.backups.slice().reverse().map((b) => `<article class="storage-file"><strong>${e(b.name)}</strong><small>${e(b.at)} · ${e(b.type)}</small>${b.expired ? "<span>Đã hết hạn lưu trữ</span>" : button("Xem trước khôi phục", "restore", b.id)}</article>`).join("")}</section></div>`;
  }
  async function act(a, id) {
    if (a === "maintenance") {
      try {
        const preview = await rpc("storage.maintenance.preview", { days: 90 });
        if (!confirm("Dọn " + preview.count + " bản ghi quét quá 90 ngày? Hệ thống sao lưu đầy đủ trước khi dọn. Nhật ký bảo mật và chứng từ được giữ nguyên.")) return;
        const result = await rpc("storage.maintenance.apply", { days: 90, token: preview.token, confirm: "CLEANUP" });
        status("Đã dọn " + result.removed + " bản ghi.");
        return;
      } catch (err) {
        status(err.message);
        return;
      }
    }
    if (a === "close") {
      dialog.close();
      return;
    }
    if (busy) return;
    busy = true;
    try {
      status("Đang xử lý…");
      if (a === "upload") {
        const [kind, ownerId] = dialog.querySelector("#storage-owner").value.split(":");
        for (const f of dialog.querySelector("#storage-upload").files) {
          if (f.size > 2e6) throw Error("File vượt 2 MB");
          const bytes = new Uint8Array(await f.arrayBuffer());
          let raw = "";
          for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
          await rpc("storage.upload", { kind, ownerId, name: f.name, mime: f.type, base64: btoa(raw) });
        }
      } else if (a === "file") {
        const r = await rpc("storage.file", { id }), bytes = Uint8Array.from(atob(r.base64), (x) => x.charCodeAt(0)), url = URL.createObjectURL(new Blob([bytes], { type: r.mime }));
        const link = document.createElement("a");
        link.href = url;
        link.download = r.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 6e4);
        if (r.mime.startsWith("image/")) {
          const img = document.createElement("img");
          img.src = "data:" + r.mime + ";base64," + r.base64;
          img.alt = r.name;
          dialog.querySelector("#storage-preview").replaceChildren(img);
        }
        status("Đã tải file");
        return;
      } else if (a === "rename") {
        const name = prompt("Tên mới");
        if (!name) return;
        await rpc("storage.edit", { id, name });
      } else if (a === "delete" || a === "undelete") {
        await rpc("storage.edit", { id, deleted: a === "delete" });
      } else if (a === "settings") {
        await rpc("storage.settings", { auto: dialog.querySelector("#storage-auto").checked, frequency: dialog.querySelector("#storage-frequency").value, hour: Number(dialog.querySelector("#storage-hour").value), retention: Number(dialog.querySelector("#storage-retention").value) });
      } else if (a === "backup") {
        await rpc("storage.backup");
      } else if (a === "integrity") {
        const r = await rpc("storage.integrity");
        status("Dung lượng: " + r.bytes + " bytes; liên kết lỗi: " + r.missing.join(", "));
        return;
      } else if (a === "restore") {
        const r = await rpc("storage.preview", { id });
        if (!confirm("Khôi phục " + r.products + " sản phẩm, " + r.documents + " phiếu?\n" + r.stock.map((x) => x.sku + ": " + x.before + " → " + x.after).join("\n") + "\nChỉ khôi phục dữ liệu kho, không khôi phục media.")) return;
        await rpc("storage.restore", { id, revision: r.revision, confirm: "RESTORE" });
        location.reload();
        return;
      }
      await load();
      status("Hoàn tất");
    } catch (err) {
      status(err.message);
    } finally {
      busy = false;
    }
  }
  async function open() {
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.id = "storage-dialog";
      document.body.append(dialog);
      dialog.addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-storage-action]");
        if (b) act(b.dataset.storageAction, b.dataset.id);
      });
      dialog.addEventListener("input", (ev) => {
        if (ev.target.id === "storage-search") dialog.querySelectorAll(".storage-file[data-search]").forEach((x) => x.hidden = !x.dataset.search.toLowerCase().includes(ev.target.value.toLowerCase()));
      });
    }
    dialog.innerHTML = '<div class="dialog-body"><p data-storage-status>Đang tải…</p><button data-storage-action="close">Đóng</button></div>';
    dialog.showModal();
    try {
      await load();
    } catch (err) {
      status(err.message);
    }
  }
  new MutationObserver(() => {
    const nav = document.querySelector(".sidebar nav");
    if (nav && !nav.querySelector("[data-storage-open]")) {
      const b = document.createElement("button");
      b.className = "nav-item";
      b.dataset.storageOpen = "1";
      b.textContent = "Tài liệu & sao lưu";
      b.onclick = open;
      nav.append(b);
    }
  }).observe(document.querySelector("#app"), { childList: true, subtree: true });
})();
