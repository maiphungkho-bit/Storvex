# Changelog
## V1.2.0 — Barcode & QR Management (staging/UAT)
- New scanner center, native camera via ZXing browser, HID/manual, scan basket, local draft, batched history.
- Code128/EAN13/EAN8/UPC-A and QR generation/render via real standards libraries; sequence reservation; duplicate and checksum validation; multi-code/product-unit relation.
- Stocktake sessions, baseline snapshot, manual/scan counting, stale movement detection, adjustment commit under lock, duplicate completion guard.
- Label layouts, logo, image export, multi-label PDF, Drive storage and stocktake exports.
- Automatic backup-before-migration and idempotent 9 business + 1 migration tabs. Legacy snapshot format retained for small state; large state chunked within one commit row.
- V1.1 configuration/auth unchanged; backup includes extension metadata, restore guard prevents crossing stocktake completion.
- Actual build/test and limitations: TEST-REPORT.md, UPGRADE-V1.2.0.md.
