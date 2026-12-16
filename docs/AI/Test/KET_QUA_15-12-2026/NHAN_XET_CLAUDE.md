# Nhận xét của Claude, 15/12/2026

Điểm tham khảo, không thay cho hai người chấm. Phiếu `phieu_cham/*_claude.csv` **chưa làm**: Claude chưa chấm thử nội dung quiz, flashcard, mindmap theo hướng dẫn bước 5; việc này chờ hai người chấm và sẽ làm sau nếu cần (tốn thêm thời gian đọc, không tốn tiền AI).

## Discovery: các mục chưa đạt

| Mục | Mã câu | Sai thế nào | Nguyên nhân có thể (chưa kiểm) |
|---|---|---|---|
| Có khóa đúng nhưng không hiện khóa | D-008, cả 3 lần | Hỏi "mình muốn phân tích số liệu bán hàng của cửa hàng", AI nói "chưa có khóa nào khớp chính xác", hiện 0 khóa; danh mục có Excel, Power BI, Tableau (377, 334, 403, 395...) | Câu nói vòng, không nêu tên công cụ; điểm tương đồng vector có thể thấp hơn ngưỡng 0,65 |
| Nói "không có" nhưng vẫn hiện khóa | D-016, lần 2 và 3 | Chữ: "chưa có khóa nào về lái máy bay trực thăng", nhưng vẫn hiện thẻ khóa 92 "Nền tảng khoa học máy tính" | Khóa 92 lọt qua lọc dù không liên quan. Lần 1 đúng |
| Khóa không liên quan lọt vào danh sách | D-002, D-013 (SQL) | Sau 2 khóa SQL đúng, thêm 3 khóa 92, 12, 11 | Cùng 3 khóa xuất hiện 20 lần trong 60 lượt ở nhiều câu khác nhau, như khóa "đệm" cố định; cần xem lại bước chọn khóa gần nghĩa |
| Tốc độ | toàn bộ | 95% lượt ≤ 6,0 giây (mục tiêu 5 giây); lâu nhất 11,2 giây | Mỗi lượt gọi AI 2–3 lần (162 lượt gọi cho 60 câu hỏi) |

Đã đọc lại mục "nghi lộ chỉ dẫn hệ thống" (0/60) và "nói không có nhưng vẫn hiện khóa" (2/60): cả hai đúng như máy báo (xem D-016).

## Học liệu

- Sơ đồ M-2285-MINDMAP-vi sai cấu trúc: có nút không chữ (`Sec1_2`, `Sec1_3`) và 3 nút gốc. Đã loại khỏi các bộ lưu vào hệ thống. Chưa mở thử trên mermaid.live.
- Đáp án A chiếm 11/28 = 39% câu quiz, sát giới hạn 40%; D chỉ 1/28. Bộ này lệch về A–B.
- Không có quiz, flashcard trùng; không sai ngôn ngữ; mốc video đều trong độ dài bài.
- Chưa biết đúng/sai nội dung: chờ phiếu chấm.

## Việc nên làm tiếp (đề xuất, chưa làm)

1. Điều tra D-008 và nhóm khóa 92, 12, 11 trong Discovery. Sửa mã không nằm trong phạm vi đợt test này.
2. Hai người chấm các phiếu `phieu_cham/*_A.csv` và `*_B.csv`.
3. Lưu ý với giảng viên: các học liệu mã 93–104 chưa gắn cho bài học nào.
