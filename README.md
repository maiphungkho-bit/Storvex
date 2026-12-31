# Storvex V1.8.0 — Advanced Inventory Management

Ứng dụng quản lý hàng hóa, nhập xuất, chuyển kho, mua bán, công nợ, barcode/QR, tài liệu/backup, báo cáo, người dùng/phân quyền và tự động hóa. V1.8.0 nâng cấp trực tiếp từ ZIP V1.7.0 — Automation & Notifications (SHA-256 `2c5336be846a4535ea4eccf718265ae96ff4fda989f82a0fa2de0c60db51ae9e`). Không thay nền Google Sheets/Drive, Apps Script, Node/Vercel; không thay tài khoản, ID kho, chứng từ, ledger, giá vốn, dữ liệu media, quy tắc thông báo hay cấu hình tích hợp cũ.

**Trạng thái:** source xây dựng và kiểm thử cục bộ; không push GitHub, không deploy production, không thao tác tài khoản Google thật. Phạm vi 25 hạng mục tại SCOPE-V1.8.0.md; kết quả kiểm thử tại TEST-REPORT-V1.8.0.md; UAT thật tại LIVE-UAT.md.

## Ba chế độ vận hành theo từng kho

Mở **Quản lý kho → Kho nâng cao → Cấu hình chế độ**. Kho hiện có luôn mặc định Standard. Mỗi kho có thể chọn riêng phương thức lấy hàng FIFO, FEFO, LIFO; mặc định FEFO. Giá vốn vẫn bình quân theo logic hiện hữu, không đổi theo phương thức lấy hàng.

| Chế độ | Dùng khi | Nghiệp vụ |
|---|---|---|
| Standard | Kho nhỏ, thao tác nhanh, dùng tiếp dữ liệu cũ | Nhập/xuất, đa kho, barcode, chuyển kho, mua bán, báo cáo như trước. Tồn chi tiết tự theo dõi từ ledger; hàng cũ chưa có mã lô/serial hiển thị chưa theo dõi. |
| Advanced | Cần quản lý vị trí/lô/serial | Bản đồ, sức chứa, lô/hạn/NSX, serial, trạng thái, giữ chỗ, ATP, chuyển vị trí, nhập/xuất theo lô, trả hàng theo vị trí và serial. |
| Professional | Cần kiểm soát quy trình | Tất cả Advanced + nhận PO, QC, putaway, pick, pack, đếm mù và kiểm kê theo lô/serial. |

Đóng hoặc hoàn tất tác vụ trước khi đổi từ Professional xuống chế độ thấp hơn. Về Standard phải nhả toàn bộ giữ chỗ đang hiệu lực. Không xóa lô/serial hay lịch sử khi đổi chế độ.

## Chạy local và build

Yêu cầu Node **22.x**, npm, quyền tải package. Giải nén ZIP, mở terminal đúng thư mục có package.json:

```bash
npm ci
npm run build
npm test
npm run dev
```

Mở http://localhost:3000. Khi chưa đặt biến Live, app chạy Demo (localStorage độc lập, không gửi email/Push/lịch nền). Không dùng demo để xác nhận dữ liệu thực. `npm run build` tái tạo public/bundle.js và google-apps-script/Code.gs từ module nguồn. Không chép cả Code.gs và các module .gs riêng vào Apps Script.

Node 22.x là runtime đã dùng kiểm thử. Build dùng esbuild và giữ lockfile V1.7.0 về dependency (chỉ đổi version app). Browser smoke dùng Chromium/Playwright trên môi trường kiểm thử, không thêm browser vào dependencies production. Cách chạy browser tại docs/BROWSER-TEST.md.

## Biến môi trường và cấu hình

Giữ nguyên cấu hình V1.7.0, không cần biến mới ở V1.8.0. File .env.example chỉ có giá trị mẫu, không chứa bí mật.

| Biến | Nơi đặt | Hướng dẫn |
|---|---|---|
| STORVEX_MODE | Node/Vercel | live (bỏ trống để demo) |
| GAS_URL | Node/Vercel | URL Apps Script Web App /exec |
| GAS_SECRET | Node/Vercel + Script Properties | Khóa giống nhau, tối thiểu 32 ký tự |
| SESSION_SECRET | Node/Vercel | Khóa riêng tối thiểu 32 ký tự, giữ ổn định |
| ADMIN_PASSWORD | Node/Vercel | Chỉ bootstrap khi chưa có tài khoản, ít nhất 16 ký tự |
| SPREADSHEET_ID | Script Properties | ID Google Sheet hiện hữu |
| DRIVE_FOLDER_ID | Script Properties | ID thư mục Drive private hiện hữu |
| AUTOMATION_DISPATCH_SECRET | Node/Vercel + Script Properties | Khóa riêng giống nhau, tối thiểu 32 ký tự |
| AUTOMATION_DISPATCH_URL | Script Properties | https://TEN-MIEN/api/index?action=automation-dispatch |
| VAPID_PUBLIC_KEY | Node/Vercel | Giữ public key cũ |
| VAPID_PRIVATE_KEY | Node/Vercel | Giữ private key cũ, chỉ server |
| VAPID_SUBJECT | Node/Vercel | mailto:email quản trị hoặc URL liên hệ HTTPS |

Đọc UPGRADE-V1.7.0.md nếu cần cấu hình mới hoàn toàn V1.7.0 trước khi nâng cấp. Dev server không tự nạp .env: xuất các biến vào terminal hoặc `node --env-file=.env scripts/dev.mjs` sau build. Không đưa .env, secret, cookie hoặc dữ liệu production vào repo.

## Nâng cấp từ V1.7.0 sang V1.8.0 (migration bắt buộc)

1. Sao lưu ngoài hệ thống: tải backup toàn bộ trong app, sao lưu Sheet và thư mục Drive, ghi lại URL và version deployment trước. Tạm dừng thao tác ghi và trigger automation trong cửa sổ nâng cấp (tạm dừng trong app hoặc gỡ đúng trigger).
2. Mở Google Sheet hiện có → Extensions → Apps Script. Sao lưu source Apps Script cũ.
3. Chọn **một** cách: thay toàn bộ Code.gs bằng file google-apps-script/Code.gs trong ZIP, hoặc copy toàn bộ file TXT migration bàn giao. Không dán module riêng chồng lên Code.gs.
4. Save → chọn hàm **setupStorvexV180** → Run. Nếu dán TXT có thể chọn **runStorvexV180Migration**. Cấp quyền Google theo yêu cầu. Hàm kiểm tra nền V17, tạo bản sao Sheet trước khi ghi, replay ledger để khởi tạo detailed stock/transit/events, đối soát, commit snapshot mới và đánh dấu INVENTORY_SCHEMA_V18=18. Chạy lại không tăng tồn, không tạo thêm snapshot nếu đã áp dụng. Không tự chạy hàm cài mới hoặc reset.
5. Nếu báo nền V17 chưa có, kiểm tra đúng Sheet và theo hướng dẫn UPGRADE-V1.7.0.md chạy setupStorvexV170 trước; không chạy migration cũ riêng lẻ tùy tiện. Nếu lỗi đối soát hoặc copy backup, dừng triển khai production, ghi lại execution log; không bỏ qua kiểm tra và không sửa tay ledger.
6. Apps Script → Deploy → Manage deployments → Edit → New version → Deploy. Giữ URL GAS_URL nếu có thể. Nếu URL thay đổi cập nhật Vercel. Không công khai Sheet/Drive; Web App chịu HMAC phía máy chủ.
7. Cập nhật source frontend/API V1.8.0 qua GitHub/Vercel theo mục bên dưới. Kiểm tra /api/index?action=status trả version 1.8.0, mode live, configured true. configured true chỉ xác định có cấu hình, không chứng minh Google đang kết nối.
8. Đăng nhập bằng tài khoản cũ, kiểm tra số lượng/giá trị/tài khoản/tài liệu từ bản trước, chạy UAT theo LIVE-UAT.md. Mọi kho cũ vẫn Standard. Chọn một kho thử nghiệm rồi bật Advanced/Professional sau khi xác minh.
9. Bật lại lịch automation nếu đã tắt, kiểm tra mục Tự động hóa → Chẩn đoán gửi. Giữ trigger cũ hoặc dùng installStorvexAutomationTrigger() nếu chưa có. Không cài nhiều trigger giống nhau.

### Quay lại

Nếu chưa phát sinh ghi mới: dùng lại deployment/frontend cũ và bản sao lưu trước V180 đã xác minh (RELEASE_BACKUP_V180 chứa ID copy trong Script Properties). Việc thay Sheet cần chỉnh SPREADSHEET_ID nhất quán với Drive, giữ đúng khóa và quyền; không xóa bản hiện tại. Nếu đã có giao dịch V1.8, **không chỉ hạ source** vì sẽ bỏ kiểm tra chi tiết tồn và giữ chỗ. Tạo backup mới, đối soát chênh lệch kể từ nâng cấp và lập phương án chuyển dữ liệu/khôi phục có phê duyệt. Restore V17 không có advanced data: cần chạy setupStorvexV180 lại trước khi sử dụng kho nâng cao. Restore từ V18 giữ nguyên chi tiết tồn và reset runtime automation theo workflow đã có.

## Hướng dẫn tác nghiệp

### 1. Đăng nhập, tài khoản và phân quyền

Live dùng tài khoản Storvex hiện có; người dùng chưa có tài khoản được admin tạo tại **Tài khoản & quyền → Tài khoản → Tạo**, chọn role và kho, mật khẩu tạm; người dùng đổi mật khẩu lần đầu. Không mở đăng ký công khai. Quản trị viên cấu hình kho/phòng ban/nhóm/luồng duyệt. Tác nghiệp nâng cao yêu cầu quyền inventory/manage toàn phạm vi kho được chọn, cùng quyền chức năng (warehouses, commercial, receipts, issues, transfers, stocktake). Quyền riêng/chỉ xem vẫn có thể dùng chức năng cũ theo role. Tạo/hủy phê duyệt không tự đổi ledger. Nhập thủ công và chốt kiểm kê yêu cầu quyền giá vốn. Quyền giá/đơn hàng/kho được kiểm lại server. Không tin số lượng, vị trí, serial hoặc role do frontend gửi.

### 2. Cài đặt kho và sức chứa

- Tạo kho/cây vị trí ở Quản lý đa kho (AREA/AISLE/RACK/LEVEL/BIN; có thể bỏ cấp), rồi mở Kho nâng cao → Vị trí & sơ đồ.
- Cấu hình tọa độ X/Y 0–99 để đặt lên lưới 6×4, số lượng đơn vị cơ sở, trọng lượng kg, thể tích m³; 0 là không đặt giới hạn. Mỗi vị trí có thể giới hạn nhóm hàng.
- Quản lý quy cách sản phẩm tại Quy cách & đơn vị: kg/m³ một đơn vị cơ sở, bắt buộc lô/serial khi nhập mới. Dữ liệu cũ không được tự gán serial. Nếu vị trí có giới hạn cân nặng/thể tích mà thiếu quy cách, không cho nhập thay vì giả định bằng 0.
- Smart Putaway liệt kê các BIN/DEFAULT đang hoạt động và đủ sức chứa, hợp nhóm hàng. Chọn một bin; server kiểm lại khi ghi sổ, đề xuất không bảo lưu sức chứa.
- Chọn chi tiết vị trí → sinh QR → In QR; mã dạng STORVEX:LOC:kho:vị-trí. Camera/đầu đọc cần quyền trình duyệt và HTTPS (localhost được hỗ trợ khi test), có thể nhập mã bằng tay.

### 3. Nhập / xuất nâng cao / chuyển vị trí

- Chọn Lô / serial → Nhập lô / serial; chọn sản phẩm, vị trí, đơn vị quy đổi, số lượng, giá vốn mỗi đơn vị cơ sở, lô, NSX, HSD, nguồn và trạng thái. Serial nhập từng dòng, số lượng serial bằng số lượng cơ sở, tối đa 500 serial/lần. Serial là mã chữ hoa duy nhất trong lịch sử, không tái cấp serial đã dùng; trả/đảo giao dịch phục hồi serial gốc.
- Hàng tồn cũ chưa có lô có thể phân loại qua chi tiết → Gắn lô/serial. Không sửa hồi tố chứng từ. Đổi trạng thái/di chuyển chỉ phần chưa giữ chỗ; thay đổi có nhật ký.
- Xuất kho nâng cao chọn lô cụ thể hoặc tự phân bổ FIFO/FEFO/LIFO trong bin. Advanced/Professional không xuất lô quá hạn, cách ly, hỏng, chờ QC ở luồng xuất thường. Standard giữ cảnh báo/chặn hạn từ V1.7.
- Chuyển vị trí nội bộ tạo cặp ledger xuất/nhập và phiếu chuyển hoàn thành trong cùng snapshot, giữ nguyên batch/serial/tuổi tồn/giá vốn. Chuyển liên kho theo luồng cũ nhận từng phần/hoàn/trừ mất, chi tiết lô đi theo hàng.
- Trả hàng theo vị trí/serial trong Nhập · Pick · Pack: chọn đơn đã có giao/nhận, dòng hàng, bin thực tế, số lượng; có thể nhập serial chính xác. Trả đơn mua không được dùng lô không thuộc đơn; trả đơn bán phục hồi lô/serial đã xuất, mặc định cách ly trong màn trả nâng cao. Luồng trả cũ vẫn hỗ trợ phân bổ theo lịch sử.

### 4. Giữ chỗ và ATP

Giữ chỗ theo kho, vị trí tùy chọn, sản phẩm, số lượng, đơn bán tùy chọn, hạn hết hiệu lực. Tạo giữ chỗ không thay đổi ledger. Khi quá hạn, ATP không trừ nữa; lần ghi tiếp theo đánh dấu EXPIRED. Hủy/nhả chỉ phần còn hiệu lực; pick có thể tiếp nhận giữ chỗ dành cho cùng đơn mà không trừ hai lần.

- Physical = tổng các trạng thái trong kho.
- Eligible = AVAILABLE chưa hết hạn.
- Available = eligible − phần giữ chỗ còn hiệu lực.
- Projected ATP = available + PO còn nhận + hàng đang chuyển đến − nhu cầu SO chưa có giữ chỗ.
- Hàng đang chuyển không nằm trong Physical kho đích trước khi nhận.
- Standard giữ cơ chế đề xuất V17. Advanced/Professional đưa ATP vào đề xuất tự động hóa.

### 5. Professional

- Tạo đơn mua ở Kinh doanh → Mua hàng. Ở Kho nâng cao → Nhập · Pick · Pack, tạo Nhận PO theo dòng và số lượng. Nhập lô/serial, QC Đạt/Cách ly/Hỏng, chọn bin đề xuất, quét QR bin, rồi ghi nhập. Có thể chia đợt QC khi một dòng có nhiều kết quả. Tồn chỉ tăng khi ghi sổ; không tăng từ draft/QC/putaway.
- Tạo đơn bán, tạo pick list theo một dòng/địa điểm mỗi tác vụ. Hệ thống giữ chỗ theo bin; quét xác nhận mã vị trí và mã serial/lô/chi tiết, số lượng không vượt phân bổ. Pick đủ mới pack; nhập số lượng từng kiện cách nhau dấu phẩy, in nhãn kiện QR, xác nhận xuất. Tồn/công nợ/giá vốn chỉ đổi tại ghi xuất. Đơn nhiều dòng xử lý nhiều tác vụ; partial fulfillment giữ logic cũ. PO/SO Professional không được giao/nhận trực tiếp qua commercial.fulfill để bỏ qua bước. Nhập/xuất kho thủ công và POS là nghiệp vụ riêng, vẫn kiểm tra tồn/giữ chỗ/trạng thái và phê duyệt.
- Kiểm kê: tạo phiên theo kho/bin/sản phẩm, chọn chu kỳ (nhãn kế hoạch) hoặc đột xuất, đếm mù hoặc có đối chiếu. Nhập số đếm từng lô/serial, thêm lô/serial phát hiện, chốt tạo phiếu delta. Nếu tồn đã đổi kể từ lúc mở, lập phiên mới; không ghi đè. Đếm mù ẩn số sổ trong phiên, không phải cơ chế cấm người có quyền tồn xem ở màn khác. Tối đa 500 dòng chi tiết/phiên.
- Tra cứu lịch sử theo mã lô/serial, hàng hóa, vị trí, chứng từ; có phân trang. Tuổi tồn theo lô/bin; ABC/XYZ và vòng quay dùng phân tích kế thừa theo kho trong 30 ngày, xem báo cáo chi tiết ở phân hệ Analytics. Giá trị lô ước tính phân bổ theo bình quân vị trí; không phải thay đổi chính sách giá vốn. Đối soát ledger với chi tiết và validation server kiểm serial/reservation/transit trước mỗi snapshot.

### 6. Tự động hóa V1.7.1 thiết yếu

Tại Tự động hóa → Chẩn đoán gửi: xem quota MailApp (nếu truy cập được), số trigger, cấu hình URL dispatcher, tình trạng hàng đợi theo kênh, tác vụ UNKNOWN. Quota/quiet hours được hoãn mà không tiêu hao lượt retry thực; không cho đổi trạng thái lease đang gửi hoặc tác vụ đã hoàn tất; báo cáo stale quay lại hàng đợi. Push hiển thị số provider chấp nhận và subscription hết hạn, không khẳng định thiết bị đã nhận. Lỗi gửi không rõ kết quả vẫn UNKNOWN, chỉ gửi lại sau xác minh và xác nhận RESEND. Đây là phần ổn định thiết yếu trong V1.8, không tuyên bố đã hoàn thành UAT Delivery Diagnostics V1.7.1 độc lập.

## Push GitHub và deploy (chỉ Boss tự thực hiện sau UAT)

Repo mới:

```bash
git init
git add .
git commit -m "Storvex V1.8.0 Advanced Inventory Management"
git branch -M main
git remote add origin https://github.com/OWNER/REPO.git
git push -u origin main
```

Repo đã có source: clone repo đúng owner, `git fetch origin`, checkout branch cần nâng cấp, `git pull --ff-only`, tích hợp các file V1.8.0 vào thư mục repo, review `git diff`, build/test rồi commit/push. Nếu lịch sử phân kỳ, merge/rebase có rà soát; không force push hoặc thay remote sai tài khoản. Không copy node_modules, .env hay log.

Vercel: Import Git Repository hoặc dùng project hiện có; chọn đúng repo/branch, Root Directory là thư mục có package.json, Install Command `npm ci`, Build Command `npm run build`, Output Directory `public`, Node.js 22.x; giữ cấu hình vercel.json. Thêm biến ở Project Settings → Environment Variables. Dùng Preview/sandbox trước, xác minh migration GAS/URL, quyền, login, nhâp/xuất, các checklist. Chỉ chuyển production sau quyết định của Boss. Push vào branch production có thể kích hoạt auto-deploy; không đẩy trước khi sẵn sàng.

## Lỗi thường gặp

- Báo Cần migration: kiểm tra code Apps Script mới và chạy setupStorvexV180 đúng Sheet; deploy New version.
- AUTH/CSRF: kiểm tra SESSION_SECRET và GAS_SECRET, session hết hạn thì đăng nhập lại; không reset user.
- CONFLICT: tải trạng thái mới. Nếu gửi bị gián đoạn mạng, dùng nút thử lại cùng request ID; không tạo mã mới khi chưa rõ trạng thái giao dịch.
- APPROVAL_REQUIRED: vào Tài khoản & quyền → Phê duyệt. Cần người duyệt độc lập, sau duyệt người yêu cầu thực hiện kế hoạch; các thao tác nâng cao dùng snapshot revision để khóa kế hoạch, dữ liệu đổi thì gửi duyệt lại. Ước tính phê duyệt V18 dùng giá trị chưa xác định (conservative), mọi ngưỡng phù hợp sẽ được kiểm tra.
- INTEGRITY: dừng ghi; giữ nguyên ledger; dùng bản sao, log, và báo cáo đối soát để rà soát. Không xóa bucket hay sửa trực tiếp dữ liệu Sheets.
- Hết sức chứa/serial trùng: chọn vị trí khác, kiểm tra quy cách, mã đúng. Không vô hiệu hóa xác thực để tiếp tục.
- Không thấy Push: kiểm tra quyền trình duyệt, khóa VAPID, HTTPS, trigger, dispatcher, chẩn đoán. Không gửi lại UNKNOWN tùy tiện.

Khi nâng cấp tiếp theo, gửi lại ZIP V1.8.0 mới nhất cùng yêu cầu và lỗi thực tế. Roadmap ở ROADMAP.md; không thực hiện deployment trong lần bàn giao này.
