# Storvex — Roadmap, cập nhật 30/12/2026

| Phiên bản | Mục tiêu | Chức năng chính | Kỹ thuật/dữ liệu | Điều kiện hoàn thành | Trạng thái và phụ thuộc |
|---|---|---|---|---|---|
| V1.0.0 | Quản lý kho lõi | Danh mục, nhập/xuất/tồn | Sheets/Drive, snapshot | Đối chiếu tồn, migration | Baseline lịch sử; không nghiệm thu lại trong lần này |
| V1.1.0 | Document & Backup | Tệp, backup/restore | Metadata, Drive | Khôi phục đủ dữ liệu/phạm vi đã chốt | Còn giới hạn từ baseline |
| V1.2.0 | Barcode & QR | Mã, quét, tem, kiểm kê | Catalog, scanner, PDF | Thiết bị và Live UAT | Có source/test cục bộ; chưa xác nhận thiết bị thật |
| V1.3.0 | Multi-Warehouse | Vị trí, chuyển kho | Ledger theo kho | Đối chiếu nhập/xuất/chuyển | Test cục bộ đạt; Live UAT còn mở |
| V1.4.0 | Purchasing & Sales | Đơn, thanh toán, trả hàng | Thương mại, giá vốn | Đủ phạm vi 25 hạng mục và tồn đọng | Development candidate; chưa hoàn tất |
| V1.5.0 | Advanced Reports & Analytics | Phân tích, điều hướng | Báo cáo, lưu trữ | Đủ 27 hạng mục + tồn đọng | ZIP Boss gửi là baseline candidate, chưa hoàn tất |
| V1.5.1 | Stabilization | Hoàn thiện, ổn định | Bản riêng trong lịch sử | Xác minh đúng nguồn và tiêu chí | Không dùng làm nền trong lần này; không khẳng định đã tích hợp |
| V1.6.0 | User & Permission Management | 25 nhóm quản trị người dùng/quyền/bảo mật | Security schema 16, API, UI, workflow | Complete Before Release; đủ AC, 12 điều kiện, xử lý tồn đọng | **Đang triển khai**; checkpoint `1.6.0-dev.1`; chưa phát hành |
| V1.7.0 | Automation & Notifications | Tự động hóa và thông báo | Chỉ thiết kế sau nghiệm thu | V1.6 hoàn tất | Chưa bắt đầu; không nhận tồn đọng V1.6 |
| V2.0.0 | Enterprise Inventory | Theo roadmap lịch sử | Chưa chốt lại | Phụ thuộc các bản trước | Dự kiến |

Không có tuyên bố V1.6 hoàn thành. Bước kế tiếp là đóng các mục trong RELEASE-GATE-V1.6.0.md, không tăng lên bản tính năng tiếp theo.
