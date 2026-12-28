# Storvex V1.0.0 — Core Inventory Management

Source nâng cấp từ chính ZIP V0.1.0. Web app một kho / một quản trị, Vercel Node.js Functions + Google Apps Script + Sheets + Drive; demo localStorage không thay thế live. Giao diện PC/mobile, dark/light, danh mục, phiếu nhiều dòng, nháp/xác nhận/hủy có phiếu đảo, tồn và giá trị bình quân, thẻ kho, báo cáo XLSX, import danh mục XLSX, cảnh báo, audit, PWA.

## Phạm vi 20 hạng mục và ranh giới

| Hạng mục | Cung cấp trong bản này |
| --- | --- |
| Dashboard | KPI kho, cảnh báo, hoạt động gần đây; giá trị kho báo chưa rõ với legacy |
| Sản phẩm | Thêm/sửa/ẩn, SKU, giá tham khảo, barcode dạng text, ngưỡng tồn |
| Danh mục | Thêm/sửa/ẩn, cha con không tạo vòng |
| Đơn vị | Tỷ lệ quy đổi cố định, lưu tỷ lệ từng dòng phiếu; đơn vị cơ sở là `Cái` với demo, không hỗ trợ đơn vị cơ sở riêng từng SKU |
| Nhà cung cấp / khách hàng | Mã, tên, liên lạc; gắn với phiếu |
| Phiếu nhập / xuất | Nhiều dòng, nháp, xác nhận, khóa tồn khi backend xử lý |
| Vòng đời | Nháp có thể sửa/xóa; xác nhận không sửa; hủy sinh phiếu đảo và ghi lý do |
| Tồn / thẻ kho / giá trị | Tính theo ledger; bình quân liên hoàn với phiếu có giá; V0 legacy chưa rõ giá |
| Cảnh báo | Hết/sắp hết/vượt ngưỡng/chậm xuất, hiển thị trong app |
| Báo cáo | Lọc ngày theo giờ Việt Nam, nhập-xuất-tồn theo kỳ, xuất XLSX; chưa phân trang server |
| Import / export Excel | XLSX mẫu và xuất; import tối đa 200 dòng danh mục sản phẩm, nhóm, đơn vị, nhà cung cấp, khách hàng; chưa import phiếu / tồn đầu kỳ qua Excel |
| Tìm kiếm / thao tác nhanh | Tìm ở trang, Ctrl+K, lọc thẻ kho theo SKU/ngày, tạo phiếu từ dashboard |
| Audit / toàn vẹn | Audit cùng bản chụp, HMAC, lock, request ID, snapshot một hàng; audit đăng nhập chưa được ghi vào Sheet |
| Giao diện / hiệu năng | Responsive, trạng thái lỗi/rỗng, bundle nhỏ, demo; tải toàn bộ dữ liệu mỗi lần list |
| Migration | Tự sao lưu V0, preview, chuyển products/movements, đối chiếu tồn; không ghi đè tab cũ |
| Security / deployment | Xác thực cookie HttpOnly, secret backend, rate limit tại một instance; chưa có rate limit phân tán, MFA, phân quyền nhiều người |

**Giới hạn quan trọng:** Google Sheets giới hạn một ô tối đa khoảng 50.000 ký tự; bản này chặn snapshot trên 35.000 ký tự JSON. Kho có nhiều giao dịch có thể chạm ngưỡng nhanh; không cam kết phù hợp vận hành kho lớn hoặc nhiều người ghi đồng thời. Migration dữ liệu V0 nhiều dòng cũng có thể không vừa snapshot. Cần chuyển sang PostgreSQL trước khi vượt ngưỡng. Giá trị kho legacy V0 luôn “Chưa rõ” cho tới khi chuyển dữ liệu sang hệ thống định giá mới; bản này **chưa có quy trình gán lại giá vốn cho legacy**, không dùng báo cáo giá trị để quyết toán kế toán. Hủy phiếu sau nhiều nghiệp vụ cần đối chiếu giá vốn thực tế. Tính năng nghiệp vụ quản trị nội bộ, không thay thế phần mềm kế toán.

## Chạy local

Yêu cầu Node.js 22.x, npm. Giải nén ZIP, mở terminal ngay thư mục có `package.json`:

```bash
npm ci
npm run build
npm test
npm run dev
```

Truy cập http://localhost:3000. Không có biến môi trường, app chạy demo; dữ liệu demo lưu tại từng trình duyệt. Nếu đã có demo V0.1.0 trên cùng origin, lần đầu mở V1 sẽ tự chuyển dữ liệu localStorage sang demo V1, không xóa demo V0. Trình duyệt không chia sẻ demo.

`npm run build` tạo `public/bundle.js` và `google-apps-script/Code.gs` từ `public/core.js` và `google-apps-script/Server.gs`. ZIP có sẵn hai file tạo bởi build; luôn build lại sau sửa source. `npm test` kiểm tra quy tắc nghiệp vụ, Apps Script giả lập, auth API, migration và DOM smoke bằng jsdom. Nếu npm báo Node engine, chuyển sang Node 22 và chạy lại `npm ci`. Nếu lỗi module, xóa node_modules rồi `npm ci` (không sửa package-lock). Nếu app 503, kiểm tra env live.

## Nâng cấp dữ liệu V0.1.0 — bắt buộc trước khi đưa frontend live

Chi tiết trong `MIGRATION.md` và file TXT riêng. Thao tác trên **chính Sheet V0.1.0**; không chạy trên một Sheet khác. Tạm ngừng ghi kho và kiểm tra không có giao dịch chưa xác nhận. Tạo thư mục Drive private, thêm `DRIVE_FOLDER_ID` và giữ `GAS_SECRET` cũ trong Apps Script Project Settings. Sao lưu thủ công Google Sheet trước khi thao tác.

1. Vào Extensions → Apps Script trong Sheet cũ. Thay Code.gs bằng **toàn bộ** file `google-apps-script/Code.gs` mới. Code cũ không tự xuất hiện trong bản mới; giữ bản sao ZIP V0.
2. Chạy `setupStorvex()`; tạo `StateV1`, `JournalV1`, không xóa `Products`, `Movements`.
3. Chạy `previewMigration()` và xem log return; kiểm tra số sản phẩm, giao dịch và từng SKU có `before === after`. Nếu có lỗi, dừng và giữ nguyên V0.
4. Chạy `applyMigration()`. Hàm tự tạo **backup JSON trước khi ghi** trong Drive, kiểm tra số tồn và thêm snapshot V1. Chạy lại sẽ trả `ALREADY_APPLIED`, không nhập trùng.
5. Chạy `previewMigration()` lần nữa phải thấy `Already migrated`. So sánh tồn từng SKU trong UI V1 sau khi deploy. **Không** reset Sheet, không copy thủ công số tồn, không xóa tab V0.
6. Deploy → Manage deployments → Edit → New version → Deploy (giữ URL `/exec` hoặc cập nhật `GAS_URL` nếu tạo deployment mới). Sau đó mới deploy source V1 trên Vercel. Khi lập phiếu live, luôn thao tác thông qua UI.

Nếu snapshot lỗi vì vượt 35.000 ký tự, không tự chia dữ liệu hay xoá lịch sử. Giữ V0 chạy, chuyển hệ thống lưu trữ trước; báo lỗi kèm kích thước/ước lượng để lập kế hoạch chuyển đổi. Nếu mất kết nối khi ghi V1, kiểm tra trạng thái trong app và dùng “Thử lại cùng mã”. `StateV1` là nguồn chuẩn: hàng PENDING không công bố; hàng COMMITTED là dữ liệu đã xác nhận. `JournalV1` là phụ trợ. Không sửa các tab này bằng tay. Để quay lại V0, khôi phục **bản sao Sheet V0 trước migration** và ZIP V0 rồi redeploy, tránh làm trên Sheet đã có phiếu V1 vì sẽ mất dữ liệu mới. Sao lưu V1 trước mọi rollback.

## Deploy Vercel qua GitHub

1. Repo mới: `git init`, `git add .`, `git commit -m "Storvex V1.0.0"`, tạo repository private và push branch theo hướng dẫn GitHub. Repo đã có: clone/fetch trước, so sánh và tích hợp các thay đổi không thuộc ZIP, commit, `git pull --rebase` nếu báo fetch first; **không force push**.
2. Vercel → Add New → Project → import repo, chọn đúng branch và root có `package.json`. Framework Other, Node.js 22.x, Build `npm run build`, Output `public`. Các thiết lập Output/Function có trong `vercel.json`.
3. Vercel Settings → Environment Variables (Production):

| Tên | Giá trị | Nơi dùng |
| --- | --- | --- |
| STORVEX_MODE | `live` | server |
| GAS_URL | Web App `/exec` của Google Script đã update | server |
| GAS_SECRET | giống Script Properties cũ | server |
| SESSION_SECRET | 64 ký tự hex, khác GAS_SECRET | server |
| ADMIN_PASSWORD | mật khẩu mạnh >=16 ký tự | server |

Lệnh tạo mỗi secret (chạy riêng 2 lần): `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Không đặt secret vào repo hay frontend; `.env.example` chỉ có mẫu. Sau đổi env phải Redeploy. Kiểm tra `/api/index?action=status`: `mode:live`, `configured:true`. Đăng nhập, đối chiếu tồn từng SKU, tạo phiếu nháp 2 dòng rồi xác nhận, xuất vừa đủ, thử xuất vượt tồn, thử hủy phiếu và so lại thẻ kho. Sau này push lên branch Vercel đã kết nối sẽ tạo deploy mới. Nếu GAS báo Unauthorized, kiểm tra secret hai bên, URL `/exec`, deployment New version và quyền Web App. Nếu Vercel 502 sau khi lưu, kiểm tra phiếu trước khi lập mới, bấm thử lại mã cũ.

Google Script Web App: Execute as Me, access Anyone; spreadsheet và folder Drive luôn private. Không cung cấp link Script cho bên ngoài. Cần chính sách Workspace cho phép triển khai này. Có thể dùng demo độc lập bằng `STORVEX_MODE=demo`, không kết nối Sheet.

**Trạng thái bàn giao:** Source được build/test; chưa push GitHub, chưa deploy Vercel hay chạy migration trên Sheet thật vì chưa có repo/Sheet và quyền truy cập. Test thực tế trên trình duyệt và tải lớn cần Boss UAT. Gửi ZIP phiên bản này khi muốn phát triển bản tiếp theo.

## V1.1.0 upgrade (partial / staging)
Read [UPGRADE-V1.1.0.md](UPGRADE-V1.1.0.md) before deploying. The original V1.0 instructions above remain baseline reference.

## V1.2.0 — Barcode & QR Management
Read [UPGRADE-V1.2.0.md](UPGRADE-V1.2.0.md) before deploying. Earlier V1.0/V1.1 sections are historical reference. See TEST-REPORT.md for current verified results.

## V1.3.0 — Multi-Warehouse Management
Read [UPGRADE-V1.3.0.md](UPGRADE-V1.3.0.md) for this release. Older sections are historical. See TEST-REPORT.md and ROADMAP.md.
