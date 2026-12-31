# Migration V1.7.0 → V1.8.0
- Yêu cầu nền V17 đã cấu hình; giữ Sheet và Drive, khóa, tài khoản, URL.
- Tạm dừng ghi và automation, tạo backup toàn bộ trước khi đổi code.
- Dán **một** bản đầy đủ: google-apps-script/Code.gs hoặc TXT V1.8.0. Không nạp đồng thời module .gs.
- Chạy setupStorvexV180() hoặc runStorvexV180Migration() nếu dùng TXT. Copy Sheet trước, replay ledger theo FEFO lịch sử (không bịa serial/NSX), khởi tạo advanced.schema=18, đối chiếu ledger/transit/reservations/serial, snapshot commit rồi đặt INVENTORY_SCHEMA_V18=18 và STORVEX_RELEASE=1.8.0.
- Không phát sinh giao dịch không có nguồn, không sửa giá vốn/số lượng ledger, không thêm bảng rời gây mất đồng bộ. Không cần SQL hay database mới. Không thêm env.
- Chạy lại an toàn: nếu snapshot advanced schema 18 đã có, không ghi thêm snapshot. Nếu migration thất bại: đừng ép property/schema, kiểm tra bản copy và execution log.
- Deploy Apps Script New version; cập nhật frontend/API thông qua repo/Preview; thực hiện checklist LIVE-UAT.md. Chưa tự deploy.
- Rollback và restore xem README. Sau khi có ghi V18, hạ source một mình là không an toàn.
