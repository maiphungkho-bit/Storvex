(function(g) {
  const formats = ["CODE128", "EAN13", "EAN8", "UPCA", "QR"];
  function checkDigit(body) {
    return String((10 - body.split("").reverse().reduce((s, c, i) => s + Number(c) * (i % 2 === 0 ? 3 : 1), 0) % 10) % 10);
  }
  function normalize(value, type) {
    value = String(value ?? "").trim();
    if (!formats.includes(type) || !value || value.length > 120 || !/^[ -~]+$/.test(value)) throw Error("Mã hoặc định dạng không hợp lệ");
    const n = { EAN13: 13, EAN8: 8, UPCA: 12 }[type];
    if (n && (!/^\d+$/.test(value) || value.length !== n || checkDigit(value.slice(0, -1)) !== value.slice(-1))) throw Error("Sai độ dài hoặc checksum");
    return value;
  }
  function key(value) {
    value = String(value).trim();
    return /^\d{12}$/.test(value) ? "0" + value : value;
  }
  function catalog(products, rows) {
    const m = /* @__PURE__ */ new Map();
    for (const p of products) if (p.barcode) {
      const k = key(p.barcode);
      if (m.has(k)) m.set(k, null);
      else m.set(k, { productId: p.id, value: p.barcode, unitId: p.unitId, type: "CODE128", legacy: true });
    }
    for (const r of rows) {
      if (!r.active) continue;
      const k = key(r.value), prior = m.get(k);
      if (m.has(k) && (!prior || prior.productId !== r.productId)) m.set(k, null);
      else m.set(k, r);
    }
    return m;
  }
  function addLine(lines, p, unit, delta, kind, stock) {
    if (!Number.isSafeInteger(delta) || delta <= 0) throw Error("Số lượng không hợp lệ");
    const item = lines.find((l) => l.productId === p.id);
    const q = (item ? item.quantity : 0) + delta;
    if (q > 1e9 || kind === "OUT" && q > stock) throw Error("Vượt tồn kho");
    if (item) item.quantity = q;
    else lines.push({ productId: p.id, unitId: unit.id, quantity: q, unitPrice: p.price || 0 });
    return lines;
  }
  function counts(d, items) {
    const stocks = /* @__PURE__ */ new Map(), marks = /* @__PURE__ */ new Map();
    for (const l of d.ledger) {
      stocks.set(l.productId, (stocks.get(l.productId) || 0) + l.quantity);
      const m = marks.get(l.productId) || { n: 0, last: "" };
      marks.set(l.productId, { n: m.n + 1, last: l.id });
    }
    return items.map((x) => {
      const current = stocks.get(x.productId) || 0, m = marks.get(x.productId) || { n: 0, last: "" }, mark = m.n + ":" + m.last;
      return { ...x, current, mark, movement: current - x.system, stale: x.counted != null && (x.countStock !== current || x.countMark !== mark), difference: x.counted == null ? null : x.counted - current };
    });
  }
  g.StorvexBarcode = { formats, checkDigit, normalize, key, catalog, addLine, counts };
})(globalThis);
