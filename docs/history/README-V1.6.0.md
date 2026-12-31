# Storvex V1.6.0 — User & Permission Management

**Bàn giao source đầy đủ, ngày 30/12/2026.** Frontend, Node API, Apps Script tổng hợp, migration, automated tests, tài liệu và cấu hình build nằm trong cùng bộ source. Build/kiểm thử cục bộ được ghi riêng với kiểm thử Google Sheets/Drive thực tế. Chưa push GitHub hoặc deploy production ở lần bàn giao này.

Nền phát triển: đúng ZIP V1.5.0 Boss cung cấp (`71f44fbe840745809682b218ad73c889e0f4fa2d8628f846db002066c89efc5d`), tiếp tục từ checkpoint V1.6.0-dev.1. Giữ kiến trúc Google Sheets/Drive + Apps Script + Vercel và tên biến cấu hình hiện có; không đổi sang dịch vụ lưu trữ khác.

## Những chức năng có trong source

- Quản lý user, nhiều role, quyền theo cây/chức năng/hành động/kho, phạm vi cá nhân/được giao/phòng ban/nhóm; field rights; quản lý nhóm/phòng ban và phân công. Cho phép nhiều quy tắc của cùng chức năng cho các kho/phạm vi khác nhau. Bảo vệ role hệ thống và super admin cuối cùng.
- Đăng nhập, scrypt, mật khẩu tạm buộc đổi, session ngẫu nhiên/cookie HttpOnly, CSRF, thu hồi phiên; TOTP/QR, recovery code một lần; phiên/nhóm thiết bị, lịch sử đăng nhập, activity/audit có phân trang.
- Duyệt nhiều cấp tuần tự/song song, any/all, từ chối/trả lại/bổ sung/thu hồi; ngăn tự duyệt, kiểm tra lại quyền và dữ liệu trước khi thực hiện. Áp dụng cho phiếu thủ công và các thao tác tự ghi kho của POS, giao/nhận, trả hàng, chuyển kho, chốt kiểm kê. Kế hoạch dùng mã ghi nhận cố định để retry không ghi kho hai lần.
- Profile/preferences theo tài khoản, theme chung và ghim riêng PC/mobile; version conflict và đồng bộ khi đăng nhập/kiểm tra mỗi 60 giây khi không chỉnh form.
- Mua hàng, bán hàng, POS, thanh toán/công nợ, bảng giá/đối tác, báo cáo kinh doanh có màn hình riêng. POS hỗ trợ SKU/barcode, máy quét dạng bàn phím và camera; camera có nút dừng và fallback nhập mã.
- Phí vận chuyển phân bổ đúng VND kể cả số lượng không chia hết; phí đã trả ghi vào dòng tiền riêng, không nhập nhầm vào công nợ nhà cung cấp. Hạn mức giữ chỗ cho cả đơn bán chưa giao; hoàn tiền/trả hàng theo giá trị đã ghi nhận.
- Giá vốn/doanh thu từng lần giao được lưu bất biến; trả hàng phân bổ hết phần giá vốn gốc đến đồng cuối. Báo cáo theo ngày nghiệp vụ Việt Nam, có đầu kỳ và cuối kỳ công nợ; giao dịch sau ngày chốt không làm lệch số tại ngày chốt.
- 14 góc nhìn báo cáo: tồn, ABC/lợi nhuận sản phẩm, khách hàng, nhà cung cấp, kho, công nợ, xu hướng, chi tiết mua bán, dòng tiền, FIFO tuổi tồn theo lượng, vòng quay, lịch sử hết hàng, dự báo/XYZ, so sánh kỳ. Report builder chọn cột/lọc/sắp xếp, lưu preset và tùy chỉnh dashboard; biểu đồ cột/đường, Excel và PDF có font tiếng Việt.
- Navigation PC ba tầng, ghim màn hình mobile, chọn kho ngay trên mobile, bảng phân trang/card, ảnh sản phẩm tải khi cần, chọn nhiều để ẩn/hiện, chi tiết sản phẩm/chứng từ và thao tác vuốt mở chi tiết.
- Lưu snapshot theo partition/manifest có checksum, đọc được dữ liệu StateV1 cũ. Không còn chặn snapshot 3 triệu ký tự. API danh sách/báo cáo có phân trang và revision; state lớn được truyền từng phần, gắn session/quyền, kiểm tra checksum, tránh response nguyên khối lớn.
- Backup đầy đủ data/config/security và bản sao nhị phân của media/exports. Restore có preview, pre-backup, đối chiếu checksum, rollback khi lỗi, khóa khôi phục khi cần phục hồi thủ công; không hồi sinh phiên đăng nhập cũ. Dọn scan history cũ có preview, xác nhận và backup trước; giữ audit bảo mật.

Ma trận theo chức năng và các tồn đọng đã xử lý nằm trong `SCOPE-V1.6.0.md`. Kết quả test nằm trong `TEST-REPORT-V1.6.0.md`.

## Yêu cầu và chạy local

Giữ Node **22.x** theo cấu hình baseline; lần xác minh dùng Node **v22.24.0** và v24.24.0. Cần npm và quyền tải dependency theo lockfile. Thư viện quét được khóa ở @zxing/browser 0.1.5 / @zxing/library 0.21.3 để tương thích engine Node22, thay cho peer Node24 của checkpoint; API camera/HID được giữ và kiểm tra lại.

Giải nén ZIP, mở terminal tại thư mục có `package.json`:

```bash
npm ci
npm run build
npm test
npm run dev
```

Mở http://localhost:3000. Không cấu hình Live thì app chạy demo, dữ liệu chỉ lưu ở trình duyệt. Demo không thay Google Sheets hoặc hệ thống tài khoản Live.

`npm run build` tạo lại `public/bundle.js` và `google-apps-script/Code.gs`. File `Code.gs` đã gộp tất cả module; không sửa file sinh này rồi bỏ qua các file nguồn. `npm test` chạy Node tests và năm DOM smoke. Browser E2E là lệnh riêng theo phần kiểm thử dưới.

## Cấu hình môi trường

| Biến | Đặt tại | Nội dung |
|---|---|---|
| STORVEX_MODE | Node/Vercel | `live` hoặc `demo` |
| GAS_URL | Node/Vercel | Web App Apps Script `/exec` |
| GAS_SECRET | Node/Vercel và Script Properties | Khóa HMAC giống nhau, tối thiểu 32 ký tự |
| SESSION_SECRET | Node/Vercel | Khác GAS_SECRET, tối thiểu 32 ký tự; bảo vệ cookie/MFA |
| ADMIN_PASSWORD | Node/Vercel | Bootstrap admin ban đầu, tối thiểu 16 ký tự |
| SPREADSHEET_ID | Script Properties | ID spreadsheet hiện có |
| DRIVE_FOLDER_ID | Script Properties | ID thư mục Drive private hiện có |

`.env.example` chỉ chứa mẫu. Không đưa secret vào frontend, repo hoặc ZIP. Dev server không tự đọc `.env`; xuất biến vào môi trường terminal hoặc dùng chức năng nạp env của Node. Giữ SESSION_SECRET ổn định; đổi khóa cần kế hoạch khôi phục MFA. ADMIN_PASSWORD chỉ tạo admin khi UsersV16 trống, không ghi đè mật khẩu của tài khoản đã có.

## Nâng cấp từ V1.5.0 hoặc checkpoint V1.6.0-dev.1

1. Giữ ZIP/deployment cũ, sao lưu spreadsheet/Drive và đối chiếu tồn, công nợ. Khi nâng cấp dữ liệu thật, tạm ngừng thao tác ghi trong cửa sổ nâng cấp. Không reset Sheet, không xóa tab cũ, không đổi ID sản xuất.
2. Build source mới. Mở Apps Script gắn với đúng spreadsheet, thay **toàn bộ Code.gs** bằng `google-apps-script/Code.gs`. **Không dán thêm** các file `.gs` thành phần bên cạnh Code.gs vì sẽ trùng định nghĩa.
3. Giữ GAS_SECRET/SPREADSHEET_ID/DRIVE_FOLDER_ID đang dùng. Chạy `setupStorvexV160()` trong Apps Script bằng tài khoản chủ sở hữu. Hàm sao chép nguyên spreadsheet trước khi nâng, chạy các migration nền còn thiếu theo đúng thứ tự, tạo security/partition schema và kiểm tra lại. Chạy lại không nhập trùng hoặc đổi tồn.
4. File TXT migration gửi riêng chứa **nguyên Code.gs đã tổng hợp** và entry point migration. Chép toàn bộ TXT vào Code.gs cũng được; chọn chạy `runStorvexV160Migration`. Đây là Apps Script, không phải SQL. Chỉ chọn một cách chép, không dán hai bản cạnh nhau.
5. Apps Script → Deploy → Manage deployments → Edit → New version. Giữ URL `/exec` nếu cập nhật deployment đang dùng; nếu tạo deployment mới, cập nhật GAS_URL tương ứng. Giữ quyền file/folder private.
6. Deploy frontend/API mới qua repo Vercel hiện hành. Kiểm tra `/api/index?action=status`: version `1.6.0`, mode live, configured true.
7. Cookie phiên cũ không tiếp tục dùng. Đăng nhập admin lần đầu bằng ADMIN_PASSWORD bootstrap, đổi mật khẩu tạm, tạo tài khoản/role/kho rồi kiểm tra cho phép/từ chối. Nếu đã có user ở checkpoint, dùng mật khẩu hiện có; env không reset user.
8. Nếu bật yêu cầu MFA, đăng ký MFA cho tất cả tài khoản thường đang hoạt động trước; backend chặn bật chính sách khi còn tài khoản chưa đăng ký. Lưu các recovery code khi được hiển thị.

Trường hợp cài mới trên **spreadsheet trống**, cấu hình Script Properties rồi chạy `setupStorvex()` một lần để tạo baseline, sau đó `setupStorvexV160()`. Không chạy bước tạo baseline để đặt lại cấu hình một hệ thống đang vận hành.

## Sử dụng các phần mới

- **Tài khoản & quyền:** tạo/sửa/khóa user, cấp role/kho, cấu hình nhóm/phòng ban, phân công chứng từ, quản lý phiên/thiết bị, xem lịch sử/audit. Lưu/Xác nhận ở bên phải, Hủy ở bên trái.
- **Luồng duyệt:** chọn kho, ngưỡng tiền và cấp/người duyệt; mỗi cấp chọn một người hoặc tất cả. Với thao tác tự ghi kho, hệ thống tạo kế hoạch khi cần duyệt; người gửi thực hiện kế hoạch sau khi duyệt. Sửa nội dung, giá trị tính duyệt hoặc quy tắc làm yêu cầu cũ không còn hiệu lực.
- **Mua/Bán/POS:** tạo đối tác/sản phẩm trước; chọn đúng kho/vị trí, nhập dòng hàng, giao nhận một phần hoặc toàn bộ, thanh toán/trả/hoàn. Tiền nhập là VND nguyên không âm; đơn vị thương mại là đơn vị cơ sở.
- **Phân tích:** chọn loại báo cáo/ngày/kho, chọn cột/lọc/sort, lưu mẫu và dashboard. Excel/PDF xuất hết các trang cùng revision; nếu dữ liệu đổi giữa chừng, hệ thống yêu cầu chạy lại, không ghép các kỳ dữ liệu khác nhau.
- **Ảnh sản phẩm:** lấy tệp ảnh được phép từ MediaV11, ưu tiên ảnh chính. Thiếu ảnh dùng icon mặc định. Danh sách chỉ render trang hiện tại; ảnh tải khi cần.
- **Sao lưu:** vào Tài liệu & sao lưu → Sao lưu ngay. Bản V16 bao gồm các file thành phần và binary dưới thư mục private. Không tự đổi quyền chia sẻ các bản sao.
- **Khôi phục đầy đủ:** chỉ super admin; xem preview, xác nhận trên revision hiện tại. Hệ thống tạo pre-backup, sao chép lại file và thu hồi session. Đăng nhập lại bằng tài khoản/mật khẩu thuộc bản được khôi phục.

## Rollback và phục hồi

Không hạ source đơn lẻ sau khi đã ghi giao dịch. Lưu bản sao hiện tại, đối chiếu giao dịch phát sinh, khôi phục backup/source/deployment tương ứng trên môi trường kiểm thử trước. Giữ khóa và Script Properties đúng bộ dữ liệu.

Restore đầy đủ cố gắng rollback cả metadata/security/snapshot nếu một bước lỗi. Nếu rollback cũng lỗi do quyền/quota, hệ thống để marker `RESTORE_IN_PROGRESS_V16` và chặn nghiệp vụ mới. Chủ sở hữu sửa nguyên nhân, chạy `recoverFullRestoreV160()` từ Apps Script để dùng pre-backup phục hồi; không xóa marker để tiếp tục ghi khi dữ liệu chưa được đối chiếu. Audit bảo mật được giữ, không xóa lịch sử đã ghi; phiên cũ không được khôi phục.

## GitHub và Vercel

Repo mới:

```bash
git init
git add .
git commit -m "Storvex V1.6.0 User and Permission Management"
git branch -M main
git remote add origin <URL_REPOSITORY>
git push -u origin main
```

Repo có source: clone/fetch trước, so sánh và tích hợp công việc cần giữ, commit rồi push; nếu `fetch first`, pull/rebase phù hợp trước. Không force push ghi đè lịch sử.

Vercel: chọn đúng repo, branch và root có package.json; Build `npm run build`, Output `public`, Node22.x. Giữ các biến env hiện có, redeploy sau khi cập nhật Code.gs/env. Sau đó push lên branch đã kết nối để tự deploy. Lần bàn giao này **chưa push/deploy**, chưa thay đổi biến Vercel thật.

## Kiểm thử và giới hạn xác minh

- Kết quả cục bộ: xem TEST-REPORT-V1.6.0.md. Có test nghiệp vụ, auth API/GAS VM, snapshot >3M, tải state nhiều phần, rollback, 50 phiên giả lập, 100k audit và 1000 grant.
- Browser E2E: `scripts/browser-security-smoke.mjs` chạy Chromium, có thể đặt `STORVEX_PLAYWRIGHT_MODULE` và `STORVEX_CHROMIUM` để dùng Playwright/Chrome được cài ở máy kiểm thử. Ví dụ khi đã có Playwright và Chrome: `STORVEX_CHROMIUM=/path/to/chrome node scripts/browser-security-smoke.mjs` (PowerShell dùng `$env:STORVEX_CHROMIUM=...`). Browser fixtures dùng backend VM, không phải Google Live.
- **Google Sheets/Drive/Vercel thật chưa được thao tác hoặc UAT trong lần này.** Camera, máy quét phần cứng, flash và máy in cần kiểm tra trên thiết bị thật. Danh sách ở LIVE-UAT.md tách riêng, không ngăn bàn giao source.
- Dự báo là Holt tuyến tính và tồn an toàn thống kê từ các ngày quan sát, không phải cam kết nhu cầu. FIFO aging là tuổi tồn theo lượng; định giá kho tiếp tục bình quân theo ledger. Giá vốn legacy chưa có dữ liệu được giữ “chưa xác định”, không dựng lại số thiếu.
- Partition bỏ giới hạn 3M ở mã nguồn nhưng vẫn chịu quota/kích thước/lock/runtime của Google và hosting. Kiểm thử fixture không phải SLA 50 người dùng trên Google thật.

## Khắc phục lỗi

- AUTH/CSRF: đăng nhập lại/tải giao diện mới sau nâng cấp; không tắt kiểm tra phiên/CSRF.
- CONFLICT: tải lại và đối chiếu, không ép ghi đè dữ liệu thiết bị khác.
- APPROVAL_REQUIRED: theo dõi Phê duyệt, duyệt đủ cấp, gửi lại nếu dữ liệu/quy tắc đã đổi.
- Kết quả ghi chưa rõ/502: giữ mã yêu cầu và thử lại cùng mã, không tạo phiếu mới.
- Thiếu migration: kiểm tra Code.gs/deployment, chạy setupStorvexV160, không reset Sheet.
- Camera không mở: dùng HTTPS và cho phép camera; có thể dùng mã/SKU hoặc USB HID.

Phiên bản tiếp theo theo roadmap: **V1.7.0 — Automation & Notifications**. Chưa xây dựng bản đó. Khi nâng cấp tiếp, gửi ZIP V1.6.0 này để giữ đúng nền source.
