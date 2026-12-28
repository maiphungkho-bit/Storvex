# V0.1.0 — Verification

- Node.js 22: `npm run check` PASS (JavaScript, Apps Script syntax and configuration).
- `npm test`: 11/11 PASS, 0 failed. Covers domain rules, idempotency, API auth, HMAC, mocked Apps Script storage/locking/backup.
- Local HTTP smoke: `/api/index?action=status` returned demo configuration; static files checked via curl.
- Browser desktop/mobile automation: BLOCKED by environment browser administrator policy (ERR_BLOCKED_BY_ADMINISTRATOR). UI responsive styles are implemented, but rendered layout and browser flows require UAT.
- Live Google Apps Script, Sheets/Drive and Vercel deployment: NOT RUN; require owner configuration and authorization.
- Load testing, PWA install/offline behavior and security penetration testing: NOT RUN.
