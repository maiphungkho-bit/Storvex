# Các điểm cần biết khi bảo trì V1.6.0

1. `api/index.js` là cổng công khai. Cookie chỉ chứa token ngẫu nhiên có MAC; Apps Script lưu digest và epoch. Client không nhận GAS_SECRET/SESSION_SECRET. HMAC nội bộ gắn payload, timestamp và request ID.
2. `Security.gs`/`security-core.js` lấy user thật từ phiên, kiểm tra canonical object, quyền/kho và scope. `project` lọc và che dữ liệu trước khi đưa ra client; UI hints không thay authorization server.
3. `Partitions.gs`: snapshot mới lưu các trường vào SnapshotPartsV16, sau đó ghi manifest StateV1 PENDING → COMMITTED. Phần chưa commit không được đọc. Legacy cell/chunks vẫn được đọc. Không tự xóa snapshot cũ hoặc lịch sử.
4. `StateTransport.gs`: state lớn được chia phần có checksum, session/policy fingerprint, snapshot bất biến và hạn tải. Native cache tăng tốc; eviction có thể đọc lại snapshot và re-project. Đổi quyền/ủy quyền hết hạn làm transfer không còn hợp lệ.
5. `Queries.gs`: filter/paging sau projection; revision ngăn ghép trang của dữ liệu khác nhau. View/dashboard lưu theo user với version conflict.
6. `commercial-core.js`: fulfillment event lưu net/cost bất biến; ship phân bổ bằng tổng nguyên VND, phần dư nhận hết ở lần cuối; payment, refund, return, expense có ngày riêng. Báo cáo chốt theo ngày Việt Nam.
7. `OperationApproval.gs`: kế hoạch thao tác và hash gắn dữ liệu/giá trị/rule. Execution dùng ID kế hoạch làm request ID nghiệp vụ; audit snapshot là bằng chứng commit khi response/nhật ký phụ bị gián đoạn. Không ghi lại tồn khi retry.
8. `FullBackup.gs`: manifest tham chiếu các file thành phần có hash, cùng binary copies. Restore kiểm tra trước, pre-backup, rollback metadata/security/snapshot nếu lỗi; không hồi sinh session. Lỗi rollback để marker khóa và có entry point phục hồi của Script owner.
9. Audit bảo mật không bị xóa khi restore hay dọn lịch sử quét. Backup retention trash cả thư mục component của backup V16 đã hết hạn, metadata vẫn cho biết bản đó hết hạn.
10. `scripts/build.mjs` xác định thứ tự gộp Code.gs và bundle. Sửa module nguồn, chạy build; không dán component cạnh Code.gs đã tổng hợp.

Giới hạn môi trường thật (quota Google, Drive/Sheets latency, Vercel timeout, camera/printer) phải đo riêng theo LIVE-UAT.md. Các test tải trong bộ source dùng VM/in-memory, không phải chứng nhận hiệu năng dịch vụ bên ngoài.
