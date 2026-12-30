# Storvex V1.6.0-dev.1 — User & Permission Management

Ngày làm việc: 30/12/2026 (Việt Nam). **Development checkpoint, chưa phải bản phát hành V1.6.0. Không triển khai production.**

Đây là source đang phát triển từ đúng ZIP `Storvex-V1.5.0-Development-Candidate-Full-Source(1)(1).zip` Boss gửi. SHA-256 baseline: `71f44fbe840745809682b218ad73c889e0f4fa2d8628f846db002066c89efc5d`. Không thay bằng source V1.5.1 hoặc checkpoint cũ. Source gốc không bị sửa.

Yêu cầu Complete Before Release vẫn đang mở: chưa có nguyên văn toàn bộ 25 AC và 12 điều kiện nghiệm thu; các tồn đọng V1.4/V1.5 chưa được giải quyết hết; chưa có kiểm thử Google Sheets/Drive thật. Không dùng số lượng test PASS để suy ra hoàn thành phạm vi.

## Phần đã triển khai trong checkpoint này

- Tài khoản nhiều người dùng; tạo/sửa/khóa/mở khóa; nhiều vai trò, nhóm, phòng ban; bảo vệ vai trò hệ thống và quản trị tối cao cuối cùng.
- Ma trận quyền theo chức năng, hành động, kho và phạm vi cá nhân/được giao/phòng ban/nhóm. Phân công chứng từ bằng màn hình quản trị. Quyền được kiểm tra lại phía Apps Script trong cùng script lock với nghiệp vụ.
- Phản hồi danh sách và kết quả ghi được lọc trước khi gửi về trình duyệt. Lọc kho, phiếu, ledger, chuyển kho, thương mại, tệp; che giá vốn/giá bán/liên hệ theo quyền. Catalog dùng chung cần quyền toàn kho để sửa.
- Password hash scrypt có salt riêng; mật khẩu tạm buộc đổi; phiên ngẫu nhiên, cookie HttpOnly/SameSite=Strict, CSRF; thu hồi phiên khi đổi mật khẩu/khóa/sửa quyền tài khoản; giới hạn đăng nhập và xác thực lại lưu trong Sheets.
- TOTP, đăng ký bằng QR, mã khôi phục một lần; bí mật mã hóa AES-256-GCM tại Node, gắn với ID tài khoản. Không có tùy chọn bỏ qua MFA bằng thiết bị.
- Màn hình phiên, nhóm thiết bị/trình duyệt, lịch sử đăng nhập, activity, audit INTENT/APPLIED, hồ sơ và tùy chọn theo tài khoản. Nhóm thiết bị dựa trên user-agent và địa chỉ đã băm, không phải định danh phần cứng.
- Phê duyệt phiếu nhập/xuất nhiều cấp, tuần tự/song song; mỗi cấp một người hoặc tất cả người được chỉ định đồng ý; từ chối/trả lại/yêu cầu bổ sung/thu hồi. Quy tắc chọn theo kho và khoảng giá trị [min, max). Không tự duyệt yêu cầu của mình; sửa phiếu làm mất hiệu lực duyệt.
- Ủy quyền có thời hạn tối đa 31 ngày, giới hạn quyền/kho đang có; quyền có hiệu lực được tính lại từ tài khoản nguồn và thời hạn.
- Tùy chọn PC/mobile có version conflict; theme chung, pins riêng từng loại thiết bị; tải khi đăng nhập và kiểm tra đồng bộ mỗi 60 giây khi trang hiển thị, không có hộp thoại đang mở.
- Nhật ký đọc theo trang; request index dùng exact-cell TextFinder; phân đoạn JSON để không vượt giới hạn một ô; chỉ mục quyền được dùng lại trong cùng state/context.

Các chức năng trên đã có code và kiểm thử cục bộ, chưa được chứng nhận vận hành thật. Xem `TEST-REPORT-V1.6.0.md` và `RELEASE-GATE-V1.6.0.md`.

## Môi trường và chạy local

Stack giữ nguyên: frontend JavaScript/esbuild, Vercel Node Functions, Google Apps Script, Google Sheets và Drive. Không chuyển sang Supabase; không đổi spreadsheet/folder ID hay Vercel env.

`engines.node` giữ `22.x` theo baseline. Lần kiểm thử này chạy Node **v24.24.0**, npm **11.21.3**. Chưa xác minh lại Node 22/Vercel thật. Không nâng dependency; lockfile giữ các phiên bản baseline.

Mở terminal tại thư mục có `package.json`:

```bash
npm ci
npm run build
npm test
npm run dev
```

Mở http://localhost:3000. Không có cấu hình Live, app chạy demo; demo không có hệ thống tài khoản thật và không ghi Google Sheets. Không dùng dữ liệu demo để chứng nhận phân quyền Live.

`npm run build` tái tạo `google-apps-script/Code.gs` và `public/bundle.js`. Không sửa trực tiếp hai file sinh này. `npm test` chạy nghiệp vụ, auth API kết hợp Apps Script VM, chính sách quyền và bốn DOM smoke (bao gồm màn hình tài khoản). VM/JSDOM không thay Google/thiết bị thật.

## Biến môi trường

| Tên | Nơi cấu hình | Công dụng |
|---|---|---|
| STORVEX_MODE | Vercel/server | `live` hoặc `demo` |
| GAS_URL | Vercel/server | Web App `/exec` của Apps Script thử nghiệm |
| GAS_SECRET | Vercel và Script Properties | Khóa HMAC giống nhau, ít nhất 32 ký tự |
| SESSION_SECRET | Vercel/server | Khác GAS_SECRET, ít nhất 32 ký tự; ký cookie và bảo vệ MFA |
| ADMIN_PASSWORD | Vercel/server, chỉ bootstrap | Mật khẩu ban đầu, ít nhất 16 ký tự; chỉ tạo admin khi UsersV16 trống |
| SPREADSHEET_ID | Script Properties | ID spreadsheet đang thử nghiệm |
| DRIVE_FOLDER_ID | Script Properties | Thư mục Drive private dành cho thử nghiệm |

Không đặt secret vào frontend/Git/ZIP. `.env.example` chỉ chứa mẫu. Dev server không tự đọc `.env`; xuất biến vào tiến trình bằng công cụ quản lý môi trường phù hợp. Không đưa giá trị thật vào chat/log. Giữ SESSION_SECRET ổn định: thay khóa làm mất phiên và ảnh hưởng khả năng giải mã MFA đã đăng ký; phải có kế hoạch phục hồi trước khi đổi.

## Migration staging từ V1.5.0

**Chưa thực hiện trên tài khoản Google thật. Chỉ làm trên bản sao, không phải production.**

1. Xác minh phiên bản và schema baseline trên staging, sao lưu toàn bộ spreadsheet và dữ liệu Drive, xác minh khả năng phục hồi. Giữ deployment/source cũ. Không chạy setupStorvex để đặt lại cấu hình hệ thống đang hoạt động.
2. Dùng bản sao spreadsheet/thư mục Drive riêng cho staging. Giữ nguyên tên biến hiện có, chỉ dùng ID/URL staging trong môi trường staging. Không sửa biến production.
3. Build source. Mở Apps Script của staging, thay **toàn bộ Code.gs** bằng `google-apps-script/Code.gs` đã build. Không dán riêng Server.gs, Security.gs hoặc module khác bên cạnh vì Code.gs đã tổng hợp chúng.
4. Nếu schema cũ chưa đủ, đối chiếu các hướng dẫn UPGRADE-V1.1.0 đến V1.5.0; chỉ chạy những migration còn thiếu theo đúng thứ tự. Đóng đợt kiểm kê/chuyển kho cũ theo yêu cầu baseline; không reset dữ liệu.
5. Chạy `setupSecurityV16()` từ trình soạn thảo Apps Script bằng tài khoản chủ sở hữu. Hàm sao chép **toàn bộ spreadsheet trước khi tạo schema bảo mật**, lưu ID backup trong Script Properties và chuyển bản sao vào DRIVE_FOLDER_ID. Lỗi backup khiến migration dừng; chạy lại dùng ID đã lưu. Hàm không sửa snapshot nghiệp vụ, stock hoặc cấu hình ID. Chạy lại khi hoàn tất trả ALREADY_APPLIED.
6. Deploy Apps Script **New version**, giữ URL `/exec` staging nếu cập nhật deployment hiện có. Deploy frontend/API mới vào dự án Vercel staging.
7. Kiểm tra `/api/index?action=status`: version `1.6.0-dev.1`, mode live, configured true. Đăng nhập `admin` bằng ADMIN_PASSWORD staging lần đầu; bắt buộc đổi mật khẩu trước khi xem dữ liệu. Sau bootstrap, ADMIN_PASSWORD không ghi đè mật khẩu trong UsersV16 và không tạo đường vào dự phòng.
8. Tạo tài khoản test, chọn vai trò/kho, đổi mật khẩu tạm, thử các cặp được phép/bị từ chối trên UI và trực tiếp API; kiểm tra dữ liệu trả về và tệp. MFA được đăng ký từ Hồ sơ & bảo mật; lưu mã khôi phục khi được hiển thị.
9. Kiểm thử thật migration/rollback, đồng thời, audit, phân quyền và các tồn đọng trong release gate. Chưa nâng lên production khi chưa nghiệm thu.

Đây là migration Apps Script/Sheets, không phải SQL. Hàm migration đầy đủ nằm trong `google-apps-script/Security.gs`, bản tổng hợp thực thi nằm trong `Code.gs`. Chưa bàn giao TXT migration để triển khai vì checkpoint chưa đạt điều kiện phát hành.

## Sao lưu và rollback

Migration V1.6 tạo bản sao nguyên spreadsheet; các chức năng backup/restore cũ của app vẫn có giới hạn và **không phải backup/restore đầy đủ của toàn hệ thống tài khoản**. Audit, user, role, phiên và MFA ở các bảng V16, tách khỏi snapshot nghiệp vụ; restore inventory không tự phục hồi/ghi đè chúng.

Không rollback chỉ bằng source sau khi đã phát sinh giao dịch mới. Lưu bản sao hiện tại trước, đối chiếu giao dịch phát sinh, phục hồi bản sao spreadsheet/source/deployment tương ứng trên staging và xác minh tồn/công nợ. Giữ Script Properties và các khóa cần thiết. Không khẳng định rollback hoàn chỉnh khi chưa chạy trên Google thật.

## GitHub và Vercel

Chưa push, chưa deploy và chưa truy cập dữ liệu thật. Boss chưa giao đích repo/deploy ở lần này.

Repo mới (chỉ sau release gate):

```bash
git init
git add .
git commit -m "Storvex V1.6.0 User and Permission Management"
git branch -M main
git remote add origin <URL_REPOSITORY>
git push -u origin main
```

Repo đã có source: clone/fetch trước, so sánh và tích hợp thay đổi cần giữ; commit, pull --rebase nếu phù hợp rồi push. Không force push để ghi đè lịch sử. Vercel import đúng repo/branch/root chứa package.json; Build `npm run build`, Output `public`, giữ runtime/env theo cấu hình được xác minh. Push lên branch được kết nối sẽ tạo lần deploy tiếp theo; kiểm tra log và URL staging trước production.

## Lỗi thường gặp

- `Chạy setupSecurityV16`: Code.gs hoặc migration/deployment staging chưa đúng. Không reset database; kiểm tra file tổng hợp và schema marker.
- `CSRF`: phiên/giao diện cũ; tải lại để lấy CSRF token từ status. Không tắt kiểm tra CSRF.
- `AUTH` sau khóa/sửa tài khoản/đổi mật khẩu: phiên đã bị thu hồi theo thiết kế; đăng nhập lại bằng thông tin mới.
- `CONFLICT`: dữ liệu đã đổi ở thiết bị/phiên khác; tải lại, đối chiếu và lưu lại. Không ghi đè tự động.
- `APPROVAL_REQUIRED`: gửi duyệt lại nếu phiếu đổi; hoàn tất các cấp được cấu hình. Người gửi không tự duyệt.
- Snapshot 3 triệu ký tự: giới hạn baseline vẫn còn. Không xóa lịch sử để lách giới hạn; hạng mục phân vùng lưu trữ còn chặn phát hành.
- Kiểm thử browser tùy chọn: `scripts/browser-security-smoke.mjs` cần Playwright và Chromium thực sự được cài. Lần này không chạy được Chromium (launcher có nhưng binary thiếu), nên không có PASS browser/viewport.

## Tiếp tục

Đọc `RELEASE-GATE-V1.6.0.md`, giữ checkpoint này và baseline gốc. Phiên bản đang thực hiện vẫn là V1.6.0; không chuyển phần còn thiếu sang V1.7.0. V1.7.0 Automation & Notifications chỉ được xem xét sau khi hoàn thành và nghiệm thu V1.6.0.
