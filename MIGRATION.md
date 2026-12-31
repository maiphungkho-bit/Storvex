# Migration V1.6.0 → V1.7.0

1. Sao lưu Sheet/Drive/deployment, tạm dừng ghi; giữ các ID và khóa nền.
2. Thay toàn bộ Code.gs bằng file tổng hợp trong google-apps-script (hoặc toàn bộ TXT migration gửi riêng, chỉ chọn một cách).
3. Chủ sở hữu chạy setupStorvexV170() hoặc runStorvexV170Migration() trong TXT. Hàm sao lưu spreadsheet trước, kiểm tra nền V16 và tạo bảng V17 idempotent; không reset tồn/tài khoản.
4. Deploy Apps Script New version và frontend/API V1.7.0.
5. Thêm cấu hình dispatcher/VAPID theo README; cài trigger qua installStorvexAutomationTrigger(), cấp MailApp/UrlFetch. Không cần mở app để lịch chạy.
6. Kiểm tra quyền/kênh/recipient với một quy tắc thử trước khi bật lịch gửi thật.

Không chạy lại migration legacy riêng lẻ, không hạ source đơn lẻ sau giao dịch. TXT là Google Apps Script, không phải SQL. removeStorvexAutomationTrigger() chỉ gỡ trigger automation của bản này. Google thật chưa UAT, ghi riêng ở LIVE-UAT.md.
