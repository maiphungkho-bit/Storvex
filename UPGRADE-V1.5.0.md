# V1.5.0 Development Candidate — TEST ONLY
Baseline: V1.4.0 Completion Candidate R2. Do not deploy to production.
1. Duplicate test spreadsheet and Drive folder, configure test GAS/Vercel with existing variable names GAS_URL, GAS_SECRET, ADMIN_PASSWORD, SESSION_SECRET. Keep production untouched.
2. Back up the test data and verify V1.4 schema; finish pending operations.
3. Replace consolidated google-apps-script/Code.gs only; do not paste component .gs files separately. Run setupCommercialV14 if needed, then setupAnalyticsV15. It writes a checksummed pre-migration JSON and creates Exports/Analytics; repeat returns ALREADY_APPLIED. Existing 3m snapshot limit remains. No binary media backup.
4. Deploy test GAS new version. Run npm ci, npm run build, npm test in Node 22; stop on failure. Dependency installation and full build were blocked in this environment. Existing browser bundle is inherited with version string updated; new scripts load separately.
5. Verify status, login, counts, stock, debt, media, navigation, mobile and all workflows. Do not roll back code alone after new transactions; restore verified pre-migration test backup only if appropriate, accounting for later changes.
