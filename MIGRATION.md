# Migration Storvex V1.6.0

Hướng dẫn hiện hành: mục **Nâng cấp** trong README.md. Các UPGRADE-V1.x.md cũ là lịch sử.

1. Sao lưu spreadsheet/Drive và deployment hiện tại; ngừng ghi trong cửa sổ nâng cấp.
2. Giữ SPREADSHEET_ID, DRIVE_FOLDER_ID, GAS_SECRET và SESSION_SECRET hiện có.
3. Thay toàn bộ Code.gs bằng google-apps-script/Code.gs đã tổng hợp. Không thêm module nguồn cạnh Code.gs.
4. Chủ sở hữu chạy `setupStorvexV160()`. Migration sao lưu spreadsheet trước, tạo schema còn thiếu, chạy lại an toàn. Không reset dữ liệu.
5. Hoặc dùng toàn bộ TXT migration gửi riêng thay Code.gs, rồi chạy `runStorvexV160Migration()`. Chỉ chọn một cách chép.
6. Cập nhật Apps Script deployment thành phiên bản mới, deploy frontend/API, đăng nhập lại và đối chiếu số liệu/quyền.

Chỉ khi cài mới trên spreadsheet trống: chạy `setupStorvex()` trước, rồi `setupStorvexV160()`. Không dùng setup baseline để đặt lại hệ thống đang vận hành.

Google thật: LIVE-UAT.md. Không hạ source đơn lẻ sau khi đã ghi dữ liệu; xem rollback trong README.md. Đây là Apps Script, không phải SQL.
