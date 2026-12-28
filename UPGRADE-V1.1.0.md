# Storvex V1.1.0 — Document & Backup Management

## Trạng thái
Bản triển khai một phần, chưa đạt đủ 18 hạng mục. Không dùng production trước UAT. Không có thao tác trực tiếp lên Sheet/Drive của người dùng.

## Cập nhật
1. Sao chép Google Sheet và thư mục Drive để thử nghiệm; giữ bản V1.0.0 và deployment cũ.
2. Trong Apps Script của bản thử nghiệm, thay Code.gs bằng file tổng hợp `google-apps-script/Code.gs`. Không dán thêm Server.gs hoặc Storage.gs vào cùng project vì sẽ trùng hàm. Giữ GAS_SECRET, SPREADSHEET_ID và DRIVE_FOLDER_ID trỏ đúng môi trường thử nghiệm.
3. Chạy `setupStorageV11` bằng tài khoản chủ sở hữu; cấp quyền Sheets và Drive. Hàm tạo bản sao JSON trước migration, tạo các tab MediaV11, BackupV11, StorageSettingsV11, RestoreV11, MigrationV11 và thư mục con. Không xóa StateV1/JournalV1. Không chạy lại migration V0.1 nếu đã dùng V1.0.
4. Chạy `installStorageTriggerV11` một lần để tạo trigger mỗi giờ. Backup mặc định sau 02:00 giờ VN, không cam kết đúng phút; lịch tuần vào thứ Hai, tháng vào ngày 1. Retention chỉ áp dụng backup tự động; bản ghi lịch sử vẫn còn sau khi file bị đưa vào thùng rác.
5. Deploy Apps Script phiên bản mới, cập nhật GAS_URL nếu URL đổi. Giữ các biến Vercel hiện có. Push source, chạy npm ci và npm run build trong môi trường có registry. Mở app Live, đăng nhập, chọn Tài liệu & sao lưu.
6. UAT: tạo sản phẩm/phiếu, upload JPEG/PNG/WebP/PDF <=2 MB, tải file, đổi tên, ẩn/khôi phục, backup, preview restore, kiểm tra tồn, trigger, quyền truy cập và giao diện mobile. Chỉ chuyển production khi đạt.

## Giới hạn
- Metadata lưu riêng, không nhúng Base64 vào StateV1. File Drive không được công khai bởi app. Quyền kế thừa của thư mục do chủ sở hữu kiểm soát.
- Restore chỉ phục hồi snapshot nghiệp vụ kho; không phục hồi media/settings. Backup JSON chứa metadata nhưng không sao chép binary. Không có rollback tự động hoàn chỉnh; có pre-restore backup. Các phiếu/sản phẩm bị loại khi restore có thể để lại liên kết media mồ côi, dùng integrity để phát hiện.
- Chưa có thumbnail/lazy loading, PDF inline, ảnh đại diện/sắp xếp/thay thế nguyên tử, phân quyền nhiều vai trò, backup binary, giao diện demo storage, quản lý lịch sử restore đầy đủ. File ẩn logic, không xóa vật lý. Đổi tên chỉ metadata. Tìm kiếm theo tên/ID.
- Giới hạn snapshot 35.000 ký tự từ V1.0 vẫn tồn tại. Không bảo đảm restore thành công nếu audit tăng vượt giới hạn. Giới hạn 2 MB/file, chưa có upload resumable.
- Không kiểm thử live Google hoặc trình duyệt; npm ci không tải được dependencies. Bundle cũ được giữ và cập nhật chuỗi phiên bản; module storage.js độc lập. Cần build lại trước production.
