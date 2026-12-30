(() => {
  const pendingKey = () => "storvex-commercial-pending-" + (globalThis.StorvexIdentity?.user?.id || "demo");
  const C = globalThis.StorvexCore, M = globalThis.StorvexCommercial, e = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  let d, mode, dlg, busy = false;
  const $ = (s) => dlg.querySelector(s), fmt = (n) => Number(n).toLocaleString("vi-VN"), opt = (xs) => xs.filter((x) => x.active).map((x) => `<option value="${e(x.id)}">${e(x.code || x.sku || "")} ${e(x.name)}</option>`).join("");
  async function rpc(command, data = {}, requestId = crypto.randomUUID()) {
    const r = await fetch("/api/index?action=execute", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command, data, requestId }) });
    const j = await r.json();
    if (!r.ok || !j.ok) {
      const err = Error(j.error || "L\u1ED7i k\u1EBFt n\u1ED1i");
      err.status = r.status;
      throw err;
    }
    return j.data;
  }
  async function open() {
    if (dlg?.open) return;
    dlg = document.createElement("dialog");
    document.body.append(dlg);
    dlg.innerHTML = "<p>\u0110ang t\u1EA3i\u2026</p>";
    dlg.showModal();
    try {
      mode = (await (await fetch("/api/index?action=status")).json()).mode;
      d = mode === "demo" ? M.migrate(JSON.parse(localStorage.getItem("storvex-demo-v1"))) : await rpc("list");
      if (!d.commercialSchema) d = await rpc("commercial.setup");
      draw();
    } catch (err) {
      dlg.textContent = err.message;
      const b = document.createElement("button");
      b.textContent = "\u0110\xF3ng";
      b.onclick = () => dlg.close();
      dlg.append(b);
    }
  }
  function draw() {
    const orders = d.commercialOrders, net = (o) => o.recognized - o.credited;
    dlg.innerHTML = `<div class="dialog-head"><h2>Mua b\xE1n & c\xF4ng n\u1EE3 \xB7 V1.4.0</h2><button data-c="close">\u0110\xF3ng</button></div><div class="dialog-body"><p role="status" id="c-status"></p>${sessionStorage.getItem(pendingKey()) ? '<button data-c="retry">Ki\u1EC3m tra / th\u1EED l\u1EA1i giao d\u1ECBch ch\u1EDD</button>' : ""}<div class="metrics"><article class="metric">Doanh thu thu\u1EA7n<strong>${fmt(orders.filter((o) => o.kind === "SALE").reduce((s, o) => s + net(o), 0))}</strong></article><article class="metric">L\u1EE3i nhu\u1EADn g\u1ED9p<strong>${fmt(orders.filter((o) => o.kind === "SALE").reduce((s, o) => s + net(o) - o.cost + o.returnCost, 0))}</strong></article></div><label>Lo\u1EA1i \u0111\u01A1n<select id="c-kind"><option value="SALE">B\xE1n h\xE0ng</option><option value="PURCHASE">Mua h\xE0ng</option><option value="POS">B\xE1n nhanh</option></select></label><label>\u0110\u1ED1i t\xE1c<select id="c-partner"></select></label><label>Kho<select id="c-wh">${opt(d.warehouses)}</select></label><label>V\u1ECB tr\xED<select id="c-loc"></select></label><label>Ng\xE0y \u0111\u1EBFn h\u1EA1n<input id="c-due" type="date"></label><div id="c-lines"></div><button data-c="add">+ M\u1EB7t h\xE0ng</button><label>Thanh to\xE1n POS<input id="c-paid" type="number" min="0" value="0"></label><button class="primary" data-c="create">X\xE1c nh\u1EADn \u0111\u01A1n</button><label>Ph\xED v\u1EADn chuy\u1EC3n nh\u1EADp h\xE0ng<input id="c-freight" type="number" min="0" value="0"></label><label>Ph\u01B0\u01A1ng th\u1EE9c POS<select id="c-method"><option value="cash">Ti\u1EC1n m\u1EB7t</option><option value="bank">Chuy\u1EC3n kho\u1EA3n</option><option value="other">Kh\xE1c</option></select></label><hr><button data-c="partner">Th\xEAm / s\u1EEDa \u0111\u1ED1i t\xE1c</button><button data-c="price">Th\xEAm b\u1EA3ng gi\xE1</button><button data-c="allocate">Ph\xE2n b\u1ED5 thanh to\xE1n</button><button data-c="report">B\xE1o c\xE1o & s\u1ED5 qu\u1EF9</button><label>Qu\xE9t m\xE3 s\u1EA3n ph\u1EA9m<input id="c-scan" placeholder="Barcode / SKU"></label><hr><h3>\u0110\u01A1n h\xE0ng v\xE0 c\xF4ng n\u1EE3</h3>${orders.slice().reverse().map((o) => `<section class="panel pad"><h3>${e(o.code)} \xB7 ${e(o.status)}</h3><p>\u0110\xE3 ghi nh\u1EADn ${fmt(net(o))} \xB7 C\xF2n ph\u1EA3i ${o.kind === "SALE" ? "thu" : "tr\u1EA3"} ${fmt(M.due(d, o))}</p>${o.lines.map((l) => `<div>${e(d.products.find((p) => p.id === l.productId)?.name)} \xB7 ${l.fulfilled}/${l.quantity} \xB7 Tr\u1EA3 ${l.returned}<button data-c="fulfill" data-id="${e(o.id)}" data-line="${e(l.id)}">Giao/nh\u1EADn</button><button data-c="return" data-id="${e(o.id)}" data-line="${e(l.id)}">Tr\u1EA3 h\xE0ng</button></div>`).join("")}<button data-c="print" data-id="${e(o.id)}">In ch\u1EE9ng t\u1EEB</button><button data-c="payment" data-id="${e(o.id)}">Thanh to\xE1n</button><button data-c="refund" data-id="${e(o.id)}">Ho\xE0n ti\u1EC1n</button><button data-c="cancel" data-id="${e(o.id)}">H\u1EE7y \u0111\u01A1n</button></section>`).join("")}</div>`;
    partners();
    locations();
    add();
    $("#c-scan").onkeydown = (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      const code = ev.target.value.trim();
      const p = d.products.find((x) => x.active && (x.sku === code || x.barcode === code));
      if (!p) {
        $("#c-status").textContent = "Kh\xF4ng t\xECm th\u1EA5y m\xE3";
        return;
      }
      let r = [...dlg.querySelectorAll(".c-line")].find((x) => x.querySelector(".c-product").value === p.id);
      if (r) r.querySelector(".c-qty").value = Number(r.querySelector(".c-qty").value) + 1;
      else {
        add();
        r = dlg.querySelector(".c-line:last-child");
        r.querySelector(".c-product").value = p.id;
        r.querySelector(".c-price").value = M.priceFor(d, p.id);
      }
      ev.target.value = "";
    };
    dlg.onchange = (ev) => {
      if (ev.target.id === "c-kind") partners();
      if (ev.target.id === "c-wh") locations();
      if (ev.target.classList.contains("c-product")) ev.target.closest(".c-line").querySelector(".c-price").value = M.priceFor(d, ev.target.value);
    };
    dlg.onclick = click;
  }
  function partners() {
    $("#c-partner").innerHTML = opt(d[$("#c-kind").value === "PURCHASE" ? "suppliers" : "customers"]);
  }
  function locations() {
    $("#c-loc").innerHTML = opt(d.locations.filter((l) => l.warehouseId === $("#c-wh").value));
  }
  function add() {
    $("#c-lines").insertAdjacentHTML("beforeend", `<div class="wh-grid c-line"><label>S\u1EA3n ph\u1EA9m<select class="c-product">${opt(d.products)}</select></label><label>SL<input class="c-qty" type="number" min="1" value="1"></label><label>\u0110\u01A1n gi\xE1<input class="c-price" type="number" min="0" value="0"></label><label>Gi\u1EA3m/\u0111\u01A1n v\u1ECB<input class="c-discount" type="number" min="0" value="0"></label><button data-c="remove">X\xF3a d\xF2ng</button></div>`);
  }
  async function click(ev) {
    const b = ev.target.closest("[data-c]");
    if (!b || busy) return;
    const k = b.dataset.c;
    if (k === "close") {
      dlg.close();
      dlg.remove();
      document.querySelector('[data-act="refresh"]')?.click();
      return;
    }
    if (k === "add") return add();
    if (k === "remove") return b.closest(".c-line").remove();
    if (k === "retry") {
      busy = true;
      try {
        const p = JSON.parse(sessionStorage.getItem(pendingKey()));
        d = await rpc(p.cmd, p.a, p.requestId);
        sessionStorage.removeItem(pendingKey());
        draw();
      } catch (err) {
        if (err.status === 422) sessionStorage.removeItem(pendingKey());
        $("#c-status").textContent = err.message;
      } finally {
        busy = false;
      }
      return;
    }
    let cmd = "commercial." + k, a = { id: b.dataset.id };
    if (k === "report" || k === "print") {
      const f = k === "report" ? { from: prompt("T\u1EEB ng\xE0y YYYY-MM-DD (tr\u1ED1ng: t\u1EA5t c\u1EA3)", "") || "", to: prompt("\u0110\u1EBFn ng\xE0y YYYY-MM-DD (tr\u1ED1ng: t\u1EA5t c\u1EA3)", "") || "" } : {};
      const r = M.report(d, f);
      const o = d.commercialOrders.find((x) => x.id === a.id);
      const sets = k === "print" ? [["Ch\u1EE9ng t\u1EEB n\u1ED9i b\u1ED9 " + o.code, o.lines], ["C\xF4ng n\u1EE3", r.debts.filter((x) => x.code === o.code)], ["Thanh to\xE1n", r.cash.filter((x) => x.code === o.code)]] : [["Giao d\u1ECBch mua b\xE1n", r.rows], ["C\xF4ng n\u1EE3 hi\u1EC7n t\u1EA1i", r.debts], ["S\u1ED5 thu chi", r.cash]];
      const w = window.open("", "_blank");
      if (!w) {
        $("#c-status").textContent = "Cho ph\xE9p c\u1EEDa s\u1ED5 b\xE1o c\xE1o";
        return;
      }
      const table = (rows) => {
        const keys = Object.keys(rows[0] || {});
        return '<table border="1" cellspacing="0" cellpadding="6"><thead><tr>' + keys.map((x) => "<th>" + e(x) + "</th>").join("") + "</tr></thead><tbody>" + rows.map((row) => "<tr>" + keys.map((x) => "<td>" + e(row[x]) + "</td>").join("") + "</tr>").join("") + "</tbody></table>";
      };
      w.document.write("<title>Storvex - B\xE1o c\xE1o</title><h1>Storvex</h1>" + sets.map(([name, rows]) => "<h2>" + e(name) + "</h2>" + table(rows)).join(""));
      w.document.close();
      const print = w.document.createElement("button");
      print.textContent = "In / l\u01B0u PDF";
      print.onclick = () => w.print();
      w.document.body.prepend(print);
      for (const [name, rows] of sets) {
        const b2 = w.document.createElement("button");
        b2.textContent = "CSV " + name;
        b2.onclick = () => {
          const keys = Object.keys(rows[0] || {}), esc = (v) => '"' + String(v ?? "").replace(/^[=+@-]/, "'$&").replace(/"/g, '""') + '"';
          const blob = new Blob(["\uFEFF" + [keys.join(","), ...rows.map((x) => keys.map((k2) => esc(x[k2])).join(","))].join("\n")], { type: "text/csv;charset=utf-8" });
          const url = URL.createObjectURL(blob), link = w.document.createElement("a");
          link.href = url;
          link.download = name + ".csv";
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1e3);
        };
        w.document.body.prepend(b2);
      }
      return;
    }
    if (k === "partner") {
      const kind = prompt("customers / suppliers", "customers");
      if (!kind) return;
      const code = prompt("M\xE3 \u0111\u1ED1i t\xE1c");
      if (!code) return;
      const old = (d[kind] || []).find((x) => x.code === code.toUpperCase());
      const name = prompt("T\xEAn", old?.name || "");
      if (!name) return;
      const meta = d.commercialPartners.find((x) => x.id === old?.id) || {};
      a = { kind, partner: { ...old, code, name, phone: prompt("\u0110i\u1EC7n tho\u1EA1i", old?.phone || "") || "", email: prompt("Email", old?.email || "") || "", address: prompt("\u0110\u1ECBa ch\u1EC9", old?.address || "") || "", taxCode: prompt("MST", old?.taxCode || "") || "" }, group: prompt("Nh\xF3m", meta.group || "") || "", bank: prompt("T\xE0i kho\u1EA3n ng\xE2n h\xE0ng", meta.bank || "") || "", creditLimit: Number(prompt("H\u1EA1n m\u1EE9c t\xEDn d\u1EE5ng", meta.creditLimit || 0)), terms: Number(prompt("H\u1EA1n thanh to\xE1n (ng\xE0y)", meta.terms || 0)) };
    } else if (k === "price") {
      const sku = prompt("SKU");
      const p = d.products.find((x) => x.sku === sku);
      if (!p) return;
      const type = prompt("retail / wholesale / group", "retail");
      if (!type) return;
      a = { productId: p.id, type, group: prompt("Nh\xF3m kh\xE1ch h\xE0ng", "") || "", price: Number(prompt("\u0110\u01A1n gi\xE1")), from: prompt("Ng\xE0y b\u1EAFt \u0111\u1EA7u YYYY-MM-DD", (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)), to: prompt("Ng\xE0y k\u1EBFt th\xFAc (t\xF9y ch\u1ECDn)", "") || "" };
    } else if (k === "allocate") {
      const raw = prompt("Nh\u1EADp m\xE3 \u0111\u01A1n:s\u1ED1 ti\u1EC1n, ph\xE2n c\xE1ch d\u1EA5u ph\u1EA9y");
      if (!raw) return;
      a = { method: prompt("cash / bank / other", "cash"), allocations: raw.split(",").map((x) => {
        const [code, n] = x.split(":");
        return { id: d.commercialOrders.find((o) => o.code === code.trim())?.id, amount: Number(n) };
      }) };
    } else if (k === "create") {
      const kind = $("#c-kind").value;
      cmd = "commercial." + (kind === "POS" ? "pos" : "order");
      a = { kind, partnerId: $("#c-partner").value, warehouseId: $("#c-wh").value, dueDate: $("#c-due").value, paid: Number($("#c-paid").value), freight: Number($("#c-freight").value), method: $("#c-method").value, lines: [...dlg.querySelectorAll(".c-line")].map((r) => ({ productId: r.querySelector(".c-product").value, locationId: $("#c-loc").value, quantity: Number(r.querySelector(".c-qty").value), price: Number(r.querySelector(".c-price").value), discount: Number(r.querySelector(".c-discount").value) })) };
    } else if (k === "fulfill" || k === "return") {
      const q = prompt("S\u1ED1 l\u01B0\u1EE3ng");
      if (q === null) return;
      a.quantity = Number(q);
      a.lineId = b.dataset.line;
      a.lines = [{ id: a.lineId, quantity: a.quantity }];
    } else if (k === "payment" || k === "refund") {
      const n = prompt("S\u1ED1 ti\u1EC1n");
      if (n === null) return;
      a.amount = Number(n);
      a.method = prompt("Ph\u01B0\u01A1ng th\u1EE9c cash / bank / other", "cash");
      if (!a.method) return;
    } else if (k === "cancel" && !confirm("H\u1EE7y \u0111\u01A1n ch\u01B0a giao?")) return;
    busy = true;
    try {
      if (mode === "demo") {
        d = C.action(d, cmd, a, { requestId: crypto.randomUUID() }).data;
        localStorage.setItem("storvex-demo-v1", JSON.stringify(d));
      } else {
        if (sessionStorage.getItem("storvex-pending")) throw Error("X\u1EED l\xFD giao d\u1ECBch kho \u0111ang ch\u1EDD tr\u01B0\u1EDBc");
        if (sessionStorage.getItem(pendingKey())) throw Error("C\xF3 giao d\u1ECBch ch\u01B0a r\xF5 k\u1EBFt qu\u1EA3. Ki\u1EC3m tra tr\u01B0\u1EDBc khi ti\u1EBFp t\u1EE5c.");
        const requestId = crypto.randomUUID();
        sessionStorage.setItem(pendingKey(), JSON.stringify({ cmd, a, requestId }));
        try {
          d = await rpc(cmd, a, requestId);
          sessionStorage.removeItem(pendingKey());
        } catch (err) {
          const latest = await rpc("list");
          if (latest.audit.some((x) => x.id === requestId)) {
            d = latest;
            sessionStorage.removeItem(pendingKey());
          } else {
            if (err.status === 422) sessionStorage.removeItem(pendingKey());
            throw err;
          }
        }
      }
      draw();
    } catch (err) {
      $("#c-status").textContent = err.message;
    } finally {
      busy = false;
    }
  }
  new MutationObserver(() => {
    const nav = document.querySelector(".sidebar");
    if (nav && !nav.querySelector("[data-commercial-open]")) {
      const b = document.createElement("button");
      b.className = "nav-item";
      b.dataset.commercialOpen = "1";
      b.textContent = "Mua b\xE1n & c\xF4ng n\u1EE3";
      b.onclick = open;
      nav.append(b);
    }
  }).observe(document.getElementById("app"), { childList: true, subtree: true });
})();
