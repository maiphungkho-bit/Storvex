import { makeWorkbook } from "./excel.js";
import { jsPDF } from "jspdf";
const label = { id: "Mã", name: "Tên", productId: "Mã sản phẩm", warehouseId: "Kho", partnerId: "Đối tác", code: "Số chứng từ", quantity: "Số lượng", net: "Giá trị", cost: "Giá vốn", profit: "Lợi nhuận", date: "Ngày", balance: "Số dư", opening: "Đầu kỳ", recognized: "Ghi nhận", credited: "Trả hàng", paid: "Đã thanh toán", dueDate: "Hạn thanh toán", overdueDays: "Ngày quá hạn", value: "Giá trị tồn", openingValue: "Giá trị đầu kỳ", openingQuantity: "Tồn đầu kỳ", ageDays: "Tuổi tồn (ngày)", bucket: "Nhóm tuổi", forecast30: "Dự báo 30 ngày", reorder: "Đề xuất nhập", xyz: "XYZ", abc: "ABC", turnover: "Vòng quay", inventoryDays: "Ngày tồn", stockoutDays: "Ngày hết hàng", stockoutRate: "Tỷ lệ hết hàng", dailyDemand: "Nhu cầu/ngày", safetyStock: "Tồn an toàn", current: "Kỳ này", previous: "Kỳ trước", change: "Thay đổi", metric: "Chỉ tiêu", method: "Phương thức", amount: "Số tiền" };
export const fieldLabel = (k) => label[k] || k;
export const display = (v) => v == null ? "Chưa xác định / bị giới hạn" : typeof v === "number" ? new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(v) : typeof v === "boolean" ? v ? "Có" : "Không" : String(v);
export function download(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1e3);
}
export function exportXlsx(columns, rows, name) {
  download(new Blob([makeWorkbook(columns.map(fieldLabel), rows.map((r) => columns.map((k) => r[k] ?? "")))], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), name + ".xlsx");
}
let font;
export async function reportPdf(title, columns, rows, fontBytes) {
  if (!fontBytes) {
    if (!font) {
      const r = await fetch("/fonts/DejaVuSans.ttf");
      if (!r.ok) throw Error("Không tải được font PDF tiếng Việt");
      font = new Uint8Array(await r.arrayBuffer());
    }
    fontBytes = font;
  }
  let raw = "";
  for (let i = 0; i < fontBytes.length; i += 8192) raw += String.fromCharCode(...fontBytes.subarray(i, i + 8192));
  const pdf = new jsPDF({ orientation: columns.length > 5 ? "landscape" : "portrait", unit: "mm", format: "a4", compress: true });
  pdf.addFileToVFS("StorvexSans.ttf", btoa(raw));
  pdf.addFont("StorvexSans.ttf", "StorvexSans", "normal");
  pdf.setFont("StorvexSans");
  const width = pdf.internal.pageSize.getWidth(), height = pdf.internal.pageSize.getHeight(), cell = (width - 20) / Math.max(1, columns.length);
  let y = 22;
  function header() {
    pdf.setFontSize(12);
    pdf.text(title, 10, 12);
    pdf.setFontSize(7);
    columns.forEach((k, i) => pdf.text(pdf.splitTextToSize(fieldLabel(k), cell - 3), 10 + i * cell, 21));
    y = 29;
  }
  header();
  for (const r of rows) {
    const lines = columns.map((k) => pdf.splitTextToSize(display(r[k]), cell - 3)), h = Math.max(...lines.map((x) => x.length), 1) * 3.5 + 3;
    if (y + h > height - 14) {
      pdf.addPage();
      header();
    }
    lines.forEach((ls, i) => pdf.text(ls, 10 + i * cell, y));
    y += h;
  }
  for (let n = 1; n <= pdf.getNumberOfPages(); n++) {
    pdf.setPage(n);
    pdf.setFontSize(7);
    pdf.text("Storvex · " + n + "/" + pdf.getNumberOfPages(), 10, height - 7);
  }
  return pdf;
}
export async function exportPdf(title, columns, rows, name) {
  const pdf = await reportPdf(title, columns, rows);
  download(new Blob([pdf.output("arraybuffer")], { type: "application/pdf" }), name + ".pdf");
}
