# UAT V1.8.0 — Google Sheets / Drive / thiết bị thật (chưa thực hiện)

Không dùng môi trường production khi test đầu tiên. Sao chép Sheet và Drive vào sandbox riêng, dùng tài khoản Google và deployment test riêng; không thay ID production. Giữ log, ảnh, dữ liệu trước/sau, thời điểm và người test. Không ghép trạng thái này với fixture local.

| Mục | Các bước thực tế | Kỳ vọng |
|---|---|---|
| Backup & migration | Backup app + copy Sheet/Drive; dán Code.gs; chạy setupStorvexV180; chạy lại | Backup trước snapshot, preserve ledger/docs/products/users; mode Standard; không trùng snapshot/lô. |
| Quyền Google | Kiểm execution log, Script Properties, owner, Web App /exec, HMAC server, đăng nhập cũ | Không công khai dữ liệu; URL đúng; session/role giữ nguyên; truy cập kho đúng. |
| Sheet partition | Đối soát trước/sau từng kho/vị trí, test 1 lô + 1 serial, ghi trong sandbox; tải lại tab/app | Ledger, lot/serial, reservation, transfer khớp, snapshot COMMITTED; không trùng khi retry. |
| Quy trình Professional | Tạo PO/SO; QC/putaway đủ/một phần, pick/pack/ship; duyệt bằng người khác | Tồn/công nợ chỉ tăng/giảm khi ghi sổ; ngăn bypass phê duyệt. |
| Trả / kiểm kê / chuyển | Nhận từng phần, return/loss, đếm mù, count stale, serial trùng, giữ hết hạn | Không âm tồn, không double count, giữ serial/lot; audit có đầy đủ. |
| Drive | Tạo backup/media/Excel/PDF, checksum, preview/restore trong sandbox | File thật truy cập theo quyền; restore v18 bảo toàn advanced và ledger; revoke session như trước. |
| Tải lớn | Số lượng thật, thời gian migration/ghi/đọc, Sheets quota, snapshot parts, tải nhiều người | Đo thực tế, không suy diễn benchmark fixture thành SLA. Nếu chạm quota, chưa triển khai production. |
| Camera / HID / in | PC + Android/iOS hoặc PWA qua HTTPS; quét QR bin, mã hàng/serial, in nhãn vị trí/kiện | Máy thật đọc mã và vị trí khớp; từ chối sai mã; layout giấy đúng máy in. |
| Gmail / Push | Trigger sandbox, 1 recipient test, quota/quiet hours, VAPID, dispatcher, 404/410, unknown | Không gửi trùng; đo nhà cung cấp chấp nhận và xác minh thiết bị thực; không tự resend UNKNOWN. |
| Rollback | Test hạ về backup sandbox trước V18 khi chưa có giao dịch mới; khôi phục V18 sau giao dịch | Đối soát và giữ các bản backup; không hạ code đơn lẻ. |

**Trạng thái toàn bảng: Chưa chạy môi trường Google/thiết bị thực.** Build, regression, Chromium thật với backend Node + Apps Script VM là bằng chứng trong TEST-REPORT-V1.8.0.md. Chỉ đưa production sau UAT và quyết định Boss.
