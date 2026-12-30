import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
const xml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
const letter = (n) => {
  let s = "";
  for (; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
  return s;
};
export function makeWorkbook(headers, rows) {
  const all = [headers, ...rows], sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${all.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    const ref = `${letter(ci + 1)}${ri + 1}`;
    return typeof v === "number" && Number.isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${xml(v)}</t></is></c>`;
  }).join("")}</row>`).join("")}</sheetData></worksheet>`;
  return zipSync({ "[Content_Types].xml": strToU8(`<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`), "_rels/.rels": strToU8(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`), "xl/workbook.xml": strToU8(`<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Storvex" sheetId="1" r:id="rId1"/></sheets></workbook>`), "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`), "xl/worksheets/sheet1.xml": strToU8(sheet) }, { level: 6 });
}
function parse(text) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw Error("Excel có XML không hợp lệ.");
  return doc;
}
export function parseWorkbook(bytes) {
  if (bytes.byteLength > 15e5) throw Error("File Excel tối đa 1,5 MB.");
  const entries = unzipSync(bytes, { filter: (f) => f.name === "xl/worksheets/sheet1.xml" && f.originalSize <= 2e6 || f.name === "xl/sharedStrings.xml" && f.originalSize <= 1e6 });
  const data = entries["xl/worksheets/sheet1.xml"];
  if (!data || data.byteLength > 2e6) throw Error("Chỉ hỗ trợ sheet đầu tiên, tối đa 2 MB XML.");
  const strings = entries["xl/sharedStrings.xml"];
  if (strings && strings.byteLength > 1e6) throw Error("Bảng chuỗi quá lớn.");
  const shared = strings ? [...parse(strFromU8(strings)).getElementsByTagName("si")].map((el) => [...el.getElementsByTagName("t")].map((t) => t.textContent).join("")) : [];
  const rows = [...parse(strFromU8(data)).getElementsByTagName("row")];
  if (rows.length > 202) throw Error("Tối đa 200 dòng dữ liệu.");
  return rows.map((row) => {
    const cells = [];
    for (const cell of row.getElementsByTagName("c")) {
      const ref = cell.getAttribute("r") || "A1", letters = ref.match(/^[A-Z]+/)?.[0] || "A";
      let col = 0;
      for (const c of letters) col = col * 26 + c.charCodeAt(0) - 64;
      const type = cell.getAttribute("t"), raw = cell.getElementsByTagName("v")[0]?.textContent ?? "";
      cells[col - 1] = type === "s" ? shared[Number(raw)] ?? "" : type === "inlineStr" ? [...cell.getElementsByTagName("t")].map((t) => t.textContent).join("") : type === "n" || !type ? raw : raw;
    }
    return cells;
  });
}
