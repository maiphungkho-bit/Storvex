# Storvex Roadmap

| Version | Mục tiêu | Chức năng chính | Kỹ thuật & dữ liệu | Điều kiện hoàn thành | Phụ thuộc & trạng thái |
| --- | --- | --- | --- | --- | --- |
| V0.1.0 | Nền tảng | Demo, sản phẩm, nhập xuất một dòng | Products, Movements, GAS | Build V0 | Source baseline; live UAT chưa xác minh |
| V1.0.0 | Quản lý kho cốt lõi | 20 hạng mục theo README, có giới hạn nêu rõ | StateV1, journal, migration | 9 test tự động + Excel smoke + live UAT | Source xây dựng; chờ deploy/migration và UAT |
| V1.1.0 | Chứng từ & sao lưu | Ảnh/tệp Drive, backup định kỳ, restore có kiểm soát | Phân quyền file, backup/restore có xác nhận | Khôi phục và đối chiếu dữ liệu | Đề xuất tiếp theo |
| V1.2.0 | Kiểm kê | Kiểm kê thực tế, đối chiếu & điều chỉnh | Bảng kiểm kê, audit | Đối chiếu sai lệch | Dự kiến |
| V1.3.0 | Barcode & nhiều kho | Quét mã, chuyển kho | Kho, phiếu chuyển | Tồn theo từng kho | Dự kiến |
| V1.4.0 | Lô & đơn | Lô hạn, đơn hàng, giữ hàng | Giao dịch theo lô | FEFO, số lượng giữ | Dự kiến |
| V1.5.0 | Phân tích | Báo cáo nâng cao, phân tích kỳ nâng cao, phân trang | Cân nhắc chuyển PostgreSQL | Số liệu khớp ledger | Dự kiến |
| V1.6.0 | Cảnh báo tự động | Reorder, email/push | Scheduler | Không gửi trùng | Dự kiến |
| V1.7.0 | Phân quyền | Tài khoản nhiều người, RBAC | Auth & audit phân tán | Phân quyền đúng | Dự kiến |
| V1.8.0 | Trợ lý kho | Phân tích xu hướng | Dữ liệu lịch sử | Gợi ý có nguồn | Dự kiến |
| V2.0.0 | WMS chuyên nghiệp | Tối ưu hiệu năng & ổn định | Database giao dịch, phân trang | Load/UAT đầy đủ | Dự kiến |
