# Storvex V1.7.0 — Automation & Notifications

Bản nâng cấp trên đúng ZIP V1.6.0 đã bàn giao (SHA256 `50cbef1c70ee26902cc4878d78d406be8943fe1424e6d3a9d9fdc16e31bd05b2`). Giữ Google Sheets/Drive, Apps Script và Vercel; giữ toàn bộ chức năng, dữ liệu, ID và cấu hình cũ. Source và kiểm thử cục bộ bàn giao riêng với UAT Google thật. Chưa push GitHub/deploy/thay dữ liệu sản xuất.

## Có gì trong V1.7.0

20 hạng mục theo SCOPE-V1.7.0.md: trung tâm thông báo/tìm kiếm/chưa đọc; sự kiện nghiệp vụ; tồn thấp/hết/dư thừa và thiếu dự kiến; lô/hạn/FEFO; hàng chậm luân chuyển; đề xuất nhập; rule builder AND/OR; lịch giờ/ngày/tuần/tháng; nhắc duyệt và cảnh báo quản lý; công nợ; MailApp; Web Push; báo cáo Excel/PDF; tùy chọn/khoảng yên lặng; mẫu và gửi thử; lịch sử; hàng đợi; retry/lease/UNKNOWN; phân quyền, migration và backup.

Cảnh báo tạo đề xuất, không tự tạo giao dịch tăng tồn hoặc bỏ qua duyệt. Báo cáo và thông báo được tính trên dữ liệu đã chiếu theo từng người nhận, không lấy kết quả super admin gửi chung. Push chỉ có lời nhắc chung, nội dung chi tiết được xác thực khi mở app.

## Chạy local

Node **22.x**, npm và quyền tải dependency. Giải nén, mở terminal trong thư mục có package.json:

```bash
npm ci
npm run build
npm test
npm run dev
```

Mở http://localhost:3000. Không đặt biến Live thì vào Demo; Demo giữ dữ liệu kho cũ nhưng không giả chạy tác vụ nền/gửi email/Push. Dev server không tự nạp .env: xuất biến vào terminal, hoặc dùng `node --env-file=.env scripts/dev.mjs` sau build. Không commit .env.

Build tạo public/bundle.js và google-apps-script/Code.gs. Các file module là nguồn để sửa; Code.gs tổng hợp dành để chép lên Google. Không chép đồng thời Code.gs và các module .gs khác vào Apps Script.

## Cấu hình giữ nguyên và cấu hình mới

| Biến | Nơi đặt | Cách dùng |
|---|---|---|
| STORVEX_MODE | Vercel/Node | live |
| GAS_URL | Vercel/Node | Apps Script Web App /exec |
| GAS_SECRET | Vercel + Script Properties | Khóa giống nhau, tối thiểu 32 ký tự; giữ khóa cũ |
| SESSION_SECRET | Vercel/Node | Khác GAS_SECRET, tối thiểu 32 ký tự; giữ ổn định cho session/MFA |
| ADMIN_PASSWORD | Vercel/Node | Bootstrap admin khi chưa có user; tối thiểu 16 ký tự, không reset user cũ |
| SPREADSHEET_ID | Script Properties | Sheet hiện có |
| DRIVE_FOLDER_ID | Script Properties | Thư mục Drive private hiện có |
| AUTOMATION_DISPATCH_SECRET | Vercel + Script Properties | **Mới**, cùng giá trị, tối thiểu 32 ký tự; dùng khóa riêng |
| AUTOMATION_DISPATCH_URL | Script Properties | **Mới**, https://TEN-MIEN/api/index?action=automation-dispatch |
| VAPID_PUBLIC_KEY | Vercel/Node | **Mới**, publicKey từ script tạo VAPID |
| VAPID_PRIVATE_KEY | Vercel/Node | **Mới**, privateKey, không đưa frontend/repo |
| VAPID_SUBJECT | Vercel/Node | **Mới**, mailto:EMAIL_QUAN_TRI hoặc HTTPS URL liên hệ thật |

Email sử dụng MailApp dưới quyền người cài trigger, không cần mật khẩu Gmail/SMTP. Kiểm tra quota trước mỗi gửi. Người nhận bằng tài khoản/vai trò/nhóm/phòng ban hoặc danh sách email của **tài khoản đang hoạt động** để áp dụng quyền riêng. Không hỗ trợ gửi dữ liệu nghiệp vụ cho email ngoài chưa có tài khoản trong bản này.

## Nâng cấp V1.6.0 → V1.7.0

1. Giữ source/deployment cũ; sao lưu Sheet và thư mục Drive. Tạm dừng ghi trong cửa sổ nâng cấp. Không xóa tab/reset Sheet/đổi ID.
2. Build source mới. Trong Apps Script bound với Sheet, thay toàn bộ Code.gs bằng google-apps-script/Code.gs.
3. Hoặc dùng toàn bộ TXT migration gửi riêng: cùng Code.gs tổng hợp, có wrapper `runStorvexV170Migration()`. Chỉ chọn một cách chép.
4. Chủ sở hữu chạy **setupStorvexV170()** (hoặc wrapper TXT). Migration sao lưu spreadsheet trước; kiểm tra V1.6 idempotent, tạo bảng V17, giữ dữ liệu/tài khoản. Chạy lại không tạo trùng và không đổi tồn. Nếu copy backup thất bại, không tiếp tục schema V17.
5. Cấp quyền Google cần thiết cho Sheets/Drive. Deploy Apps Script **New version**, thực thi bằng chủ sở hữu, Web App cho phép máy chủ Vercel gọi /exec. Giữ URL cũ nếu cập nhật deployment; nếu đổi URL cập nhật GAS_URL.
6. Deploy frontend/API V1.7.0. Kiểm tra /api/index?action=status trả version 1.7.0, mode live, configured true; đăng nhập kiểm tra dữ liệu. configured không tự chứng minh Google kết nối thành công.
7. Với Push: chạy `node scripts/generate-vapid.mjs` **trên máy của Boss một lần**, lưu public/private key vào Vercel, đặt VAPID_SUBJECT; không commit stdout/khóa. Giữ cặp khóa khi redeploy để không mất subscription.
8. Đặt AUTOMATION_DISPATCH_SECRET ở Vercel và Script Properties; đặt AUTOMATION_DISPATCH_URL ở Script Properties. Redeploy Vercel sau khi đổi env. Dispatcher dùng để gửi Push và dựng Excel/PDF phía Node; Email/App/đề xuất/backup do GAS xử lý.
9. Trong Apps Script chạy **installStorvexAutomationTrigger()** bằng tài khoản vận hành. Cấp thêm quyền MailApp và UrlFetch khi Google yêu cầu. Hàm cài đúng một trigger mỗi phút, không đụng trigger khác. Có thể cần chạy `runStorvexAutomation()` thủ công một lần để hoàn tất cấp quyền và xem execution log.
10. Vào Tự động hóa & thông báo → Quy tắc & lịch; tạo quy tắc, chọn người nhận, chạy thử điều kiện rồi lưu. Bật kênh trong Tùy chọn của người nhận. Chỉ bấm Chạy ngay/Gửi thử nếu muốn tạo tác vụ gửi thật. Trình duyệt xin quyền Push **sau khi người dùng bấm Bật Push**, không tự xin khi mở trang.

Cài mới trên Sheet trống: setupStorvex() trước, sau đó setupStorvexV170(). Người dùng đã có giữ mật khẩu; tài khoản mới admin dùng ADMIN_PASSWORD rồi buộc đổi mật khẩu. Chi tiết cấu hình nền, MFA, workflow và rollback cũ ở docs/history/README-V1.6.0.md.

## Sử dụng

- **Chuông / Tự động hóa & thông báo:** lọc loại/ngày/từ khóa/chưa đọc, mở chứng từ hoặc màn liên quan. Khi mở chi tiết, app tải lại dữ liệu và quyền. Số chưa đọc polling 30 giây khi tab hiện; không tự đóng form.
- **Quy tắc & lịch (quản trị):** loại cảnh báo, kho, nhiều điều kiện AND/OR, ngưỡng, lịch giờ/ngày/tuần/tháng, ưu tiên 0–9, nhiều hành động, nhóm người nhận, mẫu/kênh. Bật/tắt/sao chép/chạy thử không ghi tác vụ; Chạy ngay có xác nhận.
- **Định mức:** dùng cấu hình sản phẩm/kho hiện có. Tồn dự kiến = tồn thực + lượng mua chưa nhận − lượng bán chưa giao. Đề xuất = max(0, tồn mục tiêu − tồn dự kiến) khi thiếu. Đề xuất OPEN không tạo trùng; xem lại lượng hiện tại và tạo đơn mua qua quy trình hiện có, rồi đóng đề xuất.
- **Lô & hạn dùng:** gắn mã lô/hạn cho dòng nhập chưa có xuất tiếp theo tại vị trí đó. Không sửa hồi tố lô đã xuất. Hạn 7/15/30/60/90 ngày cấu hình bằng ngưỡng ngày. FEFO ưu tiên hạn gần nhất trong kho/vị trí, hàng không biết hạn xếp sau. Hạn ngày hôm nay còn hiệu lực đến hết ngày Việt Nam. Chính sách cảnh báo/chặn có hiệu lực cho xuất thủ công/POS/giao bán/dispatch chuyển kho. Không đổi cách tính giá vốn bình quân. Vị trí/lô cần khớp thao tác vật lý; dữ liệu cũ chưa có hạn vẫn ghi rõ chưa theo dõi.
- **Chậm luân chuyển:** kết hợp tuổi tồn FIFO theo lượng và thời gian không xuất, theo kho. Báo cáo tuổi tồn/giá trị vốn kế thừa V1.6.
- **Phê duyệt:** có quy tắc chờ duyệt mặc định, lọc đúng bước/người có quyền. Nhắc theo chu kỳ, trạng thái quá hạn/cảnh báo quản lý theo số giờ. Kết quả duyệt gửi người yêu cầu trong App theo tùy chọn. Không tự duyệt.
- **Công nợ:** chỉ nhắc số dư dương, biết hạn; trả đủ dừng. Trường tiền bị hạn chế không được dùng để gửi email/báo cáo trái quyền.
- **Tùy chọn:** App/Email/Push từng loại, giờ không làm phiền theo Việt Nam; App vẫn lưu trong khoảng yên lặng. Quản lý và thu hồi từng đăng ký Push.
- **Mẫu:** biến trong danh sách cho phép, xem trước/khôi phục mặc định, gửi thử cho chính mình. Escape HTML, không chạy script. Gửi thử vẫn tuân theo kênh người dùng đã bật.
- **Báo cáo tự động:** schedule action Report, chọn Excel/PDF và hiện tại/hôm qua/7 ngày/tháng trước. Dispatcher dựng file private; người nhận tải tại Báo cáo tự động. Nếu quyền hoặc revision thay đổi giữa claim và lưu, hủy/retry an toàn. Bản xuất không public hoặc đính kèm ra ngoài; email/Push chỉ nhắc mở app. Tối đa 5.000 dòng và giới hạn kích thước, lỗi rõ trong tác vụ khi cần thu hẹp phạm vi.
- **Tác vụ & lịch sử:** trạng thái, lần chạy, lần kế/hoàn tất, lỗi; pause/cancel tác vụ chờ, retry lỗi, quản lý UNKNOWN. Lưu/Xác nhận bên phải, Hủy bên trái, cả PC/mobile và sáng/tối.
- **Vận hành:** pause scheduler, chính sách hết hạn; dọn dữ liệu kết thúc đã đọc quá 90 ngày có xác nhận. Giữ audit, tác vụ lỗi/UNKNOWN/chưa xử lý.

## Tính nhất quán và giới hạn thực tế

- Event audit được đọc theo cursor, lịch được kiểm tra phía GAS, không cần mở app. Thời gian trigger do Google quyết định và chịu quota, không cam kết đúng từng giây hoặc WebSocket realtime. Lịch dùng Asia/Ho_Chi_Minh. Ngày 31 ở tháng ngắn dùng ngày cuối tháng; khi bỏ lỡ cả ngày do trigger ngừng, không tự phát lại mọi lịch cũ.
- Rule/job có ID ổn định, version, lease, checkpoint và exponential backoff tối đa 5 lần. Kiểm tra lại tài khoản/role/kho/điều kiện khi chạy/gửi. Hủy hoặc tắt rule làm job cũ vô hiệu. Không ghi tăng tồn trong worker.
- Email/Push là hệ thống bên ngoài, không thể bảo đảm exactly-once nếu gửi thành công nhưng mất phản hồi. Đánh dấu **UNKNOWN**, không tự gửi lại; quản trị phải kiểm tra rồi xác nhận RESEND nếu cần. Push dùng topic/tag để coalesce; trạng thái DONE nghĩa được dịch vụ chấp nhận, không chứng minh người nhận đã đọc.
- Gửi Email bị quota/giờ yên lặng chờ lại; cấu hình sai cuối cùng FAILED. Mỗi worker có giới hạn batch/thời gian và checkpoint. Queue tối đa 2.000 tác vụ hoạt động, 100 rule; cấu hình lớn cần theo dõi quota Sheets/Drive/runtime trên tài khoản thật.
- Backup đầy đủ giữ config rule/template/preference; không đưa session/subscription/queue để restore rồi phát lại. Trước restore hủy việc chưa hoàn tất, pause scheduler; rule khôi phục tắt để quản trị rà soát/bật lại.
- Web Push cần HTTPS, VAPID, service worker, quyền trình duyệt và nền tảng hỗ trợ; iOS có thể cần cài PWA. Chỉ đăng ký endpoint Google/Mozilla/Apple/Windows được kiểm tra. Không hứa hỗ trợ mọi trình duyệt hoặc thiết bị.

## GitHub và Vercel

Repo mới:

```bash
git init
git add .
git commit -m "Storvex V1.7.0 Automation and Notifications"
git branch -M main
git remote add origin <URL_REPOSITORY>
git push -u origin main
```

Repo có sẵn: clone/fetch trước, so sánh và tích hợp source/công việc cần giữ, commit/push lên branch đang kết nối; xử lý fetch-first bằng pull/rebase phù hợp, không force push.

Vercel chọn repo/branch hiện hành; Root thư mục có package.json; Framework Other; Install npm ci; Build npm run build; Output public; Node22.x. vercel.json gồm font PDF cho Node function. Giữ các biến nền, thêm biến V17, redeploy. Push sau này qua branch đã kết nối để auto-deploy. Lần bàn giao này chưa push/deploy hoặc cài trigger thật.

## Kiểm thử, phục hồi và xử lý lỗi

TEST-REPORT-V1.7.0.md ghi build/unit/integration/browser và kết quả trên ZIP giải nén mới. LIVE-UAT.md ghi riêng Google Sheets/Drive/MailApp/trigger/Push thật, chưa thực hiện. Tests dùng GAS VM có fixture, browser là Chromium thật; không giả fixture là Google production.

- Không thấy dữ liệu: kiểm tra mode live, configured, đăng nhập và quyền kho; Demo không có automation thật.
- Thiếu schema: cập nhật Code.gs và chạy setupStorvexV170, deploy GAS new version.
- Lịch không chạy: kiểm tra trigger chủ sở hữu, cấp quyền MailApp/UrlFetch, execution log và trạng thái pause. Đăng nhập app không thay cho cài trigger.
- Push/report WAITING: kiểm tra dispatcher URL/secret, Vercel env và VAPID. Internal commands không được gọi bằng API browser thông thường.
- CONFLICT: tải lại và đối chiếu, không ép ghi đè. PERMISSION/STALE: rule/user/quyền/điều kiện đã đổi, cần rà soát.
- UNKNOWN: kiểm tra bên nhận trước khi RESEND. Không tự tạo task mới để vượt cảnh báo.
- Backup/rollback: dừng trigger bằng removeStorvexAutomationTrigger(), lưu backup hiện tại, khôi phục đúng dữ liệu/source/deployment cùng bộ. Không hạ source đơn lẻ sau giao dịch. Với marker restore chưa hoàn tất, dùng recoverFullRestoreV160() theo hướng dẫn nền, không xóa marker để bỏ qua kiểm tra.

Phiên bản tiếp theo **đề xuất V1.7.1 — Delivery Diagnostics & Stabilization**: tăng chẩn đoán kênh gửi và xử lý phản hồi UAT. Chưa chốt/chưa xây dựng. Khi nâng cấp tiếp, gửi ZIP V1.7.0 này để giữ đúng nền.
