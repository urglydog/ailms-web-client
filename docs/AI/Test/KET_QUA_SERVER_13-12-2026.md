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

## 5. Chưa làm

- Học liệu (bỏ bước dịch, `source_seq`/`source_quote`, mindmap từ cây JSON): chưa sửa vì không có cách kiểm chứng khi AI không dùng được.
- Thời hạn lưu video thi, đường dẫn tạm, ô đồng ý riêng: chưa làm.
- App mobile (`useProctorFrameSender`) vẫn chụp và gửi khung hình lên máy chủ. Máy chủ bỏ qua (không gọi AI, không lưu), nhưng ảnh vẫn truyền tới máy chủ của nhóm,
  và vì mobile không có nhận diện số mặt ngay trên thiết bị nên sau thay đổi này **mobile không còn ghi "không có mặt / nhiều mặt"**.
  Cần sửa mobile cho khớp (ngừng gửi ảnh; nếu muốn giữ gợi ý thì đếm mặt trên thiết bị).
