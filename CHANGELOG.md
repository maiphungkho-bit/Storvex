# Changelog

## V1.8.0 — Advanced Inventory Management (31/12/2026)
- Tích hợp 25 hạng mục và ba chế độ theo từng kho; default Standard.
- Khởi tạo mô hình physical allocation cùng snapshot ledger, lưu origin/lot/serial/status/transfer/reservation/task/event; không đổi ledger đã ghi và giá vốn bình quân.
- Thêm workspace Kho nâng cao: ATP, map/QR, capacity/putaway, quy cách, lot/serial, trace, reservation, Professional PO/QC/putaway/pick/pack/count, trả hàng cụ thể, analytics & đối soát.
- Command mới qua allowlist, quyền theo kho, kế hoạch duyệt và request fingerprint. Các command ghi sổ tái sử dụng phiếu/chuyển kho/đơn hàng cũ; không bỏ qua validation.
- Fix thiết yếu V1.7.1: diagnostics, bảo vệ dispatch lease/DONE, hoãn quota/quiet không hao retry, report stale requeue, loại bớt tính lại đề xuất, bảo vệ totalCost/unitCost và binding lô; idempotency trước operation gate.
- Migration backup-first, idempotent; không đổi env, không reset. ZIP và TXT có Code.gs build từ cùng source. Google UAT/thiết bị thật và deployment ghi riêng.
- Bổ sung test core/GAS/permissions/approval/backup/performance và Chromium PC/mobile sáng tối.

# Storvex V1.7.0 — Automation & Notifications

- Thêm module Automation Core/GAS/UI và Node dispatcher, notification center, rules/schedules, cảnh báo tồn/lô/chậm luân chuyển/công nợ/phê duyệt, đề xuất nhập, kênh Email/Push, báo cáo tự động và job history.
- Thêm migration backup-first V17 và các bảng rule/template/prefs/job/notification/subscription/signal/proposal/state/report; giữ schema/ledger nền.
- Thêm policy/revision guard cho báo cáo, FEFO cảnh báo/chặn, quyền recipient hiện tại và safety UNKNOWN khi mất xác nhận gửi.
- Backup config V17, không restore queue/session/subscription để phát lại; pause trước restore và tắt rule khôi phục.
- Thêm dependency web-push 3.6.7 khóa lockfile; giữ Node22, thêm font vào Vercel function. Không đổi thư viện cũ ngoài lockfile resolve tương thích.
- UI PC/mobile sáng/tối, Lưu phải/Hủy trái, loading/error/empty, polling không đóng form.
- Chưa push/deploy/cài trigger hoặc UAT Google/thiết bị thật. Xem TEST-REPORT-V1.7.0.md và LIVE-UAT.md.

---


## V1.6.0 — User & Permission Management
- Hoàn thiện 25 nhóm quản lý tài khoản/quyền/bảo mật, approval/delegation/profile/preferences và UI PC/mobile.
- Nối approval vào POS, fulfillment/return, transfer và stocktake; idempotent execution theo kế hoạch.
- Hoàn thiện frozen COGS, công nợ theo ngày, exact freight, returns phần dư, credit reservation.
- Thêm analytics/report builder/dashboard/14 báo cáo, XLSX và Unicode PDF, commercial screens/POS camera.
- Thêm immutable partitions, legacy reader, multipart state, server paging/revision và backup/restore full binary/security.
- Bổ sung full migration idempotent, pre-backup/rollback/recovery, scan-history maintenance có xác nhận.
- Khóa lại ZXing 0.1.5/0.21.3 tương thích Node22, giữ API scanner và chạy regression.
- Giữ cấu hình ID/secret/hosting của baseline; chưa push/deploy hoặc thao tác Google thật.
- Kết quả kiểm thử và UAT ngoài hệ thống được ghi riêng, xem TEST-REPORT-V1.6.0.md và LIVE-UAT.md.

## Lịch sử trước V1.6.0

## V1.6.0-dev.1 — User & Permission Management (development checkpoint)
- Xây mới từ đúng baseline V1.5.0 được gửi ngày 30/12/2026.
- Thêm policy/projection, security schema, tài khoản/role/group/department, scrypt/session/CSRF/MFA, UI quản trị, thiết bị/lịch sử/activity/audit, workflow phiếu nhiều cấp, ủy quyền và preferences theo tài khoản.
- Thêm request index, audit pagination và policy index; giữ dữ liệu/cấu hình gốc, không thao tác production.
- Build + 42 tests + 4 DOM smoke đạt. VM không thay Live UAT. Browser thực không chạy được vì thiếu binary Chromium.
- Chưa đóng release gate hoặc tồn đọng cũ; không phát hành như V1.6.0 hoàn chỉnh.

## V1.3.0 — Multi-Warehouse Management
- Added unified warehouse schema and location hierarchy in StateV1; automatic backup-first migration of old data.
- Added warehouse scoped receipts, issues, ledger, stocktake, barcode draft scope, limits, reports and attachments.
- Added transfer lifecycle, partial receive, return and loss, cost conservation, state guards.
- Kept V1.2 authentication, existing Sheets/Drive IDs and barcode/media metadata. Guarded older snapshot restore.
- Added 5 new automated tests and warehouse DOM smoke. See TEST-REPORT.md and UPGRADE-V1.3.0.md. Not yet live accepted.

## V1.4.0 — development preview
Partial commercial workflow; see TEST-REPORT-V1.4.0.md.

## V1.4.0 R2 candidate
Partner metadata, credit checks, effective price lists, divisible freight allocation, multi-order payment, cash/debt reports, CSV/print, SKU input, payment method. Not a completed release; see test report.

## V1.5.0 Development Candidate
Partial analytics and adaptive navigation/card foundation; full build and UAT blocked.
