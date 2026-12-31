# Phạm vi V1.7.0 — Automation & Notifications

Phạm vi 20 hạng mục Boss duyệt; nền V1.6.0. Source đã triển khai các phần sau, kiểm thử thật Google/thiết bị tách riêng.

| # | Hạng mục | Triển khai |
|---|---|---|
| 01 | Notification Center | Chuông, chưa đọc, loại/ngày/tìm kiếm, đánh dấu, mở chứng từ theo quyền |
| 02 | Real-time Notifications | Audit event cursor, scheduler, badge polling khi tab hiện; không giả WebSocket |
| 03 | Smart Inventory Alerts | Hết/thiếu/gần thiếu/dư/thiếu dự kiến theo kho; trạng thái/cooldown, không spam theo mỗi biến động |
| 04 | Expiration Alerts | Tag lô/hạn, cảnh báo ngưỡng ngày, FEFO theo kho/vị trí, warn/block xuất |
| 05 | Slow-moving Inventory | FIFO tuổi lượng + ngày không xuất; kế thừa báo cáo giá trị tồn |
| 06 | Automatic Reorder | Tồn + đang về − cam kết, target, một đề xuất OPEN, không ghi tồn |
| 07 | Automation Rule Builder | Trigger/AND/OR/actions, editor visual, preview không side effect, bật/tắt/copy/version |
| 08 | Scheduled Tasks | Giờ/ngày/tuần/tháng, giờ Việt Nam, trigger độc lập browser |
| 09 | Approval Notifications | Quy tắc chờ duyệt mặc định, đúng bước/người được phép, kết quả cho người yêu cầu |
| 10 | Approval Reminders | Hạn giờ, trạng thái quá hạn, cảnh báo manager có quyền sau ngưỡng, dừng khi đã xử lý |
| 11 | Payment Reminders | Khoản phải thu/trả biết hạn và số dư dương, dừng trả đủ |
| 12 | Email Notifications | MailApp, quota, HTML escape, người nhận theo user/role/group/department/email tài khoản, link App |
| 13 | Push Notifications | VAPID/web-push Node, subscription/thu hồi, service worker nền, endpoint allowlist, nội dung chung |
| 14 | Automated Reports | XLSX/PDF private, kỳ lịch, dispatch rendering, revision/policy guard, ready notice/email/push |
| 15 | Notification Preferences | App/Email/Push từng loại, giờ không làm phiền Email/Push, device revoke |
| 16 | Notification Templates | Biến whitelist, xem trước/reset/gửi thử theo kênh của chính mình |
| 17 | Automation History | Rule/job ID, trạng thái, lần chạy, lỗi, lần kế/hoàn tất, audit quản trị |
| 18 | Background Task Manager | Queue ưu tiên, worker batch, pause/cancel/retry, global pause, cleanup xác nhận |
| 19 | Smart Retry & Recovery | ID ổn định, version, lease, backoff, resume cursor, UNKNOWN không tự gửi lại |
| 20 | Security & Performance | Chiếu dữ liệu theo recipient, kiểm tra lại quyền/điều kiện, khóa ScriptLock, migration backup-first, restore không replay |

## Ranh giới thiết kế

- Giữ nền Sheets/Drive/Apps Script/Vercel. Trigger không có SLA giây chính xác; Google thật chưa UAT.
- Email list chỉ tài khoản đã đăng ký để có chính sách quyền. Không gửi dữ liệu nhạy cảm ra người ngoài không có tài khoản.
- Report file giữ private, tải qua endpoint gắn user và fingerprint quyền; email gửi link App, không đính kèm nội dung tồn/công nợ ra ngoài.
- Lô cũ chưa có hạn không suy đoán. Tag metadata không đổi lượng/giá vốn. Không sửa hồi tố sau khi có xuất. FEFO là thứ tự phân bổ lượng, không đổi bình quân giá vốn; thao tác vật lý phải khớp lô/vị trí.
- Kênh ngoài không có giao dịch nguyên tử với Sheet; UNKNOWN cần kiểm tra thủ công, không tuyên bố exactly-once hoặc đã đọc.
- Quy tắc backup cần super admin và phạm vi toàn kho. Worker không tự duyệt/ghi kho.
