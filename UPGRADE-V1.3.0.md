# Storvex V1.3.0 — Multi-Warehouse Management
Ngày bàn giao: 28/12/2026. Baseline: chính xác Full Source V1.2.0 đã bàn giao. Bản staging/UAT, chưa deploy Production.

## Nâng cấp
1. Tạo bản sao Google Sheet và Drive, giữ source/deployment V1.2.0. Hoàn tất hoặc hủy đợt kiểm kê V1.2 đang mở **trước** khi nâng cấp. Không xóa các dòng StateV1 hoặc Sheet metadata.
2. Trên Apps Script của bản sao, thay toàn bộ Code.gs bằng file tổng hợp `google-apps-script/Code.gs`. Không dán thêm các file thành phần Server.gs, Storage.gs, Barcode.gs, Warehouse.gs hoặc core. Giữ GAS_SECRET và các ID đúng môi trường. Không đổi secret/password.
3. Chạy `setupWarehouseV13` trong Apps Script (chủ sở hữu). Hàm tạo backup JSON checksum trước migration, bổ sung thư mục Drive, gán chứng từ/ledger cũ vào kho WH-001 và vị trí DEFAULT, kiểm tra từng SKU trước/sau và commit một snapshot. Lần hai trả ALREADY_APPLIED. Nếu cấp quyền Drive lỗi, xử lý quyền; không sửa marker thủ công. Login V1.3 cũng tự chạy signed warehouse.setup nếu chưa migrate.
4. Deploy Apps Script: Manage deployments → Edit → New version → Deploy. Giữ URL /exec nếu cùng deployment. Kiểm tra trigger scheduledStorageV11 giữ nguyên.
5. Push nội dung gốc ZIP lên GitHub/branch Vercel; npm ci, npm run build. Vercel Node 22.x (package.json); build local đã thực hiện Node 24.24.0. Cấu hình hiện hành vẫn gồm STORVEX_MODE=live, GAS_URL, GAS_SECRET, SESSION_SECRET, ADMIN_PASSWORD. Không giảm yêu cầu bảo mật.
6. API /api/index?action=status phải trả version 1.3.0, mode live, configured true. Đăng nhập và kiểm tra WH-001 giữ đúng tồn, giá trị, mã hàng và lịch sử. UAT trước khi áp dụng Production.
7. Rollback: dùng bản sao Sheet/Drive + source V1.2 trước migration. Không deploy V1.2 trực tiếp trên database đã có giao dịch V1.3: code cũ không hiểu chiều kho/vị trí, có thể tính sai tồn. Restore V1.3 từ backup V1.2 bị chặn; restore qua đợt chuyển đang mở cũng bị chặn. Không có khôi phục toàn bộ media binary/extension từ V1.1; giữ bản sao độc lập.

## Database & Google Drive
Thiết kế thực tế giữ duy nhất nguồn dữ liệu kho StateV1. Không tạo 9 Sheet chứa dữ liệu tồn/chuyển kho độc lập như thiết kế logic dự kiến, tránh commit nhiều bảng gây lệch. Schema warehouseSchema=13 chứa warehouses, locations, warehouseLimits, transfers (items, events, số nhận/hoàn/thất thoát, giá vốn), warehouseMigration; documents/ledger bổ sung warehouseId/locationId. Tồn theo vị trí/kho và hàng đang chuyển được tổng hợp từ ledger + transfer items. Các Sheet Barcode V1.2 và Media/Backup V1.1 giữ nguyên. Migration tự động trên Google Sheets, không yêu cầu tạo Sheet thủ công. Drive bổ sung Media/Warehouses, Media/Transfer Documents, Media/Location Labels, Exports/Warehouse Reports, Exports/Transfer Reports, Backups/Pre-Migration (dùng lại nếu có). Backup V1.3 chứa snapshot và metadata Barcode; file binary lưu nguyên ID.

## Nghiệp vụ
- Menu Quản lý đa kho: tổng quan, danh mục kho, vị trí phân cấp, chuyển kho, định mức, báo cáo. Tạo kho mới tự có DEFAULT. Không ngừng kho nếu mặc định/còn tồn/phiếu nháp/chuyển đang mở. Vị trí có mã theo kho, không vòng lặp; DEFAULT không ngừng.
- Sidebar chọn kho/vị trí làm việc, ghi nhớ trình duyệt. Phiếu nhập/xuất chọn kho và một vị trí cho toàn phiếu trên UI; server hỗ trợ locationId theo từng dòng. Chỉ post mới thay đổi tồn. Kiểm tra tồn đúng vị trí, không mượn tồn kho khác. Sau migration ledger cũ không replay toàn bộ; giao dịch mới append ledger, bảo toàn ID và giá vốn cũ. Hủy phiếu thường tạo chứng từ đảo; không hủy trực tiếp phiếu chuyển/kiểm kê.
- Chuyển kho: tạo nháp 1–50 SKU, xác nhận, xuất chuyển, nhận một phần/toàn bộ. Cùng kho khác vị trí dùng cùng quy trình. Khi xuất, giảm nguồn; khi nhận, tăng đích, giảm hàng đang chuyển. Chi phí được lấy theo bình quân vị trí nguồn và phân bổ lũy kế để không làm tròn lệch tổng. Hủy chỉ trước xuất. Có ghi chú chênh lệch, hoàn toàn bộ lượng còn lại hoặc xác nhận thất thoát lượng còn lại; không tự xóa. Nhận vượt số đang chuyển bị chặn. Không giữ chỗ khi xác nhận; kiểm lại tồn ở thời điểm xuất. Thao tác thất thoát yêu cầu lý do và cần quy trình duyệt nội bộ phù hợp.
- Barcode: quét theo phạm vi kho/vị trí hiện tại; nhận diện token SVWH:/SVLOC: từ QR, thông báo kho/vị trí để người dùng chọn. QR kho/vị trí sinh PNG. Giỏ quét cục bộ phân tách theo phạm vi. Kiểm kê theo một vị trí được chọn (mặc định DEFAULT), không tự điều chỉnh toàn kho nhiều vị trí; kiểm từng vị trí để phủ toàn kho.
- Tài liệu & sao lưu: upload ảnh/chứng từ theo kho hoặc phiếu chuyển kho, file <=2 MB. Báo cáo tồn chi tiết theo kho/vị trí, Excel chuyển kho, PDF tồn và lưu Drive (<=2 MB). Các màn hình nhập/xuất/tồn/thẻ kho/báo cáo cũ lọc theo kho làm việc.
- Định mức min/max theo kho; màn hình định mức hiển thị thiếu/vượt. Tổng quan có số tồn, SKU, giá trị, đang chuyển; không đưa hàng đang chuyển vào tồn khả dụng.

## UAT bắt buộc
- Đối chiếu tất cả SKU, giá trị, document IDs, Barcode/QR, ảnh và bản sao lưu trước/sau; chạy migration hai lần.
- Kho A có 120, B có 0, chuyển 40; A còn 80, transit 40; B nhận 25 → A 80, B 25, transit 15; nhận đủ → A 80, B 40, transit 0, tổng 120. Thử nguồn không đủ, nhận thừa, cùng kho khác vị trí, hoàn chuyển, thất thoát và timeout retry.
- Tạo nhiều vị trí, nhập/xuất, chuyển vị trí, kiểm kê theo vị trí, khóa kho/ngừng vị trí còn hàng.
- PC/mobile: điều hướng, QR/camera/HID, tệp Drive, Excel/PDF, login, lịch backup, kiểm thử hồi quy đầy đủ.
- Kiểm tra quota Sheets và thời gian GAS thực tế với tải lớn; 20k tổ hợp chỉ kiểm trong bộ nhớ. Giới hạn snapshot 3 triệu ký tự từ V1.2 còn tồn tại; khối lượng 20k ledger thật có thể vượt, cần phân vùng/database khác trước khi đưa quy mô đó vào production.
- Kiểm tra báo cáo giá vốn với kế toán: tính theo vị trí, giá trị unknown từ dữ liệu legacy tiếp tục unknown; không dùng giá bán.

## Giới hạn / chưa đạt toàn bộ AC
- Chưa UAT Google Live, thiết bị camera/HID, in QR, responsive vật lý. Không có cam kết 20 kho/20k bản ghi persisted trên GAS. Node 22 Vercel chưa chạy thực tế.
- Giao diện vị trí dùng danh sách phân cấp cha/con, chưa có sơ đồ kệ trực quan; chọn vị trí chung một phiếu. QR nhận diện vị trí nhưng chưa tự chuyển danh sách chọn phiếu.
- Kiểm kê từng vị trí, không có wizard toàn kho nhiều vị trí; không có phân quyền nhiều người dùng. Mỗi sản phẩm một dòng/phiếu.
- Dashboard so sánh tồn/giá trị/SKU; chưa có báo cáo chậm luân chuyển riêng từng kho dạng biểu đồ hoặc bộ lọc kỳ riêng cho chuyển kho. Cảnh báo trạng thái trên danh sách chuyển, chưa có thông báo quá hạn tự động. Báo cáo mới hiển thị 200 dòng đầu (lọc), Excel xuất dữ liệu phù hợp. PDF báo cáo chưa được UAT.
- Cần nhận đủ hoặc xử lý toàn bộ phần còn lại bằng hoàn chuyển/thất thoát. Không hỗ trợ phân bổ giữ chỗ riêng hay phê duyệt đa vai trò. Chênh lệch thừa bị chặn, cần xác minh rồi lập chứng từ phù hợp.
- Chưa sửa toàn diện hạn chế V1.1/V1.2 (media restore, camera UAT, dọn history vật lý, lookup ảnh). Không coi là hoàn thành chỉ vì build PASS.
