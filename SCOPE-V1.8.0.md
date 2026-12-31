# Storvex V1.8.0 — Phạm vi 25 hạng mục, 3 chế độ

Baseline ZIP V1.7.0 đúng SHA-256 như README. Các tính năng được triển khai trên ledger, không tạo kho demo thay cho kho thật. Mọi khẳng định kiểm thử là cục bộ/fixture, không phải UAT Google.

| # | Hạng mục | Hành vi triển khai & nơi kiểm chứng |
|---:|---|---|
| 1 | Warehouse Location Hierarchy | Kế thừa cây AREA/AISLE/RACK/LEVEL/BIN, bỏ cấp được, kiểm tra vòng lặp và kho; nút Quản lý cây vị trí. |
| 2 | Visual Warehouse Map | Lưới 6×4, tọa độ X/Y, lọc vị trí/hàng, chi tiết sức chứa; cấu hình và xem PC/mobile. |
| 3 | Location QR Code | Mã STORVEX:LOC, QR dataURL, in nhãn, kiểm tra mã bin khi pick/putaway, camera hoặc nhập tay. |
| 4 | Storage Capacity | Số lượng, kg, m³, category; kiểm khi nhập và sửa giới hạn; từ chối khối lượng chưa biết nếu có giới hạn. |
| 5 | Smart Putaway | Gợi ý bin hợp nhóm và đủ sức chứa; sắp theo độ phù hợp, kiểm lại khi commit. |
| 6 | Advanced Batch | Mã lô/NSX/HSD/nguồn, kiểm ngày, gắn tồn chưa phân loại, giữ nguyên receivedAt. |
| 7 | Serial Number Tracking | Một serial trên một đơn vị cơ sở, duy nhất xuyên lịch sử, theo dõi từ nhập đến trả/mất. |
| 8 | Inventory Traceability | Movement, tag, status, transit loss, chứng từ/đơn, tìm theo lô/serial; chuyển/trả theo nguồn. |
| 9 | FIFO / FEFO / LIFO | Đầu vào strategy theo kho, chọn bucket thực, có thể chọn lô cụ thể; giá vốn ledger giữ bình quân. |
| 10 | QC & Quarantine | QC đạt/cách ly/hỏng, PENDING khi chưa sẵn sàng; chỉ AVAILABLE chưa hết hạn được xuất thường. |
| 11 | Inventory Reservation | Giữ theo bucket, hạn, đơn bán tùy chọn, giải phóng/hủy/tiêu thụ, chuyển sang pick không giữ trùng. |
| 12 | Available-to-Promise | Physical, eligible, reserved, available, incoming PO, transit, SO chưa giữ, projected; ATP index một lượt. |
| 13 | Inventory Status | AVAILABLE/DAMAGED/QUARANTINE/PENDING là các phần rời, đổi phần chưa giữ; không trừ hai lần. |
| 14 | In-transit Inventory | Kế thừa transfer, theo dõi lot/serial đang chuyển, nhận từng phần/hoàn/mất; bảng chi tiết. |
| 15 | Unit Conversion | Dùng master units ratio cũ, đông cứng tỷ lệ chứng từ; nhập/xuất theo đơn vị và hiển thị quy đổi. |
| 16 | Receiving Workflow | Nhận PO theo đợt, QC, putaway đề xuất + QR, commit qua commercial.fulfill và workflow duyệt. |
| 17 | Picking Management | Pick list theo dòng/bin, giữ chỗ, scan bin + lô/serial + qty, không vượt lượng, bắt buộc đủ mới pack. |
| 18 | Packing Management | Phân kiện số lượng, tổng phải đúng, mã kiện và QR/in nhãn; ship sau pack. |
| 19 | Internal Location Transfer | Cặp xuất/nhập cùng snapshot, giữ nguyên source/serial/trạng thái/tuổi tồn/cost. |
| 20 | Advanced Stocktaking | Phiên theo bin/sản phẩm/lô/serial, nhãn chu kỳ/đột xuất, blind count, thêm bất ngờ, chốt delta, chống stale. |
| 21 | Inventory Aging | Tuổi theo receivedAt của bucket, giữ qua chuyển kho, giá trị phân bổ bình quân vị trí. |
| 22 | ABC/XYZ | Kế thừa thuật toán Analytics V15, lọc kho và hiển thị 30 ngày trong Advanced, xem chi tiết ở Analytics. |
| 23 | Inventory Turnover | Kế thừa COGS/tồn bình quân theo kho, hiển thị vòng quay/số ngày tồn, giữ việc lọc quyền giá. |
| 24 | Warehouse Utilization | Tổng vị trí dùng, sức chứa SL/kg/m³, bản đồ trạng thái, tỷ lệ sử dụng. |
| 25 | Reconciliation & Integrity | So sánh ledger/bucket theo kho/bin/product; validation serial duy nhất, origin dương, giữ chỗ không vượt tồn, transit khớp transfer; kiểm trước snapshot và restore. |

## Các quyết định tương thích và giới hạn
- Kho cũ Standard; metadata V17 sử dụng khi replay. Lịch sử không có mã lô/serial hoặc không thể xác định vật lý chỉ giữ thông tin có thật/được suy từ ledger, không gán serial giả.
- Mỗi đợt Professional xử lý một dòng PO/SO và một bin; tách đợt để xử lý nhiều bin hoặc nhiều trạng thái QC. Nhãn chu kỳ kiểm kê không phải lịch tự sinh phiên. Blind count ẩn expected trong phiên; quyền tồn ở màn khác không tự thu hồi.
- Bản đồ lưới cấu hình bằng tọa độ, không phải CAD/drag-and-drop. Gợi ý putaway theo sức chứa/nhóm hàng, không khóa dự trữ sức chứa, không tối ưu đường đi robot.
- Tất cả số lượng là số nguyên đơn vị cơ sở như V17. Serial tối đa 500/lần, kiểm kê tối đa 500 dòng/phiên. Giá vốn giữ bình quân; báo cáo tuổi lô ước tính giá trị phân bổ. FIFO lịch sử V17/FEFO là mô hình tái dựng, không khẳng định đã biết serial vật lý quá khứ.
- Kho Advanced/Professional chỉ xuất AVAILABLE chưa hết hạn ở luồng thông thường; điều chỉnh/đảo/di chuyển nội bộ/trả có quy tắc riêng. Nhập/xuất thủ công và POS vẫn là nghiệp vụ riêng. Không phá COGS, công nợ và workflow cũ.
- Giữ chỗ hết hạn tính tại thời điểm đọc/ghi; trạng thái EXPIRED được cập nhật snapshot khi có giao dịch tiếp theo. Không tự gửi/lập đơn/bật trigger.
- Quản lý nâng cao mặc định cần inventory/manage toàn phạm vi kho (tránh cấp quyền mới cho role cũ). Chính sách phê duyệt ghi sổ dùng estimate unknown bảo thủ và khóa theo revision.
- Hàng đang chuyển chỉ hiển thị chi tiết khi có quyền cả hai kho theo chính sách transfer kế thừa. Camera thực, thiết bị in, Sheets/Drive, quota và kênh gửi thật là LIVE-UAT riêng.

## V1.7.1 thiết yếu tích hợp
Chẩn đoán quota/trigger/dispatcher, theo dõi trạng thái, đếm Push provider accepted/expired; hoãn quota/quiet không hao retry, không đổi tác vụ đang dispatch hoặc đã hoàn tất, stale report requeue, retry request không phát sinh lại approval trước idempotency check, bảo vệ totalCost/unitCost và lot metadata, giảm tính lại reorder bằng index. Không đánh dấu gói V1.7.1 độc lập hoàn thành.
