# Chạy kiểm thử Chromium
npm ci && npm run build
Hai script scripts/browser-security-smoke.mjs và scripts/browser-advanced-smoke.mjs chạy Chromium thật, API Node ký HMAC, Apps Script VM fixture.
Cài Playwright core/Chromium ngoài repo hoặc trong thư mục công cụ riêng; không bắt buộc cài vào app production. Cấu hình đường dẫn:
```bash
export STORVEX_PLAYWRIGHT_MODULE=/absolute/path/playwright-core/index.mjs
export STORVEX_CHROMIUM=/absolute/path/chromium
node scripts/browser-security-smoke.mjs
node scripts/browser-advanced-smoke.mjs
```
Có thể set STORVEX_CHROMIUM_ARGS là mảng JSON flags phù hợp môi trường. Browser headless 1440×1000, 390×844, light/dark, CSP local. Verification JSON và ảnh tạo trong verification/. Ảnh không chứa dữ liệu thật; không đóng gói ảnh test trong ZIP. Camera thật và máy in không phải phần của script.
