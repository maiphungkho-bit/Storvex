# Roadmap Storvex

| Phiên bản | Mục tiêu/chức năng | Công việc kỹ thuật/dữ liệu | Điều kiện hoàn thành | Trạng thái/phụ thuộc |
|---|---|---|---|---|
| V1.0.0 | Core Inventory | State/ledger/Sheets | Luồng kho cơ bản | Kế thừa |
| V1.1.0 | Documents & Backup | Media/Drive | Lưu và backup | Kế thừa |
| V1.2.0 | Barcode & QR | Scanner/label/stocktake | Luồng quét | Kế thừa, thiết bị thật UAT riêng |
| V1.3.0 | Multi-Warehouse | Warehouse/location/transfer | Không trộn tồn | Kế thừa |
| V1.4.0 | Commercial | Mua/bán/POS/thu chi | Partial/COGS/credit | Kế thừa từ V1.6 đã sửa tồn đọng |
| V1.5.0 | Analytics & Reports | As-of, builder, exports | Bộ báo cáo và UX | Kế thừa từ V1.6 |
| V1.6.0 | User & Permission | Account/role/warehouse/MFA/workflow/full backup | Build/tests/source | Đã bàn giao; Live UAT riêng |
| **V1.7.0** | **Automation & Notifications — 20 hạng mục** | Rules, schedules, queue, channels, expiry/FEFO, private reports, migration | Build/tests/browser và ZIP đầy đủ; giới hạn Live ghi riêng | **Đã xây dựng source; trạng thái kiểm thử trong TEST-REPORT-V1.7.0.md; chưa deploy/Google UAT** |
| V1.7.1 | Delivery Diagnostics & Stabilization | Chẩn đoán kênh và phản hồi Live UAT | Boss chọn phạm vi trước khi code | **Đề xuất tiếp theo, chưa chốt/chưa xây dựng** |
| V2.0.0 | Enterprise Inventory | Phạm vi doanh nghiệp chưa chốt | Thiết kế sau | Dự kiến |

Không tự xây dựng phiên bản tiếp theo. Source mới giữ đúng nền ZIP V1.6.0; xuất bản và tích hợp tài khoản thật chỉ ghi đã làm khi có bằng chứng.
