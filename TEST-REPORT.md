# Test Report — Storvex V1.0.0

- `npm run build`: PASS, tạo Code.gs và browser bundle.
- `npm test`: 9/9 PASS; migration bảo toàn tồn, snapshot commit, retry, giá bình quân, hủy phiếu, kiểm soát xuất, input validation, API authentication và chữ ký.
- XLSX smoke: tạo file .xlsx từ helper, Python openpyxl đọc được dữ liệu UTF-8, số nguyên; unit test XLSX roundtrip PASS.
- `scripts/ui-smoke.mjs` (jsdom): PASS, dashboard → tạo sản phẩm → nháp → xác nhận → tồn → dark mode. Chromium tại executor không có binary chạy được; chưa xác minh layout trên trình duyệt thật.
- Apps Script mock không thay thế live UAT. Chưa chạy trên tài khoản Google và chưa deploy Vercel; chưa test dữ liệu sát giới hạn 35k ký tự hay load đồng thời lớn.
- `npm audit --omit=dev`: 0 cảnh báo tại thời điểm build trong môi trường kiểm thử.
