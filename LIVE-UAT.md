# Kiểm thử Google Sheets/Drive và thiết bị thật — ghi riêng

Không thao tác dữ liệu/config sản xuất trong lần xây dựng source. Các mục sau **chưa chạy trên Google/thiết bị thật** và không được ghi PASS từ fixture.

| Nhóm kiểm tra | Cách xác minh cần thực hiện |
|---|---|
| Migration thật | Bản sao Sheet/Drive; backup nguyên spreadsheet trước ghi; chạy hai lần; đối chiếu SKU, lượng, giá trị, công nợ và ID |
| Partition/cache | Dataset thật vượt 3M; kiểm tra checksum/chunk, eviction, timeout và khôi phục phiên tải |
| Auth/quyền | Nhiều tài khoản/kho/role, URL/API/file/export, thay đổi quyền trong lúc thao tác, MFA và thu hồi |
| Đồng thời | 50 người dùng trên hosting/GAS thật, lock/timeout/quota; ghi nhận lỗi và thời gian thực tế |
| Audit/quyền lớn | 100k+ audit/activity và 1000+ grant trong Sheet thật; paging/UI latency |
| Business | Mua/bán/trả/hoàn/ship, partial, credit reservation, đối chiếu tồn/giá trị/công nợ/dòng tiền |
| Approval | Các cấp/any/all, hai tài khoản, mọi luồng ghi kho, chỉnh phiếu/giá trị/rule, retry sau mất mạng |
| Backup/restore | Binary/media/quyền private, checksum, toàn bộ bảng, rollback lỗi thật, recovery marker, đăng nhập lại |
| Thiết bị | Camera trước/sau/flash, camera POS, HID, in 500 tem, điện thoại thật và hai thiết bị đồng bộ |
| Hosting | Vercel Node22/env, GAS /exec đúng deployment, cold start và lỗi upstream |

Fixture/local browser đã kiểm tra code ở những luồng tương ứng; đó không phải chứng nhận Google Live hoặc SLA. Không cần gửi secret qua chat. Khi thực hiện UAT, dùng môi trường kiểm thử có quyền phù hợp.
