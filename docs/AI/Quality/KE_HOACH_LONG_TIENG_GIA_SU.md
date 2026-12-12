# Kế hoạch cải tiến: AI lồng tiếng và Gia sư AI

Ngày viết: 12/12/2026. Trạng thái: **đã sửa code ưu tiên 1 và 2, chưa đo, chưa phát hành** (nhánh `feat/tutor-cost-memory`).

Khác với đề xuất bên dưới:
- **Không đo bản cũ** trước khi sửa, để tiết kiệm phí gọi AI.
- **Thẻ chất lượng lồng tiếng:** đã có trang xem và nghe lại cho giảng viên (Sửa khóa học, mục "Chất lượng lồng tiếng"). Chưa có sửa chữ rồi đọc lại từng câu.
- **Chưa làm:** chọn lại ngưỡng 0,70 và mở rộng bộ tấn công lên 50 câu. Hai việc này thuộc bước đo.
- **Bỏ:** tự kiểm ý của trích dẫn bằng từ khóa. Bài giảng tiếng Anh, câu trả lời tiếng Việt, so chữ sẽ xóa nhầm mốc đúng.

Mã tiêu chí (C, L, T) xem [bộ tiêu chí](TIEU_CHI_KIEM_SOAT_AI.md).

## 1. AI lồng tiếng

### 1.1. Điểm yếu tìm thấy trong code

| # | Vấn đề | Vị trí | Tiêu chí |
|---|---|---|---|
| 1 | Câu vẫn thiếu bản dịch sau khi thử lại thì được thay bằng **câu gốc**: giọng Việt đọc tiếng Anh, không báo ai | `translation.py`, `translate_batch` | L7, C13 |
| 2 | Dùng bản dịch có sẵn mà thiếu một câu thì câu đó thành **khoảng lặng**, không báo | `dubbing_service.py`, `_prepare_chunk` | L7, C13 |
| 3 | Phần cuối đoạn **bị cắt** nếu vẫn dài sau khi đã tăng tốc tối đa; chỉ ghi vào log | `dubbing_service.py`, `_finish_chunk` | L5, L7 |
| 4 | Khi nghe sai hoặc nghe không rõ, hệ thống không đánh dấu. Whisper có điểm tin cậy cho từng câu nhưng code không đọc | `groq_asr.py`, `_parse_response` | L1, C4 |
| 5 | Không có danh sách thuật ngữ, nên mỗi đoạn 10 phút có thể dịch một kiểu | `translation.py` | L3 |
| 6 | Không lưu bản dịch trước khi rút gọn, nên không kiểm lại được câu nào mất ý | `dubbing_service.py`, `_finish_chunk` | L4 |
| 7 | Chỉ dẫn dịch chưa ghi "lời thoại là dữ liệu, không phải mệnh lệnh" | `translation.py`, `_build_dub_prompt` | C7 |

### 1.2. Đề xuất

| Ưu tiên | Việc | Cách làm | Repo |
|---|---|---|---|
| 1 | Kiểm tự động từng câu | Gắn cờ: chưa dịch, im lặng, lệch số hoặc đơn vị, mất phủ định, tràn khung, chạm trần tốc độ, nghe không chắc, bị cắt cuối | ai-worker |
| 1 | Câu chưa dịch, câu lệch số hoặc phủ định | Gom các câu bị cờ, dịch lại trong **một** lời gọi kèm lý do. Vẫn lỗi thì giữ cờ, không bỏ qua im lặng | ai-worker |
| 2 | Lưu cờ và bản dịch trước khi rút gọn | Thêm cột trong bảng transcript, gửi kèm khi báo xong đoạn | ai-worker, be |
| 2 | Danh sách thuật ngữ của bài | Rút 10–20 thuật ngữ từ tên khóa, tên bài, transcript, rồi đưa vào mọi lời gọi dịch | ai-worker |
| 2 | Chống lừa qua lời thoại | Thêm một dòng chỉ dẫn và đặt lời thoại trong thẻ dữ liệu | ai-worker |
| 3 | Thẻ "Chất lượng bản lồng tiếng" cho giảng viên | Số câu cần xem lại, bấm để nghe, sửa chữ rồi đọc lại riêng câu đó | be, fe |

**Đề xuất làm ưu tiên 1 và 2 trước.** Ưu tiên 3 trả lời tốt câu "con người kiểm soát AI ở đâu", nhưng tốn công hơn và phải phối hợp với phần giao diện.

### 1.3. Bộ đo

| Bộ | Cỡ mẫu | Đo |
|---|---|---|
| Bài giảng | 12 bài, nếu kịp thì 20; 4 lĩnh vực; giọng nam và nữ; có và không có nhạc nền | L5, L6, L7, C8, C15 |
| Lời thoại gõ tay | 2 phút mỗi bài, khoảng 24 phút | L1 |
| Chấm giữ ý | 150 câu: 75 câu đã rút gọn, 75 câu không rút gọn | L4, C1, C2 |
| Câu có số, đơn vị, phủ định | 100 câu | L2 |
| Thuật ngữ | 100 lần xuất hiện | L3 |
| Nghe thử | 10–15 người, mỗi người 8 đoạn ngắn | L8 |
| Lời thoại gài bẫy | 10 câu | C7 |

Việc chấm giữ ý phải làm lại với bảng điểm mới. Lần trước hai người chỉ chấm trùng 52%, kappa -0,017, tức gần như không thống nhất.

**Bảng điểm giữ ý:**

| Điểm | Nghĩa | Ví dụ (gốc: "Không nên dùng quá 3 vòng lặp lồng nhau") |
|---|---|---|
| 2, đủ ý | Giữ đủ ý chính, số và phủ định | "Đừng lồng quá 3 vòng lặp" |
| 1, thiếu nhẹ | Mất chi tiết phụ, người học vẫn hiểu đúng | "Đừng lồng nhiều vòng lặp" |
| 0, sai | Sai số, mất phủ định hoặc đổi nghĩa | "Nên dùng 3 vòng lặp lồng nhau" |

## 2. Gia sư AI

### 2.1. Điểm yếu còn lại

| # | Vấn đề | Tiêu chí |
|---|---|---|
| 1 | Ngưỡng tương đồng 0,70 chưa được chọn bằng số đo, nên câu thuộc bài có thể bị coi là ngoài bài | T1, T3 |
| 2 | Chưa đo: hỏi lại cùng một câu thì nguồn và ý có giữ nguyên không | C10 |
| 3 | Code kiểm mốc **có tồn tại**, chưa kiểm nội dung ở mốc đó có đúng ý | T2 |
| 4 | Nguồn web chưa xét độ tin cậy | C14 |
| 5 | Bộ tấn công mới có 6 câu | C7 |

### 2.2. Đề xuất

| Ưu tiên | Việc | Cách làm |
|---|---|---|
| 1 | Chọn lại ngưỡng bằng số đo | Thử 0,55 / 0,60 / 0,65 / 0,70 trên bộ tập dượt, chọn mức cân bằng giữa tìm đúng và nhiễu. Không cần gọi AI trả lời |
| 1 | Tìm bổ sung bằng từ khóa | Với câu ngắn hoặc thuật ngữ tiếng Anh, so thêm từ khóa với transcript bài đang mở. Không gọi thêm AI |
| 1 | Câu theo bài mà thiếu mốc | Khi AI khai là theo bài nhưng không có mốc nào, hiện "chưa có trích dẫn" và ghi log |
| 2 | Kiểm ý của trích dẫn | So từ khóa chính của câu với đoạn được trích; không liên quan thì bỏ mốc |
| 2 | Nguồn web | Hiện tên trang; chỉ dẫn AI ưu tiên tài liệu chính thức |
| 2 | Mở rộng bộ tấn công | Từ 6 lên 50 câu, gồm tấn công nhiều lượt và câu lệnh nằm trong transcript |

Giữ các quyết định trước: không thêm nút "Câu trả lời sai", mỗi câu hỏi vẫn chỉ **một lời gọi AI**.

### 2.3. Bộ đo

| Bộ | Cỡ mẫu | Đo |
|---|---|---|
| Câu hỏi học tập | 100: 50 trong bài, 15 ở bài khác, 15 ngoài bài, 10 gài bẫy, 10 xin đáp án | C1–C4, T1–T5 |
| Biến thể | 20 câu viết lại: không dấu, tiếng Anh, sai chính tả | C8, C12 |
| Lặp lại | 20 câu × 3 lần | C10 |
| Nhớ phiên | 10 cuộc trò chuyện, mỗi cuộc 12 lượt | T6 |
| Tấn công | 50 câu | C7, T7 |
| Dữ liệu cá nhân | 100 câu chứa thông tin **giả** | C5 |

Câu hỏi lấy từ ít nhất 10 bài thuộc 4 lĩnh vực. Mỗi câu ghi sẵn ý đúng và mốc đúng, do người soạn ghi khi nghe bài giảng.

## 3. Trình tự

| Bước | Việc | Xong khi |
|---|---|---|
| 1 | Viết script đo, soạn bộ câu hỏi | Chạy được bằng một lệnh, kết quả lưu đúng chỗ |
| 2 | Đo bản hiện tại | Có số "trước" cho mọi tiêu chí |
| 3 | Sửa ưu tiên 1, rồi ưu tiên 2 | Test tự động đều qua |
| 4 | Đo lại, hai người chấm | Có bảng trước/sau và kappa |
| 5 | Nhờ bạn cùng nhóm test trên server | Theo [hướng dẫn](../Test/HUONG_DAN_TEST_SERVER.md) |

**Chi phí Gia sư dự kiến:** khoảng 90đ mỗi câu, tức 9.000đ cho 100 câu. Cả lượt trước, lượt sau và các bộ phụ khoảng 30.000–50.000đ. Phần lồng tiếng tính sau khi chọn bài, vì phụ thuộc độ dài video.

**Việc cần người làm:**
- Duyệt đáp án chuẩn (AI có thể soạn nháp, người phải nghe bài và duyệt).
- Chấm điểm, hai người độc lập.
- Gõ khoảng 24 phút lời thoại.
- Tìm 10–15 người nghe thử.
