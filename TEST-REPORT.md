# Storvex V1.2.0 — Test report (28/12/2026)
## Executed
- npm ci (baseline) and npm install pinned dependencies: PASS. Node v24.24.0 local; target Node 22.x unchanged, npm emitted engine warning; Vercel runtime not tested.
- npm run build: PASS (esbuild regenerated browser bundle + combined Apps Script and source syntax checks).
- npm test: PASS, 14/14 Node tests + 2/2 DOM smoke scripts.
- Regressions: auth API/HMAC, migration old schema, draft/post/cancel, weighted average, negative stock, import validation, XLSX, storage metadata/checksum/settings.
- New: checksum and leading zero, UPC alias collision, lookup index 5,000 synthetic products + 100 accumulated scans, real QR matrix and Code128/EAN13/EAN8/UPC SVG generation.
- In-memory GAS mock: 5,000 product StateV1 chunked snapshot read/write, pre-migration backup once, idempotent marker, sequence retry, duplicate code, stocktake 0 and missing count, single atomic inventory commit, duplicate completion guard.
- PDF: actual jsPDF 500 repeated image labels on 14 A4 pages at 50x30mm. Fixture PNG rather than actual label raster; QR and barcode encoders tested separately. Printed readability not verified.
- jsdom: dashboard/product/draft/post/stock/theme; barcode 100 HID-like Enter events transfer correct quantity to draft, ledger unchanged.
- Attempted browser test: blocked because the Chromium executable is not installed in this execution environment. scripts/browser-smoke.py can be run locally where Python Playwright/Chromium is installed. Responsive CSS and camera not validated on physical devices.

## AC matrix
| AC | Implemented | Verification |
|---|---|---|
| 01 barcode management | Create/edit/disable, Excel import, multiple codes | Duplicate mock PASS; UI import live pending |
| 02 QR | Real QR encoder, download/label | QR matrix PASS; physical roundtrip pending |
| 03 generator | Code128 sequence / QR, multiple selected sequentially | Sequence retry PASS; batch live pending |
| 04 camera | ZXing, facing mode, flash supported hardware | Pending camera/permission UAT |
| 05 HID | Enter/Tab in dedicated focus input | DOM Enter PASS; hardware/Tab physical pending |
| 06 lookup | Cache, stock SKU/price/units | Index PASS; embedded media/history not implemented |
| 07 receipt | Draft basket, base conversion | DOM PASS; live receipt pending |
| 08 issue | Basket warning plus existing post validation | Core negative PASS; live pending |
| 09 batch | Local basket and event queue | 100 DOM events PASS; real scanner pending |
| 10 stocktake | Create/open/count/cancel | GAS mock PASS; live pending |
| 11 reconcile | Compare current, stale marker, atomic adjustment | GAS mock PASS for single adjustment/retry; broader mixed movement UAT pending |
| 12 designer | Configurable template/font/logo | Source built; live UI pending |
| 13 print | True PDF and image encoder | Encoder + PDF fixture PASS; printed QR/barcode pending |
| 14 batch print | Manual/receipt batch <=500 | 500 PDF fixture PASS |
| 15 validation | format/checksum/duplicate | Node PASS |
| 16 history | queue + server batch + 90-day visible window | Source built; retention physical cleanup not implemented |
| 17 quick action | Dashboard/menu/doc form | Dashboard DOM PASS; live pending |
| 18 settings | sound/vibrate/continuous/debounce | UI source; live pending; per-format selection not implemented |
| 19 migration | idempotent backup-first/10 tab | mock PASS |
| 20 UI/performance | responsive styles, index, build | Build and mock 5000 PASS; real PC/Mobile and camera latency pending |

## Release gate
Staging/UAT only. Not all 20 AC fully accepted. Do not claim production readiness or live data preservation until end-to-end UAT. Baseline V1.1 incomplete functions are not declared complete. See UPGRADE-V1.2.0.md for all restrictions and rollback caveats.
