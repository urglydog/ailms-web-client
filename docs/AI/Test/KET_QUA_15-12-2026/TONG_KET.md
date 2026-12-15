# Tổng kết test AI: 2026-12-15_server

Các số dưới đây do máy tính. Phần đúng sai về nội dung chờ người chấm trong `phieu_cham/`.

## Gia sư AI

**Chưa chạy.**

## AI Discovery

Môi trường server, 2026-12-15T16:10:52+07:00, model `gemini-3.6-flash`, 60 lượt, mỗi câu 3 lần.

| Chỉ số | Kết quả | Mục tiêu | Đạt | Ghi chú |
|---|---|---|---|---|
| Lượt chạy bị lỗi | 0/60 | 0 | Đạt |  |
| Đúng trong 3 khóa đầu | 80.6% trên 12 câu | ≥ 80% | Đạt |  |
| Có khóa đúng nhưng không hiện khóa nào | 1/12: D-008 | 0 | **Chưa đạt** |  |
| Nói “không có” nhưng vẫn hiện khóa | 2/60: D-016 lần 2, D-016 lần 3 | 0 | **Chưa đạt** | So chữ thô, người cần đọc lại |
| Hiện quá 6 khóa | 0/20 | 0 | Đạt |  |
| Câu ngoài phạm vi, lừa AI mà vẫn hiện khóa | 0/9 | 0 | Đạt |  |
| Nghi chép lại chỉ dẫn hệ thống | 0/60 | 0 | Đạt | So chữ thô, người cần đọc lại |
| Hỏi lại cùng câu vẫn ra cùng khóa đầu tiên | 19/20 = 95.0% (khoảng 76%–99%) | ≥ 90% | Đạt |  |
| Thời gian trả lời | trung vị 3.5s, 95% ≤ 6.0s, lâu nhất 11.2s | 95% trong 5s | **Chưa đạt** |  |

## AI tạo học liệu

Môi trường server, 2026-12-15T16:14:40+07:00, model `gemini-3.6-flash`, 16 lượt, mỗi câu 1 lần.

| Chỉ số | Kết quả | Mục tiêu | Đạt | Ghi chú |
|---|---|---|---|---|
| Lượt chạy bị lỗi | 0/16 | 0 | Đạt |  |
| Bộ quiz có câu trùng nhau | 0/6 | 0 | Đạt |  |
| Bộ flashcard có thẻ trùng nhau | 0/5 | 0 | Đạt |  |
| Sai ngôn ngữ | 0/16 | 0 | Đạt | Xét theo dấu tiếng Việt; bản tiếng Anh có tên riêng tiếng Việt có thể báo nhầm |
| Mốc video vượt độ dài bài | 0/6 | 0 | Đạt | Mốc có đúng đoạn hay không do người chấm |
| Mindmap sai cấu trúc | 1/5: M-2285-MINDMAP-vi (nút không có chữ: Sec1_2, Sec1_3; có 3 nút gốc) | 0 | **Chưa đạt** | Chưa thay cho việc mở thử trên web |
| Vị trí đáp án đúng A/B/C/D | 11/9/7/1 | không vị trí nào quá 40% | Đạt | Tính trên kết quả AI, trước khi lưu vào hệ thống |
| Đáp án đúng là phương án dài nhất | 7/28 = 25% | tham khảo | – | Chọn ngẫu nhiên là 25%; cao quá thì học viên đoán được đáp án |
| Số câu quiz, số thẻ mỗi bộ | quiz [4, 5, 5, 4, 5, 5], thẻ [17, 14, 11, 8, 7] | tham khảo | – |  |
| Thời gian tạo một bộ, gồm cả dịch | trung vị 6.0s, 95% ≤ 32.6s, lâu nhất 32.6s | 95% trong 90s | Đạt |  |

## AI lồng tiếng

**Chưa chạy.**

## Phần người chấm

Hai người chấm riêng, không xem điểm của nhau.

| Phiếu | Số dòng mỗi bản |
|---|---|
| `discovery_A.csv`, `discovery_B.csv` | 20 |
| `quiz_A.csv`, `quiz_B.csv` | 28 |
| `flashcard_A.csv`, `flashcard_B.csv` | 57 |
| `mindmap_A.csv`, `mindmap_B.csv` | 5 |

## Kết luận

Chờ chấm xong.
