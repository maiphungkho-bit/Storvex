# Storvex V1.8.0 — Báo cáo kiểm thử
Ngày bàn giao dự kiến: 31/12/2026 (giờ Việt Nam). Chính sách Complete Before Release: không đánh dấu PASS khi chưa chạy.

## 1. Nguồn và môi trường
- Source: ZIP V1.7.0 từ File Library, SHA-256 2c5336be846a4535ea4eccf718265ae96ff4fda989f82a0fa2de0c60db51ae9e; 1.263.492 byte.
- Node.js 22.24.0; npm ci; esbuild 0.28.2; Google Apps Script giả lập bằng VM + HMAC + Spreadsheet/Drive/Lock/Auth fixture.
- Chromium thật 153.0.8010.0 qua Playwright, desktop 1440×1000 và mobile viewport 390×844, sáng/tối.
- Không có tài khoản Sheets/Drive/MailApp/VAPID/thiết bị thật được kết nối trong lượt này. Không deploy, không push.

## 2. Kết quả
| Kiểm tra | Kết quả | Bằng chứng |
|---|---|---|
| npm ci / build | PASS | Code.gs hợp nhất và bundle do esbuild tạo; syntax, manifest, assets |
| Regression Node V1.0–V1.7 | PASS 84/84 | tests-v1/*.test.mjs, giữ bộ test hiện có |
| Test mới V1.8 và ổn định | PASS 26/26 | tests-v1/advanced.test.mjs |
| Tổng Node | PASS 110/110, 0 fail, 0 skip | npm test |
| DOM | PASS 5/5 | dashboard/product/draft/post/theme; barcode; warehouse; login/quyền; commerce/report |
| Chromium UI V1.8 | PASS PC/mobile, sáng/tối | scripts/browser-advanced-smoke.mjs, verification/browser-advanced-result.json |
| Chromium regression | PASS PC/mobile, sáng/tối | scripts/browser-security-smoke.mjs, verification/browser-security-result.json (đã chạy với migration V18) |
| Dữ liệu lớn logic | PASS | 5.000 SKU/20.000 bucket ATP index; 20.000 balance baseline, 1.000 grants/100.000 audit events trong fixture |
| Backup/restore V18 | PASS fixture | Full backup format 16 + version 1.8.0, advanced + ledger giữ nguyên; restore và kế hoạch duyệt/retry |
| QA Google Sheets/Drive/email/push | CHƯA TEST THỰC TẾ | LIVE-UAT.md |
| Camera/HID thực, in nhãn thật | CHƯA TEST THỰC TẾ | QR tạo/in workflow tích hợp, scan mã nhập tay + camera API; cần thiết bị thực |

## 3. Kiểm chứng 25 hạng mục
SCOPE-V1.8.0.md là ma trận yêu cầu → triển khai. Mỗi nhóm PASS dưới đây là kết quả code/fixture, không phải chứng nhận vận hành production.

| Nhóm | Bằng chứng nghiệm thu |
|---|---|
| Cây vị trí, map, QR, capacity, putaway | Tạo AREA/BIN bỏ cấp, ngưỡng kg/m³/sl, gợi ý bin, QR render và QR sai bị từ chối; Chromium map/QR, cấu hình |
| Lô, serial, truy xuất, FIFO/FEFO/LIFO | Migration lot metadata; bắt buộc lô/serial, mã trùng, ngày sai, exact physical order, giữ giá vốn bình quân |
| QC, status, reservation, ATP | Tồn không âm; các bucket trạng thái rời; giữ chỗ không vượt tồn; thời hạn/nhả/consume, chuyển giữ sang pick; dự kiến trừ SO chưa giữ đúng một lần |
| Transit và UOM | Chuyển nội bộ atomic; liên kho nhận từng phần/mất, serial, tỷ lệ hộp × 12 và số lượng base |
| Professional PO/QC/putaway | Draft/QC chưa tăng tồn; mã QR đúng và commit; direct commercial.fulfill bị chặn; browser end-to-end |
| Picking/packing/ship | Pick scan vị trí/lô/serial/số lượng, sai mã bị từ chối, tổng kiện khớp, ghi sổ một lần, COGS/revenue đúng |
| Return/loss/reversal | Trả đúng serial nguồn, bin putaway thực, cách ly hàng trả; ngăn hủy khi hàng gốc thiếu |
| Count/cycle/blind | Phiên vị trí/lô/serial, ẩn số sổ, ghi chênh lệch qua chứng từ, stale bị chặn, thêm serial phát hiện |
| Aging/ABC-XYZ/turnover/utilization | Aging theo receivedAt và bình quân vị trí; ABC/XYZ/vòng quay theo phân tích V15; map & dashboard, dữ liệu không trùng |
| Reconciliation & integrity | So sánh lượng chi tiết với ledger, transit khớp phiếu, serial unique/ledger origin, reservation không vượt, sửa giả bị từ chối |
| Quyền, approval, idempotency | Viewer bị chặn thao tác, kho khác và giá vốn ẩn; phê duyệt độc lập và execution/retry chỉ ghi một lần, optimistic conflict |
| Delivery diagnostics | Lease đang gửi và DONE không được đổi trạng thái tùy ý; quota/quiet deferral, report stale requeue, diagnostics admin; regression thông báo |

## 4. UI và Complete Before Release
Hai suite Chromium chạy qua server Node local và Apps Script VM ký HMAC (không mock UI). Bao gồm login, quản lý tài khoản, workflow, purchase/POS/report Excel/PDF, multipart state và phân trang, automation rule/preview/run/tick/inbox/preferences. V18 kiểm tra cấu hình mode, sức chứa/map/QR, nhập serial, giữ/nhả, PO/QC/putaway, pick/pack/ship, trả hàng, đếm mù và thêm hàng phát hiện, report/diagnostics. Kiểm kích thước viewport không tràn ngang trang; các form kiểm thứ tự DOM và tọa độ nút Hủy bên trái, Lưu/Xác nhận bên phải. Ảnh light/dark được render và xem lại; form mobile đã chỉnh nhãn và input full width. Không có page error trong kết quả JSON.

## 5. Phát hiện trong lượt nâng cấp và xử lý
- Form giữ chỗ gửi orderId rỗng từng lỗi đọc .find: đã chỉnh optional chain và thêm test chống tái phát.
- Receipt/serial phải theo dõi độc lập ledger; validation bắt buộc trước snapshot. Trả hàng sử dụng bin thực tế và serial chính xác; count stale không ghi đè.
- Giảm tính lại đề xuất/ATP bằng index một lượt; lọc lease chưa hết hạn khỏi batch để không chiếm suất; bảo vệ DISPATCHING/DONE, hoãn quota/quiet không đếm retry, báo cáo stale requeue.
- Nâng cấp không mở rộng role cũ, không tự triển khai production.

## 6. Giới hạn và quyết định cần Boss biết
- Các hạng mục được xây dựng đầy đủ trong phạm vi mô hình đã ghi tại SCOPE-V1.8.0.md: lưới tọa độ 6×4 thay vì CAD, mỗi tác vụ một dòng/bin, chu kỳ kiểm kê là nhãn kế hoạch, blind count ẩn số trong phiên; chưa có tối ưu tuyến đường hay auto-create lịch kiểm kê.
- Phân bổ lô lịch sử suy từ FEFO ledger, không có căn cứ để gán serial quá khứ; dữ liệu cũ hiển thị chưa theo dõi. Ngưỡng phê duyệt giao dịch mới dùng estimate unknown bảo thủ; thay đổi revision yêu cầu duyệt lại.
- Thời gian benchmark chỉ là logic fixture; không cam kết latency Google Sheets. Migration phải chạy thử trên bản sao có dữ liệu thật, đặc biệt với lịch sử lớn, quyền Google, quota, trigger, camera, máy in và Push.
- Chưa thực hiện GitHub/push/deploy. Tất cả hạng mục Live UAT ghi riêng trong LIVE-UAT.md; đây không phải lý do dừng source/build.

## 7. Kiểm tra đóng gói
ZIP một root Storvex-V1.8.0; gồm module source, lockfile, cấu hình, Code.gs và bundle.js, tài liệu, test và kết quả JSON. Loại node_modules/.git/.env thật/ảnh test/log. TXT migration chứa toàn bộ Code.gs sinh từ cùng build + wrapper chạy setupStorvexV180. Kiểm tra archive mở, thư mục hợp lệ, nội dung khớp, build/test từ bản giải nén trước khi bàn giao.
