(() => {
  const groups = [["Tổng quan", [["Không gian làm việc", ["dashboard", "analytics"]]]], ["Danh mục", [["Hàng hóa", ["products", "categories", "units", "barcode"]], ["Đối tác", ["suppliers", "customers", "commerce-prices"]]]], ["Quản lý kho", [["Tác nghiệp", ["receipts", "issues", "stock", "ledger", "warehouses", "advanced"]], ["Theo dõi", ["alerts", "audit"]]]], ["Kinh doanh", [["Đơn hàng", ["commerce-purchase", "commerce-sale", "commerce-pos"]], ["Tài chính", ["commerce-payments", "commerce-reports"]]]], ["Hệ thống", [["Quản trị", ["settings", "automation"]]]]], labels = { advanced:"Kho nâng cao", automation:"Tự động hóa & thông báo", dashboard: "Tổng quan", analytics: "Phân tích", products: "Hàng hóa", categories: "Danh mục", units: "Đơn vị", barcode: "Barcode & QR", suppliers: "Nhà cung cấp", customers: "Khách hàng", receipts: "Nhập kho", issues: "Xuất kho", stock: "Tồn kho", ledger: "Thẻ kho", warehouses: "Đa kho", alerts: "Cảnh báo", audit: "Nhật ký", settings: "Cấu hình", "commerce-purchase": "Mua hàng", "commerce-sale": "Bán hàng", "commerce-pos": "POS", "commerce-payments": "Công nợ", "commerce-prices": "Bảng giá", "commerce-reports": "Báo cáo kinh doanh" }, resource = (p) => p.startsWith("commerce-") ? "commercial" : p === "analytics" ? "reports" : ["dashboard", "stock", "ledger", "advanced"].includes(p) ? "inventory" : p === "barcode" ? "barcode" : p;
  const el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }, key = "storvex-nav-v15", defaults = ["dashboard", "stock", "receipts", "issues"];
  function can(p) {
    if(p==="automation")return true;
    return globalThis.StorvexCan?.(resource(p), "read") ?? true;
  }
  function go(p) {
    if (p === "barcode" || p === "warehouses") document.querySelector('.sidebar [data-page="' + p + '"]')?.click();
    else globalThis.StorvexNavigate?.(p);
  }
  function pins() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(saved)) return [...new Set(saved.filter((p) => labels[p] && can(p)))].slice(0, 4);
    } catch {
    }
    return defaults.filter(can);
  }
  function more() {
    const d = el("dialog"), head = el("div", null, "dialog-head"), body = el("div", null, "dialog-body");
    head.append(el("h2", "Thêm"));
    const close = el("button", "Đóng");
    close.onclick = () => d.close();
    head.append(close);
    d.append(head, body);
    document.body.append(d);
    const q = el("input");
    q.placeholder = "Tìm chức năng";
    body.append(q);
    const list = el("div", null, "v15-grid");
    body.append(list);
    function fill() {
      list.replaceChildren();
      Object.keys(labels).filter((p) => can(p) && labels[p].toLocaleLowerCase("vi").includes(q.value.toLocaleLowerCase("vi"))).forEach((p) => {
        const b = el("button", labels[p]);
        b.onclick = () => {
          d.close();
          go(p);
        };
        list.append(b);
      });
      const account = el("button", "Tài khoản & quyền");
      account.onclick = () => {
        d.close();
        globalThis.StorvexOpenSecurity?.();
      };
      list.append(account);
    }
    q.oninput = fill;
    fill();
    const customize = el("button", "Ghim màn hình hiện tại");
    customize.onclick = () => {
      const selected = document.querySelector(".sidebar .active[data-page]")?.dataset.page;
      if (!selected) return;
      const current = pins().filter((x) => x !== selected);
      current.push(selected);
      localStorage.setItem(key, JSON.stringify(current.slice(-4)));
      bar();
    };
    body.append(customize);
    d.addEventListener("close", () => d.remove());
    d.showModal();
  }
  function bar() {
    document.querySelector(".v15-bottom")?.remove();
    const shell = document.querySelector(".shell");
    if (!shell) return;
    const nav = el("nav", null, "v15-bottom");
    pins().forEach((p) => {
      const b2 = el("button", labels[p]);
      b2.onclick = () => go(p);
      nav.append(b2);
    });
    const b = el("button", "Thêm");
    b.onclick = more;
    nav.append(b);
    shell.append(nav);
    const main = document.querySelector(".content");
    if (main && !main.querySelector("[data-mobile-warehouse]")) {
      const source = document.querySelector("#warehouse-select");
      if (source) {
        const box = el("label", "Kho làm việc", "mobile-warehouse"), select = source.cloneNode(true);
        select.removeAttribute("id");
        select.dataset.mobileWarehouse = "1";
        select.onchange = () => {
          const original = document.querySelector("#warehouse-select");
          original.value = select.value;
          original.dispatchEvent(new Event("change", { bubbles: true }));
        };
        box.append(select);
        main.prepend(box);
      }
    }
  }
  function enhance() {
    const nav = document.querySelector(".sidebar nav");
    if (!nav || nav.dataset.tree16) return;
    nav.dataset.tree16 = "1";
    const buttons = [...nav.querySelectorAll("[data-page]")];
    for (const [title, children] of groups) {
      const top = el("details", null, "v15-tree"), summary = el("summary", title);
      top.append(summary);
      for (const [name, ids] of children) {
        const sub = el("details", null, "v16-subtree");
        sub.append(el("summary", name));
        ids.forEach((id) => {
          const b = buttons.find((x) => x.dataset.page === id);
          if (b && can(id)) {
            b.prepend(el("span", "◇", "nav-symbol"));
            sub.append(b);
          }
        });
        if (sub.children.length > 1) {
          sub.open = !!sub.querySelector(".active");
          top.append(sub);
        }
      }
      if (top.children.length > 1) {
        top.open = !!top.querySelector(".active") || localStorage.getItem("storvex-tree-" + title) === "1";
        top.ontoggle = () => localStorage.setItem("storvex-tree-" + title, top.open ? "1" : "0");
        nav.append(top);
      }
    }
    for (const b of buttons) if (!can(b.dataset.page)) b.hidden = true;
    bar();
  }
  new MutationObserver(enhance).observe(document.querySelector("#app"), { childList: true, subtree: true });
  enhance();
})();
