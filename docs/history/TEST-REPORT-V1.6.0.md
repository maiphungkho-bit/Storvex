# Storvex V1.6.0 — Kết quả xác minh source

Ngày bàn giao: 30/12/2026. Nền: ZIP V1.5.0 do Boss cung cấp, tiếp tục checkpoint dev.1. Báo cáo này thay báo cáo checkpoint; tài liệu trong docs/history là lịch sử.

## Kết quả đã chạy

| Hạng mục | Kết quả | Phạm vi |
|---|---|---|
| Node | v22.24.0 | Engine 22.x của dự án |
| Build và static/syntax checks | PASS | esbuild, browser bundle và Code.gs tổng hợp |
| Node test runner | 60 PASS, 0 FAIL | node --test tests-v1/*.test.mjs |
| DOM tích hợp | 5 PASS | Nghiệp vụ chung; barcode; kho; tài khoản/quyền; mua hàng/POS/báo cáo |
| Chromium thật | PASS | 158.0.8127.0; PC 1440×1000, mobile 390×844; sáng/tối |
| Lỗi JavaScript trang trong browser smoke | 0 | Trong các luồng đã chạy |
| Google Sheets/Drive thật | CHƯA CHẠY | LIVE-UAT.md |
| Vercel production, camera/máy quét/máy in thật | CHƯA CHẠY | Không suy diễn từ fixture |

Lệnh xác minh: `npm ci`, `npm test`. npm test bao gồm build, Node tests và năm DOM smoke. Browser chạy riêng qua scripts/browser-security-smoke.mjs với Playwright/Chromium được máy kiểm thử cung cấp; runtime browser không nằm trong dependency sản phẩm.

## Các nhóm đã kiểm tra

- Phân bổ phí vận chuyển VND, giao nhận từng phần, giá vốn đóng băng, trả hàng không chia hết, giữ chỗ hạn mức, cutoff ngày Việt Nam, công nợ đầu/cuối kỳ.
- FIFO tuổi tồn theo lượng, ABC/XYZ, vòng quay, lịch sử hết hàng, dự báo, report builder; PDF Unicode và XLSX. Giá vốn legacy thiếu không tự biến thành 0.
- User/role/quyền/phạm vi kho, ẩn trường tiền, session, CSRF, scrypt, TOTP/recovery, epoch, MFA policy, phiên đồng thời giả lập và index audit/quyền lớn. Fixture không chứng minh SLA trên Google thật.
- Duyệt nhiều cấp; quyền/dữ liệu được kiểm tra lại; stocktake và fulfill retry không ghi kho hai lần. Kế hoạch không lộ hash hoặc tiền bị hạn chế.
- Snapshot hơn 3 triệu ký tự, manifest/checksum, part hỏng/orphan, đọc dữ liệu cũ; state nhiều phần/cache eviction/ràng buộc session và quyền; API paging theo revision.
- Migration backup trước/idempotent/giữ ID và dữ liệu; backup binary và security; restore checksum/rollback/thu hồi phiên; dọn scan history có pre-backup và xác nhận.
- Preset báo cáo riêng từng user, version conflict, retry-safe, sửa/xóa; dashboard tùy chỉnh.

## Browser thật đã thao tác

Đăng nhập → tạo user → sửa cấp duyệt → cây quyền; Hủy bên trái/Lưu bên phải. Tạo đơn mua và nhận hàng → POS bán → đối chiếu tồn → báo cáo → tải PDF/XLSX và kiểm tra chữ ký file. Với 1.200 sản phẩm có mô tả Unicode/emoji dài, tải state nhiều phần và chuyển từ trang 100 dòng đầu sang dòng 101. Không tràn ngang ở hai viewport đã đo. Backend Apps Script chạy trong VM fixture; browser là Chromium thật.

verification/browser-security-result.json lưu thông số. scripts và tests-v1 chứa mã tái hiện. Ảnh kiểm thử nội bộ không nằm trong ZIP.

## Giới hạn kết luận

PASS là kết quả source/build và các ca đã chạy, không phải chứng nhận mọi tình huống vận hành. Chưa ghi vào Google Sheets/Drive hoặc thay deployment/secret thật. Quota, quyền chia sẻ, latency, đồng thời thực tế, camera và in tem kiểm tra riêng theo LIVE-UAT.md; các mục đó không chặn bàn giao source.
