# Kết quả kiểm tra trên server ngày 13/12/2026

Người chạy: Claude trên server, theo yêu cầu của chủ project. Dữ liệu: DB server (259 khóa công khai), không dùng dữ liệu local.
Tiền AI đã tiêu trong đợt này: khoảng 324đ (nạp vector cho 262 khóa). Các lượt gọi AI sinh chữ và tạo vector sau đó đều bị Google từ chối nên không tính tiền.

## 1. Việc chặn lại: Google báo hết credit trả trước (402)

Từ khoảng 10:15 ngày 13/12, cả `generateContent` lẫn `embedContent` đều trả:
`402 — Your prepayment credits are depleted`. Kiểm lại lúc kết thúc phiên vẫn lỗi.
Trong 24 giờ trước đó container đang chạy không ghi dòng 402 nào. Nạp vector lúc 10:05 vẫn chạy được.

Hệ quả: không chạy được bộ test Discovery và học liệu trên server có gọi AI thật, nên **chưa có số "trước sửa" cho Discovery và học liệu**.
Lượt chạy `discovery_truoc` (20 câu) lỗi 20/20 với `HTTPException` do chính lỗi này; kết quả giữ nguyên ở
`ai-worker/evals/ket_qua/2026-12-13_server/discovery_truoc/` (thư mục này không đưa lên git).

Cần chủ project kiểm tra số dư và thanh toán ở Google AI Studio. Nếu hết thật thì mọi tính năng AI trên server đều lỗi, kể cả demo.

## 2. Kho tìm kiếm (Supabase) của Discovery

| Mục | Trước | Sau |
|---|---|---|
| Khóa trong kho | 23 (dữ liệu thử từ tháng 9, chỉ 1 khóa trùng khóa thật) | 276 dòng, phủ đủ 262/262 khóa chưa lưu trữ của DB server |
| Dòng mồ côi | — | 14 dòng (mã 2, 4, 5, 161, 9000–9003, 9100–9105), chưa xóa được vì khóa API không có quyền xóa; vô hại vì khi tìm chỉ so với mã khóa lấy từ DB |

- Kho này **dùng chung** giữa server và local (cùng mã Supabase `f5bb63f529`). Máy local nên dùng dự án Supabase riêng.
- Bản chép 23 dòng cũ: `scratchpad/course_embeddings_cu_23_dong.jsonl` (không có vector).
- Kiểm thử ngữ nghĩa sau khi nạp (3 câu, lúc credit còn dùng được): "tiếng anh" ra 3 khóa đạt ngưỡng; "học python cho người mới" xếp
  "Lập trình hướng đối tượng" (0,713) trên "Python for Data Beginners" (0,665); "SQL cơ bản" ra đúng "SQL for Beginners with MySQL" hạng 2.
  Điểm vector một mình chưa đủ phân biệt, nên cần thêm điểm từ khóa trùng tên (đã làm, mục 3).

## 3. Discovery: nguyên nhân và cách sửa

Nguyên nhân "hỏi tiếng Anh ra hàng chục khóa": khi AI chọn bộ lọc (trình độ, danh mục), mã cũ giữ **mọi** khóa qua bộ lọc và chỉ xếp lại;
danh sách thẻ không giới hạn số lượng; chỉ phần chữ của AI mới đọc 3 khóa đầu, nên chữ nói "không có" nhưng thẻ vẫn hiện nhiều khóa.
Pool 200 khóa mới nhất bỏ sót 59/259 khóa cũ.

Đã sửa (`ai-worker`, commit `840811b`): lấy toàn bộ danh mục (400), lọc giá và trình độ ngay trong ai-worker, điểm = điểm vector + thưởng khi từ khóa
đặc trưng trùng tên khóa, tối đa 6 khóa, cụm "tiếng Anh" tính là một từ khóa, khóa chỉ trùng tên (không có điểm vector) phải trùng ít nhất nửa số từ khóa,
chỉ gần nghĩa thì AI phải nói rõ "chưa có khóa trùng khớp chính xác". Thêm `minPrice`/`maxPrice`.

Mô phỏng (bỏ 2 lời gọi sinh chữ, giữ BE thật và danh mục thật, **vector không dùng được vì hết credit nên đây là trường hợp xấu nhất**), 13 câu có đáp án:
độ chính xác trung bình 0,74, độ phủ trung bình 0,65 (tối đa 6 khóa). Các câu ngoài phạm vi, "tiếng Nhật N3", "lái máy bay trực thăng",
"tiếng Anh nâng cao", "marketing từ 200k đến 500k" đều trả rỗng (đúng đáp án). "Tiếng Anh giao tiếp" ra đúng 1 khóa.
Đây **không** phải số đo bằng Gemini thật: tham số lọc do tay mô phỏng. Cần chạy lại bộ test có AI khi credit có lại.

## 4. Giám sát thi: hướng B (không gửi ảnh webcam lên Gemini)

- `fe` commit `41e6528`, `3719512`: cờ `NEXT_PUBLIC_PROCTORING_FRAME_UPLOAD` mặc định tắt; MediaPipe và face-api cũ tự ghi `NO_FACE`, `MULTIPLE_FACES`
  thành gợi ý; mức rủi ro "Chưa đánh giá được" hiện màu xám; sửa chữ trang quy định thi (`rule4`) và chính sách riêng tư (`s4p3`) ở 4 ngôn ngữ.
- `be` (worktree `be-work`) commit `fe510e2`: `proctoring.frame.analysis-enabled=false` mặc định; danh sách chỉ ghi nhận thêm `NO_FACE`,
  `MULTIPLE_FACES`, `GAZE_AWAY`.
- `ai-worker` commit `ffc2e0a`: AI chấm rủi ro lỗi hoặc trả mức lạ thì ghi `UNKNOWN`.

Đã chạy: lint và `tsc` FE sạch (trừ thiếu gói `motion/react`, `qrcode.react` có sẵn); BE `QuizProctoringTest` 21/21 và `ProctoringReviewServiceTest` 16/16;
ai-worker 265 đạt, 6 bỏ qua. **Chưa chạy** `mvn clean verify` đầy đủ, chưa chạy vitest (CI chạy), chưa thử trên trình duyệt thật.

## 5. Chưa làm (cập nhật tối 13/12)

- **Học liệu:** giữ nguyên luồng hiện tại (kể cả bước dịch), theo quyết định của chủ dự án. **Chưa kiểm** nội dung sinh ra có bịa so với bài học hay không.
- Thời hạn lưu video thi, đường dẫn tạm, ô đồng ý riêng: chưa làm.
- Đo Discovery bằng Gemini thật sau khi sửa: chờ credit.
- Ứng dụng di động đã ngừng gửi ảnh camera và tự ghi "không thấy mặt / nhiều mặt" (mobile `1faf041`), **chưa kiểm trên thiết bị** (cần build lại IPA).

## 6. Kiểm tra trên trình duyệt thật (13/12/2026, buổi chiều)

Người thi làm bài trên Chrome/Edge máy tính, bản Vercel của nhánh `feat/ai-quality-fixes`. Google hết credit nên **mục "Nhận định của AI" không chạy được**; phần dưới chỉ gồm tín hiệu do trình duyệt tự ghi.

### 6.1. Việc đạt yêu cầu

| Việc kiểm | Kết quả quan sát |
|---|---|
| Mức rủi ro khi AI không trả lời | Hiện "Chưa đánh giá được" màu xám kèm 2 dòng giải thích, không hiện mức thấp (LOW). Đúng thiết kế |
| Trang quy định trước khi thi (mục 4) | Câu mới "hình ảnh từ camera không được gửi tới dịch vụ AI bên ngoài" hiển thị đúng |
| Bộ đếm vi phạm | Các tín hiệu gợi ý (môi mấp máy, âm thanh, sách, điện thoại) **không** cộng vào bộ đếm; bài không tự nộp. Ví dụ lượt thi 18:31: "Vi phạm (4)" gồm 4 vi phạm thật (copy/paste ×2, chuyển cửa sổ, thoát toàn màn hình), kèm 9 tín hiệu gợi ý |
| Ghi gợi ý ở màn giảng viên | Lượt thi 18:31 có đủ: môi mấp máy kèm giọng nói ×2, môi mấp máy không có tiếng, phát hiện điện thoại ×4, âm thanh bất thường ×2 |
| Sách đưa vào khung hình | Có dòng "Phát hiện sách/tài liệu" (nhãn Gợi ý) ở lượt thi 18:23 |

### 6.2. Lỗi tìm thấy khi thử và cách xử lý

| # | Hiện tượng | Nguyên nhân | Xử lý |
|---|---|---|---|
| 1 | Nộp bài xong, bấm quay lại bài kiểm tra: không còn khung quy định giám sát, có thể bấm bắt đầu không cần tích đồng ý | Điều hướng sau khi nộp chỉ giữ `returnUrl`, mất `proctored=true` và các tham số khác | Hàm `examInfoUrl()` giữ mọi tham số trừ `mode`; bỏ tích đồng ý khi làm lại. Commit `a3084ae` |
| 2 | Đưa sách vào khung hình, không có dòng gợi ý nào | Model nhận diện sách (EfficientDet-Lite0, COCO) chỉ nhận ra khi thấy rõ bìa; ngưỡng 0,25 cao | Hạ ngưỡng sách xuống 0,15, ngưỡng thấp nhất model trả về 0,12, quét mỗi 1,5 giây (trước 2 giây). Commit `a3084ae` |
| 3 | Điện thoại và sách có hiện trên khung camera nhưng không có trong danh sách | Cổng chống ghi trùng 2 giây dùng chung cho mọi loại; hook đã tính lượt gửi nên tín hiệu bị nuốt và chờ thêm 20 giây | Cổng riêng theo loại cho tín hiệu thị giác/mic; vi phạm cứng vẫn dùng cổng chung. Commit `0b96248`. Sau sửa: điện thoại ×4 được ghi |
| 4 | Giơ sách ngay sau khi hạ điện thoại, một trang sách bị ghi là điện thoại | Model nhỏ phân loại theo hình dạng; trang sách mở là hình chữ nhật sáng giống màn hình điện thoại. Tín hiệu điện thoại còn cần 2/3 lần quét nên có độ trễ | **Không sửa** (quyết định 13/12): chỉ là gợi ý, không cộng vi phạm, giảng viên xem video để kết luận. Hướng sau này: gộp thành "vật lạ (điện thoại / sách / tài liệu)" |

### 6.3. Giới hạn cần nói thật khi báo cáo

- Nhận diện sách và điện thoại bằng model nhỏ chạy trên trình duyệt, **có thể nhầm giữa hai loại** và có thể bỏ sót khi vật bị che hoặc nghiêng. Vì vậy chỉ là gợi ý cho giảng viên.
- Chưa đo tỉ lệ bắt đúng, bỏ sót, báo nhầm theo quy trình bài B6 (8 hành vi × 10 lần + 10 phút ngồi thi bình thường). Các quan sát ở mục 6.1 là vài lượt thử, **không** phải số liệu thống kê.
- Mobile chưa ghi "không thấy mặt / nhiều mặt" (mục 5).

## 7. Phát hành buổi tối 13/12: C1, C2, C3 và ứng dụng di động

| Việc | Nội dung | Kiểm chứng đã làm |
|---|---|---|
| C1 bản quyền YouTube | Bắt buộc tick xác nhận quyền dùng video; lưu thời điểm, giấy phép; từ chối video tắt cho phép nhúng; điều khoản dịch vụ thêm 2 đoạn | Test đơn vị; trên web thấy form có ô xác nhận |
| C2 khóa sửa sau duyệt | Sửa tiêu đề, mô tả, ảnh bìa, video của khóa đã xuất bản được ghi lại; quản trị viên "Đã xem" hoặc "Đưa về chờ duyệt" | Test đơn vị; **chưa thử trên giao diện** |
| C3 trang bài thi | Số câu, thời gian, số lượt lấy từ `GET /api/v1/quizzes/{id}/info`; lượt thi cũ không có chi tiết hiện câu giải thích | Test đơn vị; **chưa thử trên giao diện** |
| Ứng dụng | Đăng nhập hai bước, giám sát thi khớp web, lịch sử làm bài có điểm /10 | Kiểm kiểu và lint; **chưa thử trên thiết bị** |

- BE `mvn clean verify`: 1394 test, 0 lỗi.
- V184, V185 áp thử trên bản sao dữ liệu thật trước khi phát hành; trên máy chủ cả hai thành công.
- Phát hành BE khoảng 19:00, `/actuator/health` báo UP.
