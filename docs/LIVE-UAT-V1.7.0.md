# Google/thiết bị Live UAT — V1.7.0

**Chưa thực hiện trên hệ thống thật trong lần bàn giao.** Mục này độc lập trạng thái hoàn thiện source/build/local, không chặn bàn giao ZIP.

| Nhóm | Cần xác minh trên môi trường thật |
|---|---|
| Nâng cấp | Backup Sheet/Drive; setupStorvexV170 chạy lại an toàn, giữ ID/tồn/user; quyền tài khoản chủ |
| Triển khai | GAS new version, Vercel Node22/env, API status và đăng nhập |
| Trigger | Cài một trigger, cấp Sheets/Drive/MailApp/UrlFetch, chạy khi đóng app, log/quota/timing |
| Thông báo | Cảnh báo đúng kho/người, badge/chưa đọc, đổi quyền trước khi gửi, deep link sau login |
| Email | Gửi đúng địa chỉ, HTML/link, hạn mức, quiet hours, lỗi và UNKNOWN |
| Push | HTTPS/VAPID/secret, đăng ký trên trình duyệt thực, PWA/iOS, đóng app, unsubscribe/reassign/410 |
| Báo cáo | Excel/PDF Unicode private trên Drive, tải theo owner/quyền, deployment có font |
| Nghiệp vụ | Định mức/đề xuất, lô/FEFO so thao tác kho thật, công nợ trả đủ, luồng duyệt nhiều cấp |
| Tải | Latency/50 phiên thực/quota Sheets/Drive, queue lớn, trigger chồng, interrupted sends |
| Backup/restore | Full backup config/binary, queue không replay, scheduler pause/rules tắt, restore rollback |
| Thiết bị cũ | Camera/flash/HID/barcode/máy in, PC/mobile sáng/tối và offline |

Các ca Node/GAS VM/Chromium trong test report không được coi là đã đạt các mục Live này. Không cần cung cấp secret trong chat; cấu hình chúng tại Google/Vercel của Boss.
