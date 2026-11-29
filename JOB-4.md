# Job 4 — Bản tích hợp trên `main`

Bản hiện tại ghép giao diện Khám phá, lộ trình và Môn học của Hải với thiết kế danh bạ và hồ sơ của DetsuGod. Thành viên đã clone repo có thể chạy `git switch main` rồi `git pull --ff-only` trên cây làm việc sạch. Mở `index.html` bằng Live Server từ thư mục gốc.

## Những gì đã thay đổi

| Phần | Phiên bản hiện tại |
|---|---|
| Khám phá | Thẻ chủ đề có pop-up Scholar và **Xem lộ trình**. Sơ đồ xổ xuống dùng để xem nhanh, tự co chiều cao trên mobile. Mở **Chi tiết** để đọc mô tả từng nút và xem môn gợi ý. |
| Bộ lọc | Mặc định chọn một nhóm. Bật **Chọn nhiều nhóm** khi cần. Kết quả ưu tiên hồ sơ có nhiều trường nghiên cứu đã điền, rồi xếp tên chủ đề A–Z trong cùng mức. Mỗi trang có tối đa 12 chủ đề. |
| Điều hướng | Menu có Khám phá, Môn học, Giảng viên và Về chúng tôi. Back/Forward khôi phục bộ lọc, trang kết quả, nội dung đang mở và vị trí cuộn của lượt xem trước. |
| Môn học và Về chúng tôi | Bổ sung danh mục 78 môn và trang giới thiệu nhóm. Mã môn trong chi tiết lộ trình dẫn đến học phần, học phần dẫn về đề tài liên quan. Hai trang dùng nền, viền và bo góc chung. Viền khung ở chế độ sáng rõ hơn. |
| Giảng viên | Danh bạ và hồ sơ dùng thiết kế của DetsuGod. Hồ sơ có các tab Tổng quan, Nghiên cứu và Chủ đề tùy nội dung hiện có. Danh bạ và hồ sơ nhúng cùng ảnh Scholar cho 14 giảng viên, gồm ảnh mới của thầy Nguyễn Tấn Cầm. Khi ảnh thiếu hoặc tải lỗi, trang hiện chữ cái đại diện. |

Đóng góp gốc nằm trong [PR #9 của Hải](https://github.com/liem-2006/ie104/pull/9), [PR #10 của Hải](https://github.com/liem-2006/ie104/pull/10) và [PR #11 của DetsuGod](https://github.com/liem-2006/ie104/pull/11).

## Dữ liệu

- **16 hồ sơ giảng viên.** Pop-up và tab Nghiên cứu dùng chung dữ liệu Scholar, ORCID và chỉ số có nguồn/ngày. `labs` lưu tên và URL nếu có. `photo` lưu URL ảnh nhúng và link hồ sơ nguồn. [lecturers.json](data/lecturers.json)
- **37 chủ đề, 234 mục kiến thức và 78 môn học.** Môn gợi ý có dạng `MÃ MÔN - Tên môn`, chẳng hạn `CS114 - Máy học`. [research-data.json](data/research-data.json) · [courses.json](data/courses.json)

Để tự kiểm tra, lọc một nhóm, mở lộ trình, vào **Chi tiết** rồi bấm Back. Sau đó thử mở một môn từ lộ trình và so pop-up Scholar với tab **Nghiên cứu** của cùng giảng viên. [Lịch sử tích hợp và kết quả kiểm thử](idea/ke-hoach-tich-hop-sua-loi.md#job-4--đồng-bộ-ux-và-khôi-phục-trạng-thái-khi-quay-lại)
