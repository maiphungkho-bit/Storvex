# Storvex V0.1.0 — Application Foundation

Smart Inventory Management · Control stock. Simplify operations.

## 1. Phạm vi
- Dashboard, danh mục sản phẩm (thêm, tìm SKU/tên), nhập/xuất từng sản phẩm, tồn kho tính từ thẻ kho, cảnh báo tồn tối thiểu, lọc lịch sử, tải bản sao JSON và sao lưu Google Drive thủ công.
- Responsive, dark/light, PWA manifest và cache vỏ ứng dụng. Không hỗ trợ ghi giao dịch live khi offline.
- Một kho mặc định, một mật khẩu quản trị, số lượng nguyên. Phiếu là một dòng sản phẩm, không sửa/xóa phiếu. Chưa có đa kho, tài khoản riêng, phân quyền, chỉnh sửa sản phẩm, ảnh/chứng từ, đơn hàng, kiểm kê, Excel/PDF hoặc khôi phục tự động.

## 2. Chạy thử (không cần Google)
Yêu cầu Node.js 22. Không có npm dependencies. Từ thư mục gốc (có package.json):
```bash
npm run check
npm test
npm run dev
```
Mở http://localhost:3000. Demo tự khởi tạo 5 SKU; lưu riêng trong localStorage của từng trình duyệt. Không sử dụng cho dữ liệu thật; không tự chuyển demo sang live. Nếu bất kỳ biến live nào đã được đặt, app không tự rơi về demo. Để chạy demo rõ ràng, đặt `STORVEX_MODE=demo`.

## 3. Triển khai Google Sheets + Drive
1. Tạo **Google Sheets mới, trống** tại https://sheets.google.com. Đặt tên `Storvex Database`. Không chia sẻ công khai spreadsheet.
2. Tạo thư mục `Storvex Backups` trên Google Drive (tùy chọn). Lấy ID sau `/folders/` từ URL. Giữ thư mục riêng tư.
3. Trong Sheet, chọn Extensions → Apps Script. Thay nội dung `Code.gs` bằng file `google-apps-script/Code.gs` trong source. Lưu. Chạy `setupStorvex` một lần, cấp quyền Google. Script sẽ tạo hai tab `Products`, `Movements` và đặt `SPREADSHEET_ID`. Nếu dùng tài khoản Workspace, cần quản trị viên cho phép quyền và triển khai Web App.
4. Project Settings → Script Properties → thêm `GAS_SECRET` (chuỗi ngẫu nhiên 64 ký tự hex, xem lệnh bên dưới) và `DRIVE_FOLDER_ID` nếu dùng backup. Không đưa secret vào code, sheet hoặc git. Không thay đổi các cột/tab do script tạo. Cột JSON là nguồn dữ liệu chuẩn, các cột khác để xem. Không chỉnh thủ công sheet vì sẽ bỏ qua xác thực/lock và sai lệch dữ liệu.
5. Deploy → New deployment → Web app. Execute as: Me; Who has access: Anyone (không yêu cầu đăng nhập Google). API chỉ chấp nhận POST có chữ ký HMAC; quyền của Sheet/Drive vẫn giữ private. Copy URL `https://script.google.com/macros/s/.../exec` (không dùng `/dev`). Nếu tài khoản không cho chọn Anyone, kiến trúc proxy này không hoạt động cho tới khi chính sách được giải quyết. Mỗi lần cập nhật Code.gs, Deploy → Manage deployments → Edit → New version → Deploy.

Tạo hai secret khác nhau và mật khẩu ngẫu nhiên riêng (chạy 3 lần; không tái sử dụng):
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 4. Deploy Vercel
1. Giải nén ZIP. Đưa **nội dung** thư mục `storvex-v0.1.0` lên root của repository GitHub private (có `package.json`, `vercel.json`, `api/`, `public/`). Có thể dùng Zipverra full sync cho repository mới, không ghi đè repo khác.
2. Vào https://vercel.com/new → Import repository. Framework Preset: Other; Root Directory: thư mục chứa package.json; Node.js 22.x; Build Command `npm run build`; Output Directory `public`. Hai thiết lập sau đã có trong vercel.json. Không cần cài database Vercel. Vercel tạo Node function từ `api/index.js`.
3. **Nếu chỉ chạy demo**: không cần env, hoặc `STORVEX_MODE=demo`. Nếu chạy thực tế, cấu hình Settings → Environment Variables (Production; dùng sheet riêng nếu cấu hình Preview):

| Key | Value |
| --- | --- |
| STORVEX_MODE | live |
| GAS_URL | URL Web App `/exec` ở bước 3 |
| GAS_SECRET | đúng giá trị đã đặt ở Script Properties |
| SESSION_SECRET | secret ngẫu nhiên khác GAS_SECRET |
| ADMIN_PASSWORD | mật khẩu ngẫu nhiên mạnh tối thiểu 16 ký tự |

4. Deploy (hoặc Redeploy sau khi đổi env). Mở URL Vercel. Kiểm tra `/api/index?action=status` trả `mode: live`, `configured: true` (không chứa secret). Đăng nhập. Kho live ban đầu trống. Tạo SKU thử nghiệm, nhập 10, xuất 3, tồn phải là 7, thử xuất 8 phải bị từ chối. Đăng nhập trên thiết bị khác, refresh kiểm tra tồn đồng bộ. Cấu hình → Sao lưu lên Google Drive để kiểm tra file JSON nếu đã thêm folder ID.
5. Dùng domain HTTPS; không public mật khẩu. V0.1.0 chưa có rate limit đăng nhập phân tán, MFA hoặc thu hồi mọi phiên ngay lập tức; dùng mật khẩu entropy cao, cân nhắc Vercel Firewall/Deployment Protection phù hợp, không mở rộng cho người dùng bên ngoài trước khi nâng cấp bảo mật. Đổi SESSION_SECRET để vô hiệu hóa mọi phiên cũ, redeploy. Xóa cookie khi đăng xuất trên thiết bị hiện tại.

Tài liệu chính thức: https://vercel.com/docs/functions/runtimes/node-js ; https://vercel.com/docs/project-configuration/vercel-json ; https://developers.google.com/apps-script/guides/web .

## 5. Bảo toàn dữ liệu & giới hạn
- Vercel giữ secrets server-side, ký request HMAC SHA-256 có timestamp 5 phút. Cookie HttpOnly, SameSite=Strict, Secure khi deploy, 8 giờ. Không có secret trong bundle client.
- ScriptLock serialize cả list và ghi. SKU unique; số lượng phải nguyên dương; tồn được tính từ ledger; xuất vượt tồn bị chặn trong lock. Mã request đảm bảo retry cùng payload không tạo thêm dòng. Không được chỉnh Sheet trực tiếp hay dùng nhiều script project ghi cùng một Sheet. Không phải giao dịch ACID của database SQL.
- Nếu mạng lỗi, app giữ yêu cầu trong sessionStorage của tab hiện tại để thử lại. Không đóng tab khi giao dịch chưa được xác nhận. Nếu đã đóng, kiểm tra thẻ kho trước khi tạo giao dịch mới. Backup Drive có thể tạo nhiều bản nếu retry. Bản demo không bảo đảm đồng thời đa tab.
- Apps Script có quota và giới hạn thời gian. V0.1.0 tải toàn bộ ledger; chỉ phù hợp kho nhỏ/thử nghiệm. Không cam kết hiệu năng/uptime tuyệt đối, chưa load-test dữ liệu lớn. Google Sheets/Drive không dùng cơ chế pause vì một tuần không truy vấn như Supabase Free, nhưng vẫn có giới hạn dịch vụ. Phí Vercel/Google tùy gói, quota và mục đích sử dụng; kiểm tra điều khoản gói trước khi vận hành thương mại.
- Tải backup định kỳ và lưu ngoài tài khoản Google. JSON backup chưa có khôi phục tự động; không import bằng tay vào sheet đang chạy. Chưa đồng bộ file ảnh/chứng từ.

## 6. Kiểm thử & cấu trúc
`npm run check` kiểm tra cú pháp JS/GAS và file cấu hình. `npm test` có 11 test Node, gồm domain, API với upstream mock, GAS với Sheets/Drive/Lock mock. Không thay thế kiểm thử tích hợp trên tài khoản Google và Vercel thực tế.

```
public/               UI, domain demo, styles, PWA, icons
api/index.js          Vercel Node API/auth/proxy
 google-apps-script/  Code.gs (server nghiệp vụ live)
scripts/              dev server và check
 tests/               test tự động
vercel.json           cấu hình deploy
.env.example          tên biến môi trường (không có secret thật)
```

## 7. Roadmap
Xem ROADMAP.md. V0.1.0 hoàn thành source nền tảng; chờ Boss deploy/UAT. Phiên bản kế tiếp V1.0.0 — Core Inventory Management.
