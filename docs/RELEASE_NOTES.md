# Ghi chú phát hành QIZZ

<!--
Quy ước viết ghi chú phát hành (hiển thị trực tiếp cho người dùng trong ứng dụng):
1. Mỗi phiên bản bắt buộc có một mục `## <version>` khớp với version trong `src-tauri/tauri.conf.json`.
2. Viết bằng tiếng Việt đơn giản, dễ hiểu cho người dùng phổ thông — chỉ mô tả tính năng mới, điểm cải thiện hoặc lỗi đã sửa nhìn thấy được khi sử dụng.
3. KHÔNG ghi log kỹ thuật, tên file, tên hàm, tên bảng dữ liệu, thuật ngữ code hay commit hash.
-->

## 0.1.16
- Căn thẳng lại các cột và nhãn trong biểu đồ độ bền trí nhớ FSRS ở trang Thống kê.
- Cải thiện thông báo cập nhật để chỉ hiển thị khi gói cài đặt đã sẵn sàng tải ngay lập tức.

## 0.1.15
- Thêm biểu đồ trực quan phân bố thẻ và độ bền trí nhớ FSRS ngay trong trang Thống kê học tập.
- Bỏ đường viền thừa trên các thẻ thống kê nền tối ở Trang tổng quan và Thống kê cho giao diện liền mạch hơn.

## 0.1.14
- Bỏ khung viền bo góc bên trong ảnh bìa mặc định để thẻ bộ đề trông sạch và gọn hơn.
- Hiển thị thêm tên tác giả ngay trên từng thẻ bộ đề.
- Thông báo bản cập nhật mới xuất hiện tức thời ngay khi có phiên bản mới, kèm nội dung thay đổi chỉ hiển thị gọn tại khung thông báo.

## 0.1.13
- Thêm ảnh bìa mặc định cho mọi bộ đề chưa có ảnh riêng để danh sách bộ đề đồng đều và dễ nhìn hơn.
- Căn chỉnh lại nút đấu PK ở chế độ xem danh sách ngang cho gọn gàng và dễ bấm hơn.
- Bỏ đường viền thừa trên khung thông báo cập nhật cho giao diện tinh gọn hơn.
- Sửa lỗi thanh đánh dấu mục đang chọn ở thanh bên bị kéo giãn thành hình elip khi đóng hoặc mở thanh bên.
- Sửa lỗi tiêu đề trang có dấu tiếng Việt bị cắt mép trên và dưới.

## 0.1.12
- Ẩn toàn bộ thanh cuộn thừa trong ứng dụng để giao diện gọn gàng và thoáng hơn, vẫn cuộn mượt bình thường bằng chuột hoặc bàn phím.

## 0.1.11
- Tính đầy đủ lượt làm bài cho các bộ đề trên mục Khám phá ngay sau khi bạn hoàn thành bài.
- Tính lượt làm bài cho từng người chơi khi kết thúc trận đấu PK.
- Đồng bộ số lượt làm bài chính xác hơn giữa thư viện cá nhân và mục Khám phá.
- Tự động hiển thị thông báo ngay trong ứng dụng khi có bản mới, kèm mô tả rõ các điểm thay đổi cho đến khi bạn cập nhật.

## 0.1.10
- Ẩn các bộ đề riêng tư cũ khỏi mục Khám phá để danh sách luôn chính xác.
- Căn chỉnh lại giao diện chọn chia đề cho gọn gàng hơn.
- Cải thiện độ ổn định khi đồng bộ dữ liệu.
