# Job 4 — Thay đổi trên nhánh `job4-base`

Bản này tích hợp [PR #9 của Hải](https://github.com/liem-2006/ie104/pull/9), sau đó nhóm trưởng cập nhật dữ liệu và tinh chỉnh giao diện. Thành viên có thể lấy bản nền bằng `git clone --branch job4-base https://github.com/liem-2006/ie104.git` rồi chạy Live Server từ thư mục gốc. Nếu đã clone repo, hãy fetch và chuyển sang `job4-base`.

## Giao diện

| Phần | Từ PR của Hải | Nhóm trưởng chỉnh sau khi tích hợp |
|---|---|---|
| Khám phá chủ đề | Thẻ chủ đề mới, pop-up Scholar khi rê chuột hoặc nhấn **?** trên mobile, nút **Xem lộ trình** mở sơ đồ ngay dưới thẻ. | Giữ bộ lọc cho phép chọn nhiều nhóm. Ưu tiên chủ đề của giảng viên có nhiều trường nghiên cứu đã điền hơn, rồi xếp tên chủ đề A–Z trong cùng mức. Ô tìm kiếm có viền rõ hơn, các thẻ có khoảng cách và đường viền dễ phân biệt. |
| Lộ trình | Các nhánh mở sẵn, có thể kéo và thu phóng. | Thêm dòng hướng dẫn chọn ô kiến thức để xem mô tả. Môn gợi ý trong mô tả hiển thị kèm mã theo dữ liệu đã chuẩn hóa. |
| Giảng viên | Pop-up ở trang Khám phá dùng thông tin nghiên cứu của giảng viên. | Đồng bộ số liệu, liên kết và lab giữa pop-up và trang hồ sơ bằng bố cục hiện tại. Phần thiết kế lại danh bạ và hồ sơ theo InSecLab là công việc riêng của thành viên phụ trách. |
| Màu sắc | Giữ nhận diện theo nhóm chủ đề. | Đổi nền dark mode sang tông xanh đen theo ảnh Cổng thông tin UIT. Sau khi thử màu nhóm đậm hơn, nhóm trưởng chọn khôi phục màu nhóm trước đó ở cả hai chế độ. |

## Dữ liệu

- [`lecturers.json`](data/lecturers.json) có 16 hồ sơ. `research` chứa link Scholar, mã ORCID và bộ chỉ số gồm h-index, số công bố, số trích dẫn, nguồn và ngày ghi nhận. `labs` nằm ngang cấp với `research`, chứa tên và URL nếu có. Khi có bộ chỉ số mới, giao diện đọc số liệu, nguồn và ngày từ bộ đó. Ví dụ, hồ sơ Nguyễn Tấn Cầm hiển thị 66 công bố và 351 lượt trích dẫn theo dữ liệu ghi nhận ngày 28/11/2026.
- [`research-data.json`](data/research-data.json) giữ 37 chủ đề. Nhóm trưởng đối chiếu 187 mục trong `subjects` với danh mục môn UIT và chuẩn hóa 108 mục thành `MÃ MÔN - Tên môn`, ví dụ `CS114 - Máy học` và `DS317 - Khai phá dữ liệu trong doanh nghiệp`.
- Cách sắp xếp đếm năm trường có dữ liệu hợp lệ gồm Scholar, ORCID, h-index, số công bố và số trích dẫn. Sau khi lọc và sắp xếp, trang vẫn hiển thị tối đa 12 chủ đề mỗi trang.

Để xem các thay đổi, mở **Khám phá**, thử tìm tên giảng viên, xem pop-up, mở **Xem lộ trình** rồi chọn một ô kiến thức có môn gợi ý. Sau đó mở hồ sơ giảng viên để đối chiếu số liệu và thử chuyển sang giao diện tối.

## Bản ghép PR #10 và #11 để nhóm trưởng duyệt

Bản thử nằm trên nhánh local `review/job4-hai-detsu`. Phần dưới ghi tiếp lịch sử sau bản nền `job4-base`.

| Phần | Đóng góp của thành viên | Chỉnh sửa khi ghép |
|---|---|---|
| Trang chủ, menu, Về chúng tôi | Hải thêm ảnh UIT ở trang chủ, menu bốn mục và trang giới thiệu nhóm. | Chỉnh khoảng cách menu ở dưới 360px và tăng tương phản cho một số nhãn ở sáng/tối. |
| Khám phá, roadmap, Môn học | Hải chỉnh thẻ và màu cấp kiến thức, thêm danh mục 78 môn, bộ lọc và khung đọc, liên kết từ roadmap sang môn và từ môn về đề tài. | Khôi phục chọn nhiều nhóm và bấm node inline để xem mô tả. Cả ba chế độ xem môn gợi ý dùng chung cách kiểm tra mã và tạo liên kết. |
| Danh bạ và hồ sơ | DetsuGod thiết kế thẻ danh bạ, phần đầu hồ sơ, ba tab và ảnh thầy Nguyễn Tấn Cầm. | Tab Nghiên cứu lấy dữ liệu đã chuẩn hóa như pop-up Scholar, gồm chỉ số, nguồn/ngày, Scholar, ORCID và lab. Tab hỗ trợ phím mũi tên, Home và End. |

`data/lecturers.json` và `data/research-data.json` lấy từ `job4-base`, giữ đủ 16 hồ sơ, 37 chủ đề và 234 mục kiến thức. `data/courses.json` lấy từ PR Hải. Mọi mã gợi ý trong roadmap hiện có đều tra được trong danh mục. Mã ngoài danh mục hiển thị dưới dạng văn bản. Đường dẫn có mã sai hiển thị thông báo khi mở lần đầu và tải lại.

Mở thư mục worktree `review-job4-hai-detsu` bằng Live Server, hoặc chạy `python -m http.server 8924 --bind 127.0.0.1` từ thư mục đó khi cổng còn trống. Bản thử của đợt này tại [localhost](http://127.0.0.1:8924/). Từ Khám phá, mở lộ trình inline, bấm một node có môn gợi ý và mở môn. Từ danh bạ, mở hồ sơ Nguyễn Tấn Cầm, thử các tab và đối chiếu với pop-up Scholar.

[Xem ảnh đối chiếu](idea/minh-chung-giao-dien/job4-hai-detsu/) và [kết quả nghiệm thu tích hợp](idea/ke-hoach-tich-hop-sua-loi.md#bản-ghép-job-4--pr-10-và-11).


## Lần chỉnh UX sau bản tích hợp đầu tiên

- **Khám phá** trả sơ đồ xổ xuống về dạng xem nhanh của Hải. Bấm **Chi tiết** để đọc mô tả từng mục kiến thức hoặc xem môn gợi ý. Nút xem nhanh gọn hơn ở desktop và mobile. Chiều cao khung mobile thay đổi theo cây.
- **Lọc nhóm** mặc định chọn một nhóm. Bật **Chọn nhiều nhóm** để xem kết quả thuộc bất kỳ nhóm đã chọn. Khi tắt, nhóm được chọn gần nhất trong số các nhóm còn bật sẽ được giữ.
- **Back và Forward** khôi phục phiên xem trước, gồm bộ lọc, trang kết quả, sơ đồ đang mở và vị trí cuộn. Luồng sang đề tài, giảng viên hoặc môn học lưu phần trạng thái của từng trang.
- **Môn học và Về chúng tôi** dùng chung nền, viền và bo góc với phần còn lại. Về chúng tôi dùng xanh UIT ở avatar và nhãn. **Giảng viên** theo bố cục danh bạ và ba tab của DetsuGod, với dữ liệu nghiên cứu và lab từ bản nền.

Thử cuộn giữa trang Khám phá, mở một lộ trình, thu nhánh hoặc phóng to, vào **Chi tiết**, rồi bấm Back. Xem [ảnh khung mobile trước](idea/minh-chung-giao-dien/job4-ux/before-topics.png) và [sau chỉnh](idea/minh-chung-giao-dien/job4-ux/after-topics.png).
