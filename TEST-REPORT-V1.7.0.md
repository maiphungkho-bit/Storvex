# Storvex V1.7.0 — Test Report

Ngày bàn giao 30/12/2026. Source baseline là ZIP V1.6.0 đã xác minh checksum. Kiểm thử Google thật ở LIVE-UAT.md, không dùng làm điều kiện dừng bàn giao source.

| Hạng mục | Kết quả | Ghi chú |
|---|---|---|
| Node runtime | 22.24.0 | Đúng engine 22.x |
| Build/check | PASS | Browser esbuild, Apps Script tổng hợp, syntax/JSON/asset checks |
| Node test runner | **84 PASS, 0 FAIL** | 60 regression nền + 24 tests mới |
| DOM smoke | **5 PASS** | Kho cơ bản, barcode, đa kho, security UI, business/report workspace |
| Chromium thật | **PASS** | 158.0.8127.0; PC 1440×1000, mobile 390×844; Light/Dark |
| Google Sheets/Drive/MailApp/trigger thật | **CHƯA CHẠY** | GAS VM fixture không phải Google Live |
| Vercel/Push provider/thiết bị thật | **CHƯA CHẠY** | Chưa deploy/cài trigger/gửi mail thật |

## Tự động hóa đã kiểm tra

1. Lịch Việt Nam, ngày cuối tháng, weekly slots, quiet hours qua đêm; lịch không hợp lệ bị từ chối.
2. Rule schema và condition whitelist không eval; giữ hàng đang về/cam kết khi tính reorder.
3. Migration backup-first/idempotent, giữ ID/user/tồn; lỗi copy không bật schema V17.
4. Quyền tạo rule, replay ID/version conflict; preview không tạo job.
5. Cooldown, episode, manual request ID và chống trùng notice/đề xuất.
6. Notification/preferences/subscriptions theo từng user; chặn endpoint private/unapproved, thu hồi đúng owner.
7. Quyền bị thu hồi và điều kiện đã giải quyết trước worker không gửi.
8. MailApp fixture gửi một lần; quota chờ lại; timeout sau gửi UNKNOWN không auto resend; escape HTML.
9. Đề xuất OPEN không tạo trùng/không ghi tồn; conflict khi đóng sai version.
10. FIFO tuổi tồn/hạn và không nhắc khoản không còn nợ.
11. FEFO chọn hạn gần nhất, block/warn POS, không sửa source khi bị chặn.
12. Tag lô cần quản trị/revision; không sửa hồi tố sau xuất; retry metadata không tạo revision mới.
13. Lease recovery, UNKNOWN yêu cầu RESEND.
14. Dispatcher bearer độc lập, dựng XLSX thật, subscription 410, partial sends uncertain.
15. Full backup rule/prefs/config nhưng không queue/subscription; restore pause/cancel.
16. Report claim/complete lease và race quyền đổi trước lưu file.
17. Warehouse ceilings, 250 candidate tiếp tục qua nhiều tick không bỏ sót/trùng.
18. Trigger install/remove idempotent, giữ trigger ngoài phạm vi.
19. Approval outcome cho người yêu cầu, không chứa amount và đọc theo quyền hiện tại.
20. Kỳ tháng trước, email tài khoản, test-only rule không tự chạy lịch.

Các test fixture mô phỏng MailApp/ScriptApp/Drive/Sheets; không chứng minh provider giao email/Push hoặc SLA Google thật. Báo cáo XLSX/PDF được kiểm tra riêng bằng thư viện thật và browser download; kênh lưu/gửi thật vẫn UAT riêng.

## Browser E2E

Đã chạy đăng nhập, tạo user, bước workflow, cây quyền, Hủy trái/Lưu phải; mua/nhận/POS/tồn; download PDF/XLSX; state nhiều phần với 1.200 sản phẩm Unicode; phân trang 100 dòng. Thêm rule trên PC/mobile, điều kiện visual, dry-run, save/run/tick, inbox/read-all, preferences/quiet hours. Không lỗi page JavaScript hoặc tràn ngang trong viewport đo. Backend dùng GAS VM, frontend/browser Chromium thật.

Mã tái hiện: scripts/browser-security-smoke.mjs. Cần Playwright và Chromium riêng trên máy test; đặt STORVEX_PLAYWRIGHT_MODULE, STORVEX_CHROMIUM khi cần. Không cài browser runtime vào production dependency. JSON evidence ở verification; ảnh nội bộ không đóng gói.

## Xác minh ZIP

ZIP được kiểm tra CRC/tên file, loại dependency/cache/secret và giải nén mới. Chạy npm ci theo lockfile + npm test bằng Node22 trên bản giải nén; đối chiếu bundle.js/Code.gs build lại với file bàn giao. Kết quả cụ thể trong verification/source-validation.json.

Không tuyên bố mọi tình huống vận hành đều được kiểm thử. Thực hiện checklist LIVE-UAT.md sau cấu hình thật; retry không được hiểu là bảo đảm exactly-once cho hệ thống gửi ngoài.
