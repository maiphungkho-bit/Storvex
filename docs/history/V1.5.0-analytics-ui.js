(() => {
  const A = globalThis.StorvexAnalytics, e = (x) => String(x ?? "\u2014").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]), fmt = (x) => x == null ? "Ch\u01B0a x\xE1c \u0111\u1ECBnh" : Number(x).toLocaleString("vi-VN", { maximumFractionDigits: 2 });
  let dialog, d;
  async function open() {
    if (dialog?.open) return;
    dialog = document.createElement("dialog");
    document.body.append(dialog);
    dialog.innerHTML = "<p>\u0110ang t\u1EA3i\u2026</p>";
    dialog.showModal();
    try {
      let draw2 = function() {
        try {
          const f = { from: q("#a-from").value, to: q("#a-to").value, warehouseId: q("#a-wh").value };
          if (f.from && f.to && f.from > f.to) throw Error("Kho\u1EA3ng ng\xE0y kh\xF4ng h\u1EE3p l\u1EC7");
          const a = A.analyze(d, f);
          rows = a[q("#a-report").value];
          const keys = Object.keys(rows[0] || {});
          q("#a-result").innerHTML = '<p>T\u1ED3n kho v\xE0 c\xF4ng n\u1EE3 l\xE0 s\u1ED1 hi\u1EC7n t\u1EA1i; d\u1EF1 b\xE1o ch\u1EC9 l\xE0 trung b\xECnh \u0111\u01A1n gi\u1EA3n, c\u1EA7n ch\u1ECDn kho\u1EA3ng ng\xE0y \u0111\u1EE7 d\xE0i.</p><div class="metrics">' + [["Doanh thu", a.revenue], ["Gi\xE1 v\u1ED1n", a.cogs], ["L\u1EE3i nhu\u1EADn g\u1ED9p", a.profit], ["Gi\xE1 tr\u1ECB t\u1ED3n", a.inventoryValue], ["Ph\u1EA3i thu", a.receivable], ["Ph\u1EA3i tr\u1EA3", a.payable]].map(([n, v]) => `<article class="metric">${n}<strong>${fmt(v)}</strong></article>`).join("") + '</div><div class="table-wrap"><table><thead><tr>' + keys.map((k) => `<th>${e(k)}</th>`).join("") + "</tr></thead><tbody>" + rows.slice(0, 200).map((r) => "<tr>" + keys.map((k) => `<td>${e(typeof r[k] === "number" ? fmt(r[k]) : r[k])}</td>`).join("") + "</tr>").join("") + "</tbody></table></div><p>Hi\u1EC3n th\u1ECB t\u1ED1i \u0111a 200 d\xF2ng; CSV xu\u1EA5t to\xE0n b\u1ED9 k\u1EBFt qu\u1EA3.</p>";
        } catch (err) {
          q("#a-result").textContent = err.message;
          rows = [];
        }
      };
      var draw = draw2;
      const status = await (await fetch("/api/index?action=status")).json();
      if (status.mode === "demo") d = JSON.parse(localStorage.getItem("storvex-demo-v1"));
      else {
        const r = await fetch("/api/index?action=list", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }), j = await r.json();
        if (!r.ok || !j.ok) throw Error(j.error || "Kh\xF4ng t\u1EA3i \u0111\u01B0\u1EE3c d\u1EEF li\u1EC7u");
        d = j.data;
      }
      dialog.innerHTML = '<div class="dialog-head"><h2>Ph\xE2n t\xEDch V1.5.0</h2><button id="a-close">\u0110\xF3ng</button></div><div class="dialog-body"><label>T\u1EEB ng\xE0y<input type="date" id="a-from"></label><label>\u0110\u1EBFn ng\xE0y<input type="date" id="a-to"></label><label>Kho<select id="a-wh"><option value="">T\u1EA5t c\u1EA3</option>' + d.warehouses.map((w) => `<option value="${e(w.id)}">${e(w.name)}</option>`).join("") + '</select></label><label>B\xE1o c\xE1o<select id="a-report"></select></label><button id="a-run">Xem b\xE1o c\xE1o</button> <button id="a-export">CSV</button><div id="a-result"></div></div>';
      const q = (s) => dialog.querySelector(s), types = { inventory: "T\u1ED3n kho / nhu c\u1EA7u / \u0111\u1EC1 xu\u1EA5t nh\u1EADp", products: "ABC / l\u1EE3i nhu\u1EADn s\u1EA3n ph\u1EA9m", customers: "Kh\xE1ch h\xE0ng", suppliers: "Nh\xE0 cung c\u1EA5p", warehouses: "Kho", debts: "C\xF4ng n\u1EE3 hi\u1EC7n t\u1EA1i", trend: "Doanh thu theo th\xE1ng", cash: "D\xF2ng ti\u1EC1n", rows: "Chi ti\u1EBFt mua b\xE1n" };
      q("#a-report").innerHTML = Object.entries(types).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
      let rows = [];
      q("#a-close").onclick = () => dialog.close();
      q("#a-run").onclick = draw2;
      q("#a-report").onchange = draw2;
      q("#a-export").onclick = () => {
        if (!rows.length) return;
        const keys = Object.keys(rows[0]), cell = (x) => '"' + String(x ?? "").replace(/^[=+@\-]/, "'$&").replace(/"/g, '""') + '"', url = URL.createObjectURL(new Blob(["\uFEFF" + [keys, ...rows.map((r) => keys.map((k) => r[k]))].map((r) => r.map(cell).join(",")).join("\n")], { type: "text/csv" })), a = document.createElement("a");
        a.href = url;
        a.download = "storvex-analytics.csv";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1e3);
      };
      draw2();
    } catch (err) {
      dialog.textContent = err.message;
      const b = document.createElement("button");
      b.textContent = "\u0110\xF3ng";
      b.onclick = () => dialog.close();
      dialog.append(b);
    }
  }
  g();
  function g() {
    globalThis.StorvexOpenAnalytics = open;
  }
})();
