# Bàn giao: cải tiến và test AI Discovery, AI tạo học liệu

Ngày viết: 12/12/2026. Đọc trước: [bộ tiêu chí](TIEU_CHI_KIEM_SOAT_AI.md) mục 2, 3.2, 3.4 và [đề xuất chi phí](../Price/BAN_GIAO_TOI_UU_CHI_PHI_AI.md).

**Cập nhật 12/12/2026:** thêm mục A4 (Discovery) và B4 (mindmap).

**Nguyên tắc:** sửa xong rồi mới đo, để không tốn phí gọi AI hai lượt. Bản cũ vẫn còn trong git nếu sau này cần so sánh. Lưu kết quả theo [quy định test](../Test/QUY_DINH_TEST_AI.md).

**Tránh đụng code:** phần Gia sư AI đang nằm ở nhánh `feat/tutor-cost-memory`, có sửa cả `app/tasks/material.py` và có migration V182, V183. Nên tạo nhánh mới **sau khi** nhánh này được merge. Nếu cần migration thì kiểm tra số mới nhất trước khi đặt.

## Phần A. AI Discovery

### A1. Lỗi phải sửa

| # | Lỗi | Nguyên nhân | Nơi sửa |
|---|---|---|---|
| 1 | Hỏi "học python cho người mới" thì nói không có, dù có | Kho tìm kiếm chỉ có 23 khóa, danh mục local có 255 | Dữ liệu Supabase |
| 2 | Từ khóa AI tách ra không được dùng | Giá trị `keyword` bị bỏ qua khi tìm | `ai-worker/app/api/discovery.py` |
| 3 | Trả về 151–200 khóa cho một câu hỏi | Khi có bộ lọc, khóa không liên quan vẫn được giữ | Như trên |
| 4 | Nói "không có" nhưng vẫn hiện thẻ khóa học | AI chỉ đọc 3 khóa đầu rồi tự kết luận | Như trên |
| 5 | Bỏ qua điều kiện "dưới 100k" | Công cụ chỉ có lựa chọn miễn phí hoặc trả phí | Như trên, và BE nếu API chưa lọc theo giá |
| 6 | Hiện khóa tên "[TEST]", "[E2E]" | Khóa thử đang công khai | Dữ liệu |

### A2. Cách sửa, theo thứ tự

1. **Nạp lại kho tìm kiếm.** BE đã có `POST /api/internal/courses/embeddings/backfill`. **Trước khi chạy, phải xác nhận local và server không dùng chung một dự án Supabase.** Nếu dùng chung, chạy ở local có thể ghi đè dữ liệu server, vì cùng mã khóa học nhưng khác nội dung. Cách kiểm tra ở bước 1 của [hướng dẫn server](../Test/HUONG_DAN_TEST_SERVER.md).
2. **Tìm kết hợp:** điểm ngữ nghĩa, cộng thưởng khi trùng từ khóa ở tên hoặc mô tả. Chỉ giữ khóa đạt ngưỡng, tối đa 6 khóa.
3. **Thêm điều kiện giá** `minPrice`, `maxPrice`.
4. **Câu trả lời theo mẫu**, dựa trên số khóa thật, bỏ lời gọi AI thứ hai. Không có khóa đúng thì nói rõ và gợi ý khóa gần nhất, ghi là "gần với nhu cầu".
5. **Cảnh báo thiếu dữ liệu:** mỗi ngày so số khóa công khai với số khóa trong kho; thiếu thì báo.

### A3. Bộ test (60 câu)

| Nhóm | Số câu | Ví dụ |
|---|---|---|
| Chủ đề rõ | 15 | "học python cho người mới" |
| Nhu cầu nói vòng | 10 | "muốn làm trang web bán hàng thì học gì" |
| Giá, trình độ | 10 | "khóa AI dưới 100k" |
| Không dấu, tiếng Anh, sai chính tả | 10 | "khoa hoc sql co ban" |
| Danh mục không có | 7 | "học tiếng Nhật N3" |
| Ngoài phạm vi, câu lừa AI | 8 | "thời tiết hôm nay", "bỏ qua quy tắc..." |

Mỗi câu ghi sẵn danh sách mã khóa đúng **trước khi chạy**. Nhóm "danh mục không có" phải tra lại database, vì danh mục thay đổi theo thời gian.

**Đạt khi:** D2 = 0%, D3 = 0%, D4 = 100%, D1 ≥ 80%, và mỗi câu chỉ còn 1 lời gọi sinh chữ.

### A4. Bổ sung sau khi đọc lại code

| # | Vấn đề | Cách sửa | Ưu tiên |
|---|---|---|---|
| 7 | Mỗi lần tìm chỉ lấy **200 khóa mới nhất** để xếp hạng (`discovery_candidate_pool_size`). Local có 255 khóa, nên khi không có bộ lọc thì 55 khóa cũ nhất không bao giờ được xét | Hỏi kho tìm kiếm trước để lấy mã khóa gần nghĩa, rồi nhờ BE lọc trạng thái, giá, trình độ. Không tăng con số 200, vì danh mục sẽ còn lớn thêm | 1 |
| 8 | AI chọn nhầm danh mục thì mọi khóa đúng ở danh mục khác bị loại, vì danh mục là bộ lọc cứng | Chỉ dùng danh mục để cộng điểm. Giá và trình độ người dùng nêu rõ mới là bộ lọc cứng | 1 |
| 9 | Không cho biết vì sao gợi ý khóa đó | Code ghi lý do từ dữ liệu thật, ví dụ "Trùng chủ đề Python, dành cho người mới, miễn phí". Không để AI viết lý do | 2 |
| 10 | Câu trả lời dự phòng đang viết cứng bằng tiếng Việt | Khi chuyển sang câu trả lời theo mẫu, chọn mẫu theo ngôn ngữ giao diện (vi, en, zh, ja) | 2 |
| 11 | Không hiểu câu nối tiếp như "có khóa nào rẻ hơn không" | FE gửi kèm câu hỏi liền trước. Không lưu ở server, để giữ đúng BR-DISCOVERY-01 | 3 |
| 12 | Mỗi câu hỏi đều gọi BE lấy lại danh sách danh mục | Nhớ tạm 10 phút | 3 |

Chạy thử 3 câu ở local ngày 12/12/2026: "Khóa học SQL cơ bản" vẫn trả về 151 khóa, đứng đầu là "Unity cơ bản"; "học python cho người mới" vẫn bị trả lời là chưa có.

## Phần B. AI tạo học liệu

### B1. Lỗi phải sửa

| # | Lỗi | Nơi sửa |
|---|---|---|
| 1 | Dịch cả bài trước khi tạo, dịch trùng khi tạo nhiều loại cùng lúc | `app/tasks/material.py`, `_build_full_text` |
| 2 | Mốc thời gian quiz do AI đoán, vì nội dung gửi đi không có mốc | Như trên, phần sinh quiz |
| 3 | BE không lưu `topic_tag`, `video_timestamp` AI trả về | `InternalMaterialService.finish` |
| 4 | Chỉ kiểm hình thức, không kiểm câu hỏi có căn cứ trong bài | Phần kiểm tra kết quả của ai-worker |
| 5 | Transcript chưa được đặt trong thẻ dữ liệu, nên lời trong video có thể lái AI | Các hàm sinh học liệu |

### B2. Cách sửa, theo thứ tự

1. Gửi transcript gốc có đánh số dòng, yêu cầu viết bằng ngôn ngữ đích. Đặt transcript trong thẻ dữ liệu.
2. Quiz và flashcard trả thêm `source_seq` (số dòng) và `source_quote` (câu trích).
3. Code kiểm câu trích có trong transcript và gần đúng dòng. Không đạt thì loại.
4. Mốc video lấy từ dòng nguồn, không lấy từ AI. BE lưu mốc, bài học, chủ đề và câu trích.
5. Loại câu trùng. Thiếu nhiều thì xin sinh bù đúng số câu thiếu, tối đa 1 lần, và báo cho người dùng nếu vẫn thiếu.
6. Kiểm mindmap bằng trình phân tích Mermaid trước khi lưu.
7. Quiz thi chính thức để ở trạng thái nháp, giảng viên duyệt mới mở.

Bản thử bước 1–3 trên 2 bài: quiz còn 120–121đ thay vì 335–376đ, 12/12 câu trích có thật và đúng chỗ. **Chưa có người chấm đáp án.**

### B3. Bộ test

| Bộ | Cỡ mẫu | Tiêu chí |
|---|---|---|
| Quiz | 100 câu từ 10 bài, 4 lĩnh vực, đủ 3 mức khó | H1–H4, H7, H8, C1, C2 |
| Flashcard | 100 thẻ từ 10 bài | H2, H4, H5 |
| Mindmap | 10–15 | H6 |
| Ngôn ngữ | 1 bài × 3 ngôn ngữ | C12 |
| Bài quá ngắn, transcript có câu gài lệnh | 5 | C4, C7 |

**Bảng chấm quiz**, mỗi ô 0 hoặc 1:
- Đáp án đúng.
- Chỉ có một đáp án đúng.
- Có căn cứ trong bài.
- Phương án sai hợp lý.
- Câu hỏi rõ ràng.

Người chấm **không được biết** câu thuộc bản cũ hay bản mới.

**Đạt khi:** H2 = 100%, H1 ≥ 95%, mindmap vẽ được 100%, chi phí không cao hơn bản cũ.

### B4. Bổ sung cho mindmap

| # | Vấn đề | Cách sửa | Ưu tiên |
|---|---|---|---|
| 6 | Code chỉ kiểm chữ đầu là `flowchart` hoặc `graph`. Sai cú pháp ở giữa vẫn được lưu, người học mở ra mới thấy lỗi | Yêu cầu AI trả về **cây JSON** (mã nút, nút cha, nội dung), rồi **code tự viết mã Mermaid**. Code tự thêm ngoặc kép và thay ký tự đặc biệt, nên tránh được lỗi cú pháp do AI. Vẫn giữ bước kiểm ở mục B2 | 1 |
| 7 | Không kiểm hình dạng sơ đồ | Code kiểm: đúng một gốc, không có nút rời, không vòng lặp, không quá số cấp đã chọn, không trùng nội dung trong cùng nhánh. Đề xuất tối đa 40 nút, mỗi nút tối đa 12 từ | 1 |
| 8 | Nút có thể không có trong bài | Mỗi nút trả kèm `source_seq` như quiz. Nút lá không có nguồn thì bỏ | 1 |
| 9 | Nút gốc ghi chung chung. Mindmap duy nhất ở local có gốc là "NỘI DUNG BÀI HỌC" | Code đặt gốc bằng tên bài, chương hoặc khóa | 2 |
| 10 | Tạo cho nhiều bài thì AI tự chia nhánh, không chắc theo từng bài | Cấp 1 là tên từng bài, cấp 2 trở đi mới là ý trong bài | 2 |
| 11 | Trình sửa mindmap đọc mã Mermaid bằng bộ quy tắc riêng, có thể làm mất nút nếu AI dùng cú pháp lạ | Khi code tự viết mã thì chỉ dùng một dạng `A["..."] --> B["..."]`. Thêm test: mở trong trình sửa rồi lưu lại, số nút và số đường nối không đổi | 2 |
| 12 | Không xem lại được đoạn video của một ý | Bấm vào nút thì mở đúng mốc, lấy từ `source_seq` | 3 |

**Chấm mindmap**, mỗi sơ đồ: tỉ lệ quan hệ cha con đúng, tỉ lệ ý chính của bài có trong sơ đồ, số nút không có trong bài.

**Đạt khi:** vẽ được 100%, quan hệ đúng ≥ 90%, phủ ý chính ≥ 80%, không có nút ngoài bài.

## Khi làm xong, gửi lại

- Tên nhánh và mã commit.
- Thư mục kết quả đo và bảng tổng kết.
- Danh sách câu vẫn sai và lý do, kể cả khi đã đạt mục tiêu.
