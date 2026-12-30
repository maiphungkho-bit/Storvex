# Storvex — Roadmap cập nhật 30/12/2026

| Phiên bản | Mục tiêu | Chức năng chính | Công việc kỹ thuật/dữ liệu | Điều kiện hoàn thành | Trạng thái/phụ thuộc |
|---|---|---|---|---|---|
| V1.0.0 | Core Inventory | Danh mục, nhập/xuất/tồn | State/ledger, Sheets/Drive | Đối chiếu số liệu | Baseline lịch sử |
| V1.1.0 | Document & Backup | Tài liệu và backup | Metadata/Drive | Giữ dữ liệu/file | Được kế thừa; full backup/restore bổ sung ở V1.6 |
| V1.2.0 | Barcode & QR | Scanner, mã, tem, kiểm kê | Catalog, QR/PDF | Luồng nhập quét đúng, thiết bị UAT riêng | Kế thừa và tăng tải thêm/cleanup/permission ở V1.6 |
| V1.3.0 | Multi-Warehouse | Kho/vị trí/chuyển | Ledger theo kho | Không trộn tồn, giữ giá trị | Kế thừa; approval automatic bổ sung ở V1.6 |
| V1.4.0 | Purchasing & Sales | Mua/bán/thu chi/trả | Commercial ledger | Partial, COGS, ship, credit đúng | Tồn đọng source được xử lý trong V1.6 |
| V1.5.0 | Analytics & UX | Báo cáo/điều hướng | Analytics/query/UI | As-of, bộ báo cáo, export, builder | Tồn đọng source được xử lý trong V1.6 |
| **V1.6.0** | **User & Permission Management** | 25 nhóm user/quyền/bảo mật/workflow + backlog | Security schema, immutable partitions, full backups, bounded state, APIs và UI | Build/tests cục bộ + bàn giao full source; Google/thiết bị ghi riêng | **Đã xây dựng và đóng gói source; Live UAT chưa thực hiện** |
| V1.7.0 | Automation & Notifications | Rule cảnh báo, lịch chạy, notification center, retry/delivery history, tùy chọn theo user | Job queue, scheduler, idempotency và quyền | Chốt phạm vi rồi build; tích hợp trên V1.6 | **Dự kiến, chưa xây dựng** |
| V2.0.0 | Enterprise Inventory | Phạm vi doanh nghiệp theo roadmap sau | Chưa chốt thiết kế | Phụ thuộc các bản trước | Dự kiến |

V1.7.0 là hướng phát triển tiếp theo; không tự chạy xây dựng bản đó. Trạng thái Google/thiết bị nằm trong LIVE-UAT.md, không gộp với trạng thái bàn giao source.
