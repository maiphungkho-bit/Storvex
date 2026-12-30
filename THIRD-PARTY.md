# Thành phần bên thứ ba

Dependency được quản lý bằng package-lock.json: esbuild, jsdom, @zxing/browser và peer @zxing/library, fflate, jsbarcode, jspdf, qrcode cùng dependency bắc cầu. Không có secret hoặc node_modules trong ZIP; npm ci tái lập các phiên bản đã khóa.

PDF tiếng Việt dùng DejaVu Sans, kèm `public/fonts/DejaVuSans.ttf` và giấy phép gốc `public/fonts/LICENSE-DejaVu.txt`. Các copyright/license comment của thư viện trong bundle được esbuild giữ theo chế độ mặc định.

Chromium/Playwright dùng cho kiểm thử trong môi trường xây dựng là công cụ kiểm thử riêng, không được đóng gói thành dependency runtime hoặc binary trong ZIP ứng dụng.
