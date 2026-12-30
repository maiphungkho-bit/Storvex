# V1.6.0 — Release gate ĐANG MỞ

Ngày 30/12/2026. Checkpoint 1.6.0-dev.1. Không bàn giao như bản V1.6.0 hoàn chỉnh, không triển khai production.

## Các điều kiện đã xác định

- Người dùng đã yêu cầu Complete Before Release, xử lý dứt điểm tồn đọng, bảo toàn dữ liệu/cấu hình, không chuyển thiếu sót sang V1.7.0 và không PASS nội dung chưa kiểm thử.
- Đã truy hồi các nhóm chức năng và một phần AC từ hội thoại cũ. Chưa có **nguyên văn toàn bộ 25 AC và 12 điều kiện**; không tự dựng lại danh sách 12 điều kiện hoặc tính phần trăm hoàn tất.
- AC18 bao gồm workflow nhiều cấp tuần tự/song song, trả lại, từ chối, thu hồi, bổ sung; code checkpoint đã bổ sung cho phiếu nhập/xuất. Chưa nghiệm thu toàn bộ các loại nghiệp vụ thương mại/chuyển kho.
- AC22 yêu cầu đồng bộ cấu hình đa thiết bị và xử lý xung đột; đã có lưu theo tài khoản/version conflict/polling, chưa kiểm thử đồng bộ trên hai thiết bị vật lý.
- AC24 yêu cầu không vượt quyền qua URL/API/export/ID; đã có policy và projection tại server cùng một số kiểm thử từ chối. Chưa có kiểm định toàn bộ đường đi và các loại dữ liệu.
- Các mục tiêu 50 người dùng, 100.000+ audit/activity, 1.000+ quyền chỉ có kiểm thử fixture. Không được diễn giải thành benchmark Google Sheets thật.

## Phần còn chặn phát hành

| Nhóm | Tình trạng thực tế | Cần làm |
|---|---|---|
| Đặc tả gốc | Chưa có đủ 25 AC/12 điều kiện | Truy hồi/nhận nguyên văn, đối chiếu từng mục |
| Phân quyền toàn hệ thống | Đã có lớp policy, projection và nhiều test | Kiểm tra bao phủ toàn bộ API, import/export, file, nghiệp vụ và dữ liệu đầu ra; rà soát bảo mật độc lập |
| Workflow | Có nhiều cấp cho phiếu nhập/xuất | Bao phủ các loại nghiệp vụ trong đặc tả gốc, nhất là luồng ghi kho tự động của thương mại/kiểm kê/chuyển kho |
| Field rights/UX | Có che trường và gợi ý ẩn menu/nút | Rà soát mọi màn/luồng cũ, biểu diễn chính xác dữ liệu bị ẩn thay vì hiểu là 0 |
| Node/hosting | Build/test bằng Node24.24 | Xác minh runtime Node22 theo cấu hình baseline và Vercel thật |
| Browser/thiết bị | JSDOM đạt; Chromium launcher thiếu binary | Browser thực PC/mobile, sáng/tối, camera/HID/in tem, đa thiết bị |
| Migration/backup/rollback | VM đã kiểm tra backup-first, chạy lại, lỗi giả lập | Chạy trên bản sao Google thật, kiểm tra dữ liệu/Drive và phục hồi toàn hệ thống; backup hiện hành chưa gồm đầy đủ security/media |
| Tải lớn/đồng thời | 50 phiên, 100k audit, 1000 quyền trong VM/in-memory | Benchmark Google thật; xem xét script lock, quota, chỉ mục và độ trễ |
| Tồn đọng V1.4 | Theo TEST-REPORT-V1.4.0.md | Giới hạn snapshot, đủ báo cáo/XLSX/PDF, camera POS, phí vận chuyển, giá vốn lịch sử và các hạng mục còn lại |
| Tồn đọng V1.5 | Theo TEST-REPORT-V1.5.0.md | Dashboard/report builder/charts/aging/forecasting/as-of report, phân vùng/pagination nghiệp vụ, navigation/card/lazy loading và phần còn thiếu |

Các tồn đọng trong hai báo cáo baseline vẫn nằm trong V1.6, không chuyển sang V1.7. Source checkpoint chỉ bảo toàn tiến độ; không phải Full Source ZIP được nghiệm thu/phát hành.
