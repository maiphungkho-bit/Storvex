# Storvex V1.6.0-dev.1 — Kết quả kiểm thử cục bộ

Ngày: 30/12/2026, giờ Việt Nam. Source nền là ZIP V1.5.0 Boss gửi trong lượt này, không phải V1.5.1. **Chưa đạt release gate.**

## Đã chạy

- `npm ci --no-audit --no-fund`: đạt; có cảnh báo engine vì package giữ Node22 còn môi trường hiện tại Node24.24.
- `npm test`: đạt, bao gồm build tạo lại Code.gs/browser bundle, syntax/JSON/source checks.
- **42 Node tests: 42 PASS, 0 FAIL.** Các test nghiệp vụ cũ vẫn được chạy; fixture auth API/GAS được cập nhật theo cơ chế phiên mới, không bỏ qua kiểm tra xác thực.
- DOM smoke cũ: dashboard, thêm sản phẩm, lưu nháp, xác nhận, tồn, theme; barcode 100 sự kiện kiểu HID, chuyển nháp không ghi tồn; tạo/chọn kho, phiếu chọn trước kho — đạt.
- DOM smoke quản trị kết hợp API với Apps Script VM: đăng nhập/CSRF, tạo user, tạo role qua ma trận, xem phiên, sửa hồ sơ, thứ tự Hủy → Lưu, đăng xuất, buộc đổi mật khẩu tạm — đạt.
- Security tests: password scrypt, RFC6238 vectors, mã hóa MFA gắn user, challenge một lần, thu hồi phiên theo epoch, CSRF, kho/owner/nhóm/phòng ban, che trường, chặn API/file ngoài phạm vi, super cuối cùng, conflict, TOTP replay/recovery một lần, workflow nhiều cấp/ủy quyền — đạt trong phạm vi test.
- Lỗi ID yêu cầu dùng lại với dữ liệu khác được kiểm thử bằng kết quả từ chối; đây là test âm có chủ đích.

## Kiểm thử tải mô phỏng

| Test | Quy mô/kết quả | Giới hạn |
|---|---|---|
| API đồng thời | 50 yêu cầu với 50 phiên; identity không bị trộn | Promise.all + Node handler + Apps Script VM; không phải 50 người dùng trên Google |
| Audit | 100.000 bản ghi; đọc 5 trang × 100, ID không trùng | Dữ liệu fixture trong bộ nhớ; kiểm tra code đường đọc phân trang |
| Quyền | 1.000 grant; 10.000 lần đánh giá | Engine trong Node; không đại diện độ trễ UI/Google |
| Regression baseline | 5.000 sản phẩm, 20 kho/20.000 balances, 500 tem | Theo test fixture kế thừa; camera/in/Google chưa chạy |

Thời gian đo cụ thể nằm trong test-run log đi kèm checkpoint. Không dùng các con số đó làm SLA hoặc bằng chứng đạt benchmark Live.

## Chưa chạy / chưa đạt điều kiện phát hành

- Google Sheets/Drive thật, deploy Vercel, migration/restore/rollback thật, 50 concurrent users trên hệ thống thật.
- Browser PC/mobile thật: đã thử script Playwright nhưng launcher `/usr/bin/chromium` thiếu binary `/usr/lib/chromium/chromium`. **Không có PASS Chromium, không có kết quả screenshot/viewport.**
- Node22/Vercel runtime; thiết bị camera/HID, máy in, đồng bộ hai thiết bị thật.
- Toàn bộ nguyên văn 25 AC/12 điều kiện; toàn bộ tồn đọng V1.4/V1.5/V1.5.1. Xem RELEASE-GATE-V1.6.0.md.

Không đánh dấu test chưa chạy là PASS; không phát hành ZIP V1.6.0 hoàn chỉnh.
