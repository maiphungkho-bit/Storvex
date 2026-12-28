# Storvex V1.2.0 — Barcode & QR Management
Ngày bàn giao: 28/12/2026. Baseline: ZIP V1.1.0 Document & Backup Management (1) do Boss cung cấp.

## 1. Chuẩn bị và nâng cấp
**Không deploy đè Production trước khi UAT.** Tạo một bản sao Sheet và thư mục Drive để test. Giữ nguyên deployment/commit V1.1.0 và backup toàn bộ dữ liệu. Không xóa StateV1, JournalV1, MediaV11 hoặc các sheet khác.
1. Mở Apps Script gắn với bản sao Sheet. Thay toàn bộ nội dung Code.gs bằng file tổng hợp `google-apps-script/Code.gs` trong ZIP. Không dán thêm Server.gs, Storage.gs, Barcode.gs hoặc barcode-core.js (đã được tổng hợp).
2. Giữ GAS_SECRET, SPREADSHEET_ID, DRIVE_FOLDER_ID đúng với môi trường đang dùng. Ở staging, chỉ đổi ID để trỏ bản sao, không trỏ Production.
3. Chạy `setupBarcodeV12` một lần trong Apps Script bằng tài khoản chủ sở hữu. Cấp quyền Sheets/Drive nếu được hỏi. Lần đầu tạo JSON checksum trong Backups/Pre-Migration, rồi tạo 9 Sheet nghiệp vụ và 1 Sheet marker. Chạy lại trả ALREADY_APPLIED. Nếu chưa cấu hình V1.1 storage, chạy setupStorageV11 trước. Không chạy applyMigration V0.1→V1.0 nếu đã dùng V1.1.
4. Apps Script Deploy → Manage deployments → Edit → New version → Deploy (giữ URL /exec nếu cập nhật cùng deployment). Nếu tạo URL mới, chỉ cập nhật GAS_URL tương ứng. V1.1 scheduler vẫn giữ nguyên; kiểm tra trigger scheduledStorageV11.
5. Push **nội dung thư mục gốc ZIP** lên cùng GitHub repository/branch mà Vercel đang deploy. npm ci, npm run build; Vercel Node 22 theo package.json. Kiểm tra Vercel deploy đúng commit.
6. Không thay đổi cấu hình Vercel hiện hành: STORVEX_MODE=live, GAS_URL /exec, GAS_SECRET >=32 ký tự, SESSION_SECRET >=32 và khác GAS_SECRET, ADMIN_PASSWORD >=16. Không đưa secret vào source hoặc ảnh chụp. Kiểm tra các biến đã áp dụng Production. Nếu thay đổi biến, redeploy.
7. Mở /api/index?action=status: mode live, configured true, version 1.2.0. Nếu configured false, kiểm tra biến môi trường và deployment; không chạy lại migration chỉ vì lỗi này. Đăng nhập, vào Barcode & QR; signed RPC sẽ tự gọi migration nếu chưa chạy bước 3. Nếu migration lỗi do Drive, không sửa tay schema/marker; kiểm tra quyền rồi chạy lại.
8. Thực hiện UAT bên dưới. Sau khi đạt mới áp dụng trên Production với backup độc lập.

## 2. Sheet và Drive
- `product_barcodes`: nhiều mã/sản phẩm, mã chính, chuẩn, đơn vị, trạng thái; `barcode_sequences`: cấp số Code128 nội bộ theo khóa; `stocktake_sessions`: đợt; `stocktake_items`: kết quả đếm; `stocktake_adjustments`: chứng từ điều chỉnh; `scan_history`: sự kiện theo lô tới 100; `label_templates`: kích thước, font, logo; `label_print_jobs`: PDF/logo; `scanner_settings`: cấu hình thiết bị; `barcode_migrations`: marker và file backup. Mỗi dòng chứa JSON, không có Base64 ảnh.
- Drive chỉ bổ sung Media/Labels, Media/Branding, Exports/Barcode Labels, Exports/Stocktaking Reports, Backups/Pre-Migration dưới DRIVE_FOLDER_ID.
- Snapshot kho vẫn ở StateV1. Dữ liệu <=35.000 ký tự dùng dạng cũ. Dữ liệu lớn chia thành chuỗi có tiền tố trong các cột cùng dòng, cột JSON ghi CHUNKS:n; commit sau flush. Giới hạn 3 triệu ký tự (Google/Vercel có thể thấp hơn tùy bytes/quota). V1.1 **không đọc được snapshot CHUNKS**, tránh rollback bằng cách deploy code cũ trực tiếp sau khi phát sinh snapshot lớn; dùng bản sao trước migration hoặc xuất snapshot về định dạng phù hợp do admin thực hiện. Không sửa/xóa các dòng snapshot được kiểm kê tham chiếu.
- Backup V1.2 thêm metadata các Sheet Barcode. Restore cũ chỉ phục hồi nghiệp vụ kho, không tự phục hồi media/metadata Barcode; có guard đối với đợt đang mở hoặc mốc đã điều chỉnh. Backup trước migration bao gồm snapshot, media metadata, cấu hình, lịch sử backup/restore và bảng mở rộng đã có. File binary trên Drive không được sao chép tự động.

## 3. Hướng dẫn thao tác
- Barcode & QR → Quản lý mã: chọn sản phẩm, đơn vị, chuẩn; gán mã nhà sản xuất hoặc sinh Code128/QR nội bộ. EAN/UPC phải đúng check digit; không tự cấp GTIN chính thức. Mã cũ trong product.barcode tiếp tục tra cứu; cập nhật mã cũ từ form sản phẩm. Excel: header SKU, barcode, type, unit_id; định dạng cột barcode TEXT, tối đa 200 dòng. Import tuần tự, lỗi giữa chừng giữ các dòng đã lưu.
- Quét: nhập tay, Enter/Tab từ máy HID hoặc camera (HTTPS, cấp quyền; flash/rung tùy thiết bị). Chọn nghiệp vụ, quét vào giỏ, chỉnh số lượng, chuyển vào phiếu nháp. Quy đổi về đơn vị cơ sở; chỉ post phiếu mới thay đổi tồn. Giới hạn 50 SKU/phiếu theo nghiệp vụ cũ. Local draft và hàng đợi history thuộc trình duyệt; không dùng thiết bị dùng chung nếu dữ liệu nhạy cảm.
- Kiểm kê: tạo đợt trên snapshot đã commit, kiểm tất cả sản phẩm trong phạm vi. 0 phải ghi rõ, không mặc định hàng chưa kiểm là 0. Nếu ledger thay đổi sau đếm, phải đếm lại; nếu có biến động lúc đếm hãy chốt lại thực tế trước lưu. Xác nhận dùng revision và khóa backend, tạo phiếu IN/OUT theo chênh lệch, commit một snapshot. Không lặp điều chỉnh khi retry. Hủy đợt chưa xác nhận không thay đổi tồn. Giá vốn điều chỉnh tăng lấy bình quân hiện có hoặc giá sản phẩm nếu chưa có bình quân; xác nhận phù hợp chính sách kế toán trước UAT.
- In tem: chọn mã, mẫu, kích thước, tên/SKU/giá, font và logo PNG/JPEG tối đa 200 KB (Drive). Tải ảnh mã, xem trước, thêm lô thủ công hoặc lấy số lượng phiếu nhập, tạo PDF A4 tối đa 500 tem; PDF Drive tối đa 2 MB. In tỷ lệ 100%, test đọc mã thật. Máy in nhiệt qua trình điều khiển PDF mở ngoài app, chưa hỗ trợ giao thức máy in trực tiếp. Xuất CSV kiểm kê hoặc lưu PDF báo cáo lên Drive.
- Settings: âm thanh, rung, liên tục, chống quét lặp 250–5000ms. Camera cần đưa mã ra khỏi khung rồi quét lại; thao tác HID/nhập tay có thể lặp theo chủ đích.

## 4. UAT bắt buộc
- [ ] Backup và migration lặp lần hai; không mất record/số tồn/hình ảnh V1.1.
- [ ] Thử mã nhà sản xuất EAN/UPC, QR, Code128; leading zero, mã trùng, mã chưa đăng ký, quy cách.
- [ ] iPhone Safari, Android Chrome, PC Chrome/Edge thực tế: camera, đổi camera, flash, quyền bị từ chối, HID Enter/Tab, 100 lượt quét, giỏ nháp sau reload.
- [ ] Kiểm tra xuất vượt tồn (backend post chặn), timeout/retry không post hoặc điều chỉnh trùng.
- [ ] Kiểm kê đầy đủ, chưa kiểm, 0, số tồn thay đổi, giá vốn, hủy, xác nhận 2 lần.
- [ ] Mẫu tem/ảnh mã/PDF/logo; in 500 tem, kiểm tra kích thước mm và quét lại trên giấy.
- [ ] PDF/ảnh logo trên đúng Drive, quyền không công khai; backup và hồi quy V1.1.
- [ ] 5.000 sản phẩm trên bản sao GAS thật, đo tốc độ/cache, thời gian round trip, băng thông, quota Sheets, snapshot lớn.
- [ ] Kiểm thử responsive PC/mobile, không có lỗi console, đăng nhập vẫn đúng cấu hình.

## 5. Giới hạn chưa đạt toàn bộ AC
- Không có môi trường Google live, máy quét vật lý, camera/driver in để xác minh. Chromium cục bộ thiếu executable thực; DOM smoke dùng jsdom. PDF test dùng ảnh fixture thật và jsPDF để kiểm trang/số tem, không xác thực mã sau in. Cần UAT thiết bị thật; chưa cam kết hiệu năng thực tế.
- Quản lý mã có tạo/sửa/ẩn, mã chính và Excel; không có xóa cứng. Sinh hàng loạt tuần tự. Lịch sử hiển thị 90 ngày gần nhất, tối đa 200 batch/500 sự kiện; chưa tự dọn vật lý sau 90 ngày. UI bảng giới hạn 200 kết quả, lọc để tìm tiếp.
- Lookup hiển thị tên/SKU/đơn vị/tồn/giá bán; chưa nhúng ảnh sản phẩm và lịch sử giao dịch vào kết quả quét. Scanner settings chưa có bộ lọc chuẩn nhận diện tùy người dùng hoặc số lượng mặc định ngoài quy cách. Mẫu tem dạng cấu hình, không kéo-thả tự do. Demo chỉ cho quét/nháp trên dữ liệu sẵn có; ghi mã/kiểm kê/in lưu Drive cần Live.
- Không tự phục hồi extension Barcode hoặc file media trong Restore V1.1; tính năng restore cũ được bảo vệ để không phá kết quả kiểm kê. Không có phân quyền nhiều vai trò ngoài admin hiện hành. Không hạ chuẩn xác thực.
- Giới hạn 3M ký tự snapshot, không thay thế database giao dịch chuyên dụng; giới hạn runtime/khối lượng Google Sheets vẫn cần đo thực tế. Không tuyên bố 5.000 sản phẩm Live đạt chỉ dựa trên test mô phỏng.
