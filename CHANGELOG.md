# Changelog
## V1.3.0 — Multi-Warehouse Management
- Added unified warehouse schema and location hierarchy in StateV1; automatic backup-first migration of old data.
- Added warehouse scoped receipts, issues, ledger, stocktake, barcode draft scope, limits, reports and attachments.
- Added transfer lifecycle, partial receive, return and loss, cost conservation, state guards.
- Kept V1.2 authentication, existing Sheets/Drive IDs and barcode/media metadata. Guarded older snapshot restore.
- Added 5 new automated tests and warehouse DOM smoke. See TEST-REPORT.md and UPGRADE-V1.3.0.md. Not yet live accepted.
