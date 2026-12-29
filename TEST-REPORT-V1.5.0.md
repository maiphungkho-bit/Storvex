# V1.5.0 Development Candidate — actual results
- Source syntax including consolidated GAS: PASS.
- Analytics migration pure function and empty report + commercial tests: 7/7 PASS.
- Full node test attempt: 20 PASS, 2 failed to load (qrcode, jsdom).
- npm ci: failed (npm exit handler; ZXing engine warning Node >=24). npm run build: failed, esbuild missing.
- No live Sheets/Drive, browser/mobile UAT, performance benchmark or end-to-end migration/rollback tests.
## Implemented in this candidate
Basic analytics calculation and report dialog: revenue, gross profit, margin, inventory value, current debt, cash movement, grouping by product/customer/supplier/warehouse/month, ABC by net revenue, last movement, current stockout, simple demand and reorder estimate, CSV. Basic PC tree (2 levels), mobile quick access bar and grouped function dialog, local preference persistence, CSS table-to-card with labels. Migration helper and pre-migration metadata backup.
## Not completed / not verified
Custom dashboard, true FIFO inventory aging, turnover, XYZ, historical stockout, robust forecasting, historical debt aging, period comparison, report builder, advanced charts, native Excel/PDF, partitioned storage and 3m limit, server pagination, full commercial fixes, frozen historical COGS, all 13 reports, camera POS, complete 3-level tree, direct separate commercial screens, icons and full card templates, thumbnails, swipe, bulk selection, detail views, lazy loading, full regression. Existing commercial dialog remains aggregated; excluded from configurable shortcuts. Mobile warehouse selection needs verification (sidebar hidden). Reports use existing ledger and current balances, not historical balance as of date. No claim of all 27 items or 13 fixes complete. Not production ready.
