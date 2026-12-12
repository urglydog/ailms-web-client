# Bàn giao: tối ưu chi phí AI Discovery và AI tạo học liệu

- Ngày đo: 12/12/2026, model `gemini-3.6-flash`, dữ liệu local.
- Người nhận: người làm phần `ai-worker` và `be`. Phần `fe` gần như không đổi.
- Trạng thái: Gia sư AI đã làm xong (mục 5, để tham khảo). Discovery và học liệu **mới là đề xuất, chưa sửa code**.

## 1. Cách tính tiền

Chi phí = (token vào × 0,75 + (token ra + token suy nghĩ) × 3,75) / 1.000.000 USD, tỷ giá 25.500đ.

Từ 01/01/2027 giá tăng gấp đôi (1,50 / 7,50 USD), nên mọi số tiền dưới đây sẽ nhân 2. Nhớ sửa đơn giá ở trang admin **Cài đặt > Chi phí AI**.

## 2. Tóm tắt: nên làm gì trước

| Thứ tự | Việc | Hiện tại | Sau khi sửa | Căn cứ |
|---|---|---|---|---|
| 1 | Học liệu: bỏ bước dịch cả bài giảng | 335–376đ mỗi bộ quiz của 1 bài | 120–121đ (giảm khoảng 64–68%) | Đo thật trên 2 bài |
| 2 | Học liệu: không để nhiều job dịch trùng một bài | 2.701đ tiền dịch cho 3 job | 0đ nếu làm việc 1 | Log ngày 05/12/2026 |
| 3 | Discovery: bỏ lời gọi AI thứ hai | Khoảng 42đ mỗi câu tìm kiếm | Khoảng 19đ (giảm khoảng 55%) | Đo thật 22 câu, phần "sau" là ước tính |
| 4 | Học liệu: ép định dạng JSON bằng schema | Sai định dạng phải gọi lại, tốn gấp đôi | Hiếm khi phải gọi lại | Chưa đo tỉ lệ |
| 5 | Học liệu: dùng lại bộ đã tạo | Mỗi học viên tạo một lần | Chỉ tạo một lần cho cùng lựa chọn | Ước tính |

## 3. AI tạo học liệu (tốn nhất, làm trước)

### 3.1. Vấn đề: dịch cả bài giảng trước khi tạo

`ai-worker/app/tasks/material.py`, hàm `_build_full_text`: nếu bài chưa có bản dịch sang ngôn ngữ đích, hệ thống dịch **toàn bộ transcript** rồi mới tạo học liệu. Token ra đắt gấp 5 lần token vào, mà bản dịch dài bằng cả bài.

Log thật ngày 05/12/2026, một người tạo quiz, flashcard và mindmap cùng lúc (log id 131–136):

| Việc | Số lần gọi | Tiền |
|---|---|---|
| Dịch transcript (cùng 13.497 token vào, gọi 3 lần trong 2 giây) | 3 | **2.701đ** |
| Tạo flashcard, quiz, mindmap | 3 | 658đ |
| **Tổng** | 6 | **3.359đ** (80% là tiền dịch trùng) |

### 3.2. Cách sửa

Đưa thẳng transcript gốc cho Gemini và yêu cầu viết kết quả bằng ngôn ngữ đích. Gemini đọc được nhiều ngôn ngữ nên không cần dịch trước.

Mỗi dòng transcript nên có số thứ tự, và mỗi câu quiz phải trả về `source_seq` (dòng làm căn cứ) cùng `source_quote` (trích nguyên văn). Cách này vừa rẻ, vừa kiểm được AI có bịa không.

Kết quả thử (6 câu quiz mỗi bài, khóa 116):

| Bài | Cách cũ: dịch + tạo quiz | Cách mới | Giảm | Trích dẫn có thật trong bài |
|---|---|---|---|---|
| 2631 (5:54) | 259 + 117 = 376đ | 120đ | 68% | 6/6 |
| 2633 (5:21) | 214 + 121 = 335đ | 121đ | 64% | 6/6 |

Mẫu chỉ có 2 bài, và chưa có người chấm đáp án đúng hay sai. Cần chấm thêm trước khi chốt, xem [bộ tiêu chí chất lượng](../Quality/TIEU_CHI_KIEM_SOAT_AI.md).

**Các bước:**
1. `material.py`: bỏ lời gọi `translate_batch`, ghép nội dung theo dạng `[bài-dòng] nội dung`.
2. Dùng `generate_conversation(..., response_mime_type="application/json", response_schema=...)` cho quiz và flashcard.
3. `material_validation.py`: loại câu có `source_quote` không nằm trong transcript.
4. BE `InternalMaterialService.finish`: lưu `topic_tag`, bài học và mốc giây lấy từ `source_seq`. Hiện BE **bỏ qua** hai trường AI trả về là `topic_tag` và `video_timestamp`.

**Lưu ý:** bản dịch lưu lại hiện được lồng tiếng dùng lại. Bỏ bước này thì lần lồng tiếng đầu tiên tự dịch, đúng bằng chi phí vốn có của lồng tiếng.

### 3.3. Các việc nhỏ hơn

| Việc | Lý do | Cách làm |
|---|---|---|
| Giảm token suy nghĩ của mindmap | Mindmap dùng 1.656 token suy nghĩ, gấp gần 3 lần phần trả lời (586), tổng 320đ | Thử `minimal`, chỉ giữ nếu chất lượng không giảm |
| Giới hạn độ dài đầu vào | Đang cho tới 500.000 ký tự mỗi lần | Khóa dài thì chia theo chương |
| Dùng lại bộ đã tạo | Hai học viên chọn giống nhau vẫn tạo hai lần | Tìm bộ cùng phạm vi, ngôn ngữ, số lượng, độ khó và transcript chưa đổi; luôn cho nút "Tạo bộ khác" |
| Không gọi lại cả bộ khi thiếu vài câu | Gọi lại tốn bằng lần đầu | Chỉ yêu cầu sinh bù số câu bị loại |

## 4. AI Discovery

### 4.1. Chi phí hiện tại (24 câu hỏi thử)

| Lời gọi | Việc | Token vào | Tiền trung bình |
|---|---|---|---|
| 1 | Hiểu câu hỏi, chọn bộ lọc | 856 | 19đ |
| 2 | Viết lời giới thiệu | 291 (ra 180) | 23đ |

Trung bình 40đ mỗi câu, tính cả 2 câu ngoài phạm vi chỉ gọi một lần. Với hạn mức 30 câu mỗi ngày, một học viên tốn tối đa khoảng 1.200đ/ngày.

### 4.2. Đề xuất

1. **Bỏ lời gọi thứ hai.** Dùng câu mẫu theo kết quả thật, ví dụ "Mình tìm thấy 4 khóa phù hợp với *python*, trình độ cơ bản". Rẻ hơn khoảng 55%, nhanh hơn, và AI không còn cơ hội nói sai về danh mục.
2. **Lưu kết quả phân tích câu hỏi giống nhau** trong Redis khoảng 1 giờ, chỉ với câu đã che thông tin cá nhân. Giá và danh sách khóa vẫn phải lấy mới từ database.
3. **Lưu danh mục trong bộ nhớ** khoảng 10 phút. Hiện mỗi câu đều gọi lại `/api/v1/categories`. Việc này không giảm tiền AI, chỉ giảm thời gian chờ.

> **Sửa chất lượng trước, chi phí sau.** Discovery ở local đang trả lời sai nhiều câu cơ bản vì kho tìm kiếm thiếu khóa học. Xem mục 3.2 của [bộ tiêu chí chất lượng](../Quality/TIEU_CHI_KIEM_SOAT_AI.md).

## 5. Gia sư AI: đã làm, để tham khảo cách làm

| Đã làm | Kết quả |
|---|---|
| Gộp tìm bài đang mở và bài khác vào một lời gọi | 12 → 8 lời gọi trên 8 câu |
| Rút gọn chỉ dẫn, giới hạn số đoạn gửi kèm | 1.663đ → 707–726đ (giảm khoảng 56%) |
| Ghi nhớ phiên thay cho gửi nguyên lịch sử | Mỗi lần tóm tắt tốn khoảng 20–45đ |
| Ghi lượt tìm Google vào thống kê admin | Miễn phí 5.000 lượt mỗi tháng, sau đó 14 USD/1.000 |

Code ở nhánh `feat/tutor-cost-memory` của 3 repo `be`, `fe`, `ai-worker`.

## 6. Nghiệm thu

- [ ] Tạo 3 loại học liệu cùng lúc cho bài chưa lồng tiếng: không có dòng `DUBBING_TRANSLATE` nào trong `ai_usage_logs`.
- [ ] Chi phí một bộ quiz của 1 bài khoảng 5 phút không quá 150đ.
- [ ] Một câu Discovery chỉ có 1 dòng `DISCOVERY_CHAT` (không tính embedding).
- [ ] Chạy lại bộ câu hỏi chất lượng trước và sau khi sửa; điểm không được giảm.
- [ ] Trang **AI Analytics** vẫn khớp tổng với `ai_usage_logs`.
