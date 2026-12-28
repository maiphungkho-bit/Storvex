# Storvex V1.3.0 — Test report
## Kiểm thử đã thực hiện
- Local Node 24.24.0, build esbuild + syntax GAS/JS PASS; target Node 22 Vercel giữ nguyên, chưa xác minh live.
- npm test: 19/19 automated tests + 3/3 DOM smoke. Hồi quy API auth, core V1.0, storage V1.1 và barcode V1.2.
- Mock GAS: migration backup-first, idempotent marker, scoped stocktake (kho B 7, kho mặc định 0), giữ snapshot.
- Core: kho nguồn 120, chuyển 40, nhận 25 rồi 15; tổng số lượng 120, giá trị 12.000; chặn xuất/reception trùng trạng thái và vượt tồn. Hoàn phần còn lại; thất thoát explicit. Kho/vị trí độc lập, chặn xuất âm, hủy phiếu thường.
- Logical index: 20 kho, 5.000 sản phẩm, 1.000 vị trí, 20.000 unique location/product balances in memory. Không phải test lưu 20k record Sheets.
- DOM: 100 lượt HID mô phỏng, chuyển vào phiếu nháp; tạo kho, chuyển context, form nhập đặt kho đúng. Không kiểm thử trình duyệt thật.
- V1.2 PDF 500 tem fixture và QR/Barcode encoders regression PASS.
## AC
| AC | Source / verification |
|---|---|
|01 kho|Core + DOM tạo/chuyển ngữ cảnh PASS; Live pending|
|02 vị trí|Core cross-warehouse parent guard PASS; QR thực tế pending|
|03 dashboard|Source totals; visual UAT pending|
|04 inventory|Core isolated stock PASS|
|05 switching|DOM PASS|
|06 receipt|DOM + core PASS; Live pending|
|07 issue|Overdraw by warehouse/location PASS|
|08 transfer|Core create/confirm/dispatch PASS|
|09 approval|State guard PASS; signed API upstream live pending|
|10 in-transit|Partial/complete/return/loss PASS|
|11 stocktake|Mock scoped adjustment PASS|
|12 limits|Source; live UI pending|
|13 alerts|Min/max list + transfer status; scheduled overdue not implemented|
|14 ledger|Scoped immutable events; UI/export pending|
|15 barcode QR|Code generation and lookup source; physical scan pending|
|16 global|Quantity/value conservation PASS|
|17 comparison|Warehouse overview; advanced chart/aging pending|
|18 reports|Excel/PDF source; warehouse PDF/Drive UAT pending|
|19 migration|Mock backup first/idempotent PASS|
|20 UX/perf|Build + DOM + in-memory index PASS; live scale pending|
## Release gate
Staging/UAT only; no production migration/deploy performed. 20 AC not fully accepted. See guide for known gaps.
