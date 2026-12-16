# Vì sao đợt test Gia sư AI ngày 13/12 tốn nhiều credit

Viết ngày 15/12/2026 bởi Claude, từ nhật ký chi phí trên server (`ai_usage_logs`) và mã nguồn `ai-worker`. Chưa kết luận được con số chính xác của ngày 13/12, lý do ở mục 1.

## 1. Điều chưa biết

Nhật ký chi phí trên server **không có dòng Gia sư nào ngày 13/12** (chỉ có 262 lượt tạo vector khóa học, 0,013 USD). Lượt test của bạn bạn chạy ở nơi khác nhưng dùng chung khóa Gemini, nên chi phí không vào nhật ký này. Cách duy nhất để biết đúng con số và mục nào tốn nhất: mở Google AI Studio, mục Usage/Billing của ngày 13/12, xem theo từng loại (token vào, token ra/suy nghĩ, tìm kiếm Google).

## 2. Số liệu có thật trên server (Gia sư, `TUTOR_CHAT`)

- 156 lượt hỏi đã ghi từ tháng 9 đến nay, tổng 0,61 USD. Trung bình 0,0039 USD (khoảng 100đ) mỗi câu hỏi.
- Ngày 08/12: 120 câu hỏi hết 0,41 USD (khoảng 10.700đ).
- Trung bình mỗi câu (08–09/12): 1.222 token đầu vào, **534 token suy nghĩ**, 158 token trả lời. Suy nghĩ gấp khoảng 3,4 lần phần chữ người dùng nhìn thấy, và được tính giá như token đầu ra.
- Các câu đắt nhất: khoảng 0,0129 USD (350đ), có 1.900–2.400 token suy nghĩ và 3.000 token đầu vào.
- Mỗi câu hỏi Gia sư còn kéo theo: 1 lượt tạo vector cho câu hỏi, và (tùy phiên) 1 lượt đặt tiêu đề hội thoại, 1 lượt cập nhật "bộ nhớ" phiên, 1 lượt gợi ý câu hỏi. Các lượt phụ đã ghi nhận rẻ (đặt tiêu đề 0,0005 USD, giải thích quiz 0,0017 USD, tạo vector 0,0002 USD) nhưng cộng thêm.

Với đơn giá này, 120 câu hỏi chỉ khoảng 10.000đ, **không thể làm hết 80.000đ nếu chỉ là vài chục câu hỏi thông thường**. Muốn hết tiền phải có số lượt rất lớn hoặc một khoản chi khác nhiều lần đắt hơn.

## 3. Các nguyên nhân có thể (chưa xác nhận, xếp theo khả năng)

1. **Bật Tìm kiếm Google (Search Grounding) cho mọi câu hỏi.** `tutor_service.py` gắn công cụ `google_search` vào mỗi lượt gọi, để Gemini tự quyết có tìm web hay không. Google tính tiền **theo từng lượt tìm kiếm**, riêng khỏi token, và một câu hỏi có thể kích hoạt nhiều lượt tìm. Trong 156 dòng nhật ký, cột `search_queries` đều là 0, tức hoặc chưa từng kích hoạt hoặc chưa được ghi nhận; vì vậy đây là điểm nghi ngờ lớn nhất nhưng cũng là điểm nhật ký không cho biết. Kiểm tra: mục Usage của Google AI Studio có dòng "Grounding with Google Search" không.
2. **Số lượt test nhân lên bởi cách chạy.** Bộ test hỏi lần lượt, `--lap 3` hỏi mỗi câu 3 lần, test 5 người cùng lúc thêm một lượt nữa. Một bộ 15 câu × 3 lần = 45 lượt, nhưng nếu nhiều người chạy lại nhiều lần thì cộng dồn nhanh. Chưa có số lần chạy thật để đối chiếu.
3. **Token suy nghĩ.** Mức `low` vẫn sinh trung bình 534 token suy nghĩ mỗi câu, tối đa 2.400; ở câu khó hoặc câu có ngữ cảnh dài thì phần này lấn át phần chữ trả lời.
4. **Ngữ cảnh dài.** Mỗi câu gửi 5 đoạn lời giảng của bài đang mở, thêm 3 đoạn từ bài khác, cộng bản ghi nhớ phiên (tối đa 1.500 ký tự) và lịch sử chat; câu hỏi dán đoạn văn dài làm đầu vào tăng.
5. **Thử lại khi lỗi.** Nếu bộ test hoặc dịch vụ tự gọi lại khi gặp lỗi, mỗi lượt lỗi vẫn có thể bị tính phần đã xử lý.

## 4. Đề xuất giảm chi phí khi demo (chưa làm, chờ chủ project quyết)

- Tắt công cụ `google_search` của Gia sư khi demo, nếu không cần trả lời kiến thức ngoài bài. Cần quyết định của chủ project vì đổi hành vi Gia sư.
- Hạ mức suy nghĩ Gia sư từ `low` xuống `minimal` (đã áp dụng cho Discovery và giám sát thi), đo lại chất lượng trước khi bỏ vào demo.
- Đặt hạn mức chi tiêu hằng ngày ở Google AI Studio để tránh hết credit đột ngột.
- Trước mỗi đợt test, đưa số câu và chi phí dự kiến (cách làm của buổi này).
