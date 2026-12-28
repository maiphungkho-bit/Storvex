# Migration V0.1.0 → V1.0.0 (Google Apps Script, không có SQL)

Nguồn: Products và Movements của V0.1.0. Đích: StateV1 (snapshot JSON) và JournalV1. Không sửa hai tab cũ. Thực hiện trên chính Sheet cũ sau khi đã sao lưu nguyên Sheet/Drive, đóng băng thao tác ghi. Yêu cầu Drive folder private và `DRIVE_FOLDER_ID` trong Script Properties. `GAS_SECRET` giữ như cũ.

Thứ tự chạy từ Apps Script Editor sau khi thay toàn bộ Code.gs: `setupStorvex()` → `previewMigration()` → kiểm tra từng SKU before/after → `applyMigration()` → `previewMigration()` trả Already migrated → tạo version Web App mới → deploy source V1 trên Vercel.

Hàm `applyMigration` lưu JSON nguồn trước khi ghi, dừng nếu có lỗi đối chiếu. Idempotent: lần sau trả ALREADY_APPLIED. Tab Products/Movements giữ nguyên. V0 không có giá vốn, sản phẩm legacy được gắn `unknownCost`, báo cáo giá trị tồn hiển thị Chưa rõ. Không tự mặc định giá vốn 0. Không dùng báo cáo giá trị để quyết toán. Nếu dữ liệu vượt 35.000 ký tự JSON, migration dừng trước commit, cần chuyển database. Rollback bằng bản sao trước migration + source V0; backup các phiếu V1 phát sinh trước khi quay lại.
