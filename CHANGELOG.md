# Changelog

## V1.0.0 — Core Inventory Management
- Chuyển dữ liệu V0 Products/Movements theo ID cũ; bảo toàn tồn kho; thêm preview/backup/migration idempotent.
- Thêm danh mục, đơn vị, đối tác, thuộc tính sản phẩm và ẩn bản ghi.
- Thêm chứng từ nháp nhiều dòng, xác nhận, hủy qua phiếu đảo; khóa và kiểm tra tồn, tính giá vốn bình quân.
- Dashboard, tồn, thẻ kho, báo cáo, Excel XLSX, tìm kiếm, cảnh báo, audit, dark/light UI.
- Vercel API HMAC + cookie, giới hạn đăng nhập theo instance, snapshot COMMITTED và request ID chống ghi lặp.
- Giới hạn snapshot 35k ký tự và lịch sử V0 thiếu giá vốn; chi tiết README.

## V0.1.0 — Application Foundation
- Source baseline: demo, một SKU mỗi phiếu, Google Sheets/Drive, Dashboard và PWA.
