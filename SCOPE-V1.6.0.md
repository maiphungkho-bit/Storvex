# Ma trận source Storvex V1.6.0

Phạm vi đã hiện thực theo các nhóm V1.6.0 được nhắc lại trong hội thoại và các tồn đọng ghi trong source V1.5.0. Đây là ma trận bàn giao source, không tự nhận đã nghiệm thu toàn bộ điều kiện vận hành thật trong hội thoại cũ.

| # | Nhóm | Thực hiện trong source |
|---|---|---|
| 01 | User Management | Tạo/sửa, khóa/mở, password reset, bảo vệ super cuối cùng |
| 02 | Role Management | Nhiều role, role hệ thống được bảo vệ, role riêng |
| 03 | Permission Management | Cây chức năng, nhiều rule/ chức năng/ kho, default deny |
| 04 | Action Permission | Read/create/update/delete/post/cancel/approve/manage |
| 05 | Warehouse Permission | Trần kho theo user, thêm giới hạn theo grant; kiểm tra nguồn/đích |
| 06 | Data Permission | Own/assigned/department/team/all, lọc trước khi trả dữ liệu |
| 07 | Field Permission | Giá vốn, giá bán, liên hệ; không gửi trường bị che qua state/result |
| 08 | User Group | Nhóm và kế thừa role |
| 09 | Department | Phòng ban, phân công theo bộ phận |
| 10 | Authentication | Challenge một lần, cookie session, CSRF, login throttle |
| 11 | Password | Scrypt có salt, mật khẩu tạm, đổi/reset, thu hồi phiên |
| 12 | Two-factor | QR/TOTP, counter replay check, recovery một lần |
| 13 | Session | Thời hạn, danh sách, thu hồi, epoch |
| 14 | Device | Nhóm trình duyệt/IP đã băm, thu hồi các phiên cùng nhóm |
| 15 | Login History | Thành công/thất bại, phân trang theo quyền |
| 16 | Audit Trail | INTENT/APPLIED, before/after có che dữ liệu, bảo toàn lịch sử |
| 17 | Activity Log | Các lần đọc/ghi nghiệp vụ và quản trị |
| 18 | Approval Workflow | Nhiều cấp, tuần tự/song song, any/all, trả lại/bổ sung/thu hồi; thủ công và tự ghi kho |
| 19 | Delegation | Có thời hạn tối đa 31 ngày, giới hạn theo quyền/kho nguồn |
| 20 | Profile | Chỉ sửa trường cá nhân cho phép |
| 21 | Preferences | Theme, ghim PC/mobile, cấu hình theo tài khoản |
| 22 | Cross-device | Version conflict, tải lúc đăng nhập và polling khi rảnh |
| 23 | Navigation | PC ba tầng, mobile 4 ghim + Thêm, lọc menu/nút, chọn kho mobile |
| 24 | Access Control | API allowlist, HMAC nội bộ, origin/CSRF, canonical object authorization, filtered export/file |
| 25 | Migration/Performance | Backup-first, partition + legacy reader, bounded state, server paging, policy index, audit paging |

## Các tồn đọng V1.4/V1.5 đã xử lý trong bản này

| Nhóm | Thay đổi |
|---|---|
| Snapshot 3M / phân vùng | Immutable field partitions + manifest; committed marker; checksum; legacy đọc được |
| Response lớn / phân trang | State nhiều phần gắn session và quyền; query/report paging/revision, tải thêm |
| Giá vốn / công nợ lịch sử | Frozen fulfillment events, ngày Việt Nam, số đầu/cuối kỳ, không lấy tổng hiện tại cho kỳ cũ |
| Phí vận chuyển | Phân bổ đúng tổng VND, partial recognition, cash expense riêng |
| Giá vốn lẻ khi trả | Phân bổ dư đến lần trả cuối, không buộc chia hết đơn giá |
| Credit reservations | Giữ hạn mức cho đơn chưa giao, giải phóng khi hủy |
| Báo cáo | 14 góc nhìn, aging FIFO lượng, turnover, XYZ, lịch sử stockout, Holt/safety stock, so sánh kỳ |
| Report builder / dashboard | Cột, bộ lọc, sort, preset theo tài khoản, widget, biểu đồ cột/đường |
| Excel/PDF | Toàn bộ các trang cùng revision; PDF font tiếng Việt |
| Commercial/POS | Các màn hình riêng, barcode/SKU/HID/camera, đối tác/bảng giá, giao nhận/trả/thanh toán/hoàn |
| Mobile/PC UX | Tree ba tầng, ghim chức năng, chọn kho, card/data labels, thumbnail lazy, bulk, detail, swipe |
| Backup/restore | Data/security/config/binary; preview/pre-backup; rollback/recovery; revoke sessions; super-only full restore |
| Scan history | Cleanup có preview/token/backup; không xóa audit bảo mật; lưu lịch sử backup hết hạn |

LIVE-UAT.md là các kiểm thử môi trường thật, không phải danh sách tính năng chưa viết. Công việc V1.7.0 chưa bắt đầu.
