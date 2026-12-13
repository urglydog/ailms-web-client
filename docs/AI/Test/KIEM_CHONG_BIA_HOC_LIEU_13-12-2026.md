# Kiểm tra học liệu do AI sinh có bịa nội dung không (13/12/2026)

## 1. Kết luận

- Đã đối chiếu **498 mục** của 35 bộ học liệu do AI sinh với transcript bài học.
- **478 mục (96%)** khớp bài. **20 mục (4%)** có vấn đề, liệt kê đủ ở mục 4.
- **Không có quiz nào đánh dấu sai đáp án đúng** (0/72 câu).
- Không gặp trường hợp AI dựng ra một chủ đề hay một đoạn kiến thức không liên quan tới bài. Lỗi gặp phải là thêm một chi tiết nhỏ, ghi sai một chi tiết, nói quá, hoặc xếp sai nhánh sơ đồ.
- Sơ đồ tư duy là loại dễ sai nhất, riêng sơ đồ của bài giảng CS229 (bộ 89) chiếm 5 lỗi.

**Người chấm là Claude (một AI), đọc và đối chiếu bằng mắt.** Chưa có người kiểm lại. Trước khi đưa con số này vào báo cáo hoặc trả lời hội đồng, nên tự kiểm ít nhất các mục ở mục 4 và vài mục được chấm là đúng.

## 2. Cách làm

- Đọc dữ liệu trên server, không sửa gì, không gọi Gemini (không tốn credit).
- Nguồn đối chiếu là transcript **gốc tiếng Anh** (nhận dạng từ giọng nói). Học liệu tiếng khác được sinh từ bản dịch của transcript này.
- Chỉ tính bộ **do AI sinh**, chưa bị giảng viên nhân bản thành phiên bản mới. Bộ tạo thủ công không tính (xem mục 6). Các thẻ hoặc nút do người thêm vào sau cũng không tính.

| Loại | Số bộ | Số mục | Khớp bài | Có vấn đề |
|---|---|---|---|---|
| Quiz (câu hỏi) | 10 (bộ 2, 9, 16, 20, 23, 26, 57, 87, 90, 91) | 72 | 68 | 4 |
| Flashcard (thẻ) | 8 (bộ 3, 19, 21, 22, 25, 36, 47, 88) | 53 | 50 | 3 |
| Sơ đồ tư duy (nút, tính cả nút tiêu đề nhánh) | 17 (bộ 1, 8, 11, 12, 14, 15, 17, 24, 29, 30, 31, 32, 35, 84, 85, 86, 89) | 373 | 360 | 13 |
| **Tổng** | | **498** | **478** | **20** |

Nội dung bài học được phủ:

- Bài ngắn (khoảng 1 phút) về mở Unity AI, khoá 8 và 9: bộ 1 đến 57.
- Bốn bài giảng dài (khoảng 11.000 đến 15.000 ký tự mỗi bài) của khoá "Nền tảng khoa học máy tính": lập trình thời kỳ đầu, hệ điều hành, mạng máy tính, giới thiệu học máy CS229: bộ 84 đến 91.

Bài ngắn ít thông tin nên AI khó sai. Con số đáng tin hơn về bài giảng thật là ở bốn bài dài.

## 3. Phân loại 20 mục có vấn đề

| Nhóm | Quiz | Flashcard | Sơ đồ | Tổng |
|---|---|---|---|---|
| A. Thêm chi tiết bài không nói | 0 | 2 | 4 | 6 |
| B. Sai so với bài | 2 | 0 | 3 | 5 |
| C. Nói quá, dùng thuật ngữ lệch, diễn đạt chưa chặt | 2 | 1 | 3 | 6 |
| D. Sơ đồ xếp sai nhánh | 0 | 0 | 3 | 3 |

## 4. Từng mục có vấn đề

### A. Thêm chi tiết bài không nói

| Bộ | Học liệu ghi | Bài học nói |
|---|---|---|
| Sơ đồ 1 (zh) | Dự án Unity MCP "miễn phí và **mã nguồn mở**" | "free Unity MCP Community Project from GitHub", không nhắc mã nguồn mở |
| Sơ đồ 15 (vi) | "Dự án **mã nguồn mở** miễn phí từ GitHub" | Như trên |
| Sơ đồ 89 (ja) | Người học gồm **sinh viên đại học và cao học** | Chỉ nói các trợ giảng là nghiên cứu sinh, và hỏi người học thuộc ngành nào |
| Sơ đồ 89 (ja) | Có người học **do công ty cử đi** | Chỉ nói có người đến từ doanh nghiệp ("Industry") |
| Flashcard 88, thẻ "タイムシェアリング" | Chia thời gian CPU thành **những lát rất ngắn** | "only allowed to utilize a small fraction of the computer's processor, memory". Kiến thức này đúng nhưng bài không nói |
| Flashcard 88, thẻ "カーネルパニック" | Hệ thống dừng **để bảo đảm an toàn** | Nhân hệ điều hành sập vì không còn cách phục hồi, không nhắc tới an toàn |

### B. Sai so với bài

| Bộ | Học liệu ghi | Bài học nói |
|---|---|---|
| Sơ đồ 89 | Tự động đọc **số tiền nhỏ** (小金額) | Đọc **số tiền ghi trên séc**: "checks that you write are processed by a learning algorithm that's learned to read the digits" |
| Sơ đồ 89 | Điều kiện đầu vào: lập trình, **chủ yếu MATLAB** | Chỉ cần viết được chương trình đơn giản. MATLAB hoặc Octave là công cụ dùng trong lớp |
| Sơ đồ 89 | Điều kiện đầu vào gồm hiểu **trị riêng** | Bài nói về vector riêng, và không biết cũng được: "if you're not quite sure that's fine too" |
| Quiz 90, câu 3 | Kiến trúc Von Neumann "giải quyết **triệt để** sự cồng kềnh trong việc **nạp chương trình**" (câu dẫn; đáp án vẫn đúng) | Vẫn phải nạp: "you still have to load the program and data into the computer". Von Neumann giải quyết việc cắm lại dây |
| Quiz 90, câu 10 | **MS-DOS** hay Windows đời đầu dễ gặp "màn hình xanh" (câu dẫn; đáp án vẫn đúng) | Màn hình xanh chỉ nói về Windows. MS-DOS chỉ được nói là hay làm sập hệ thống |

### C. Nói quá, thuật ngữ lệch, diễn đạt chưa chặt

| Bộ | Học liệu ghi | Nhận xét |
|---|---|---|
| Sơ đồ 84 | Khung dệt Jacquard là hình thức lập trình **cổ nhất** | Bài nói "**one of** the earliest forms" |
| Sơ đồ 84 | "Cấu trúc **PC** Von Neumann" | Bài nói máy tính nói chung, không phải máy tính cá nhân |
| Sơ đồ 85 | Baby (1948) là **PC** lưu chương trình đầu tiên | Baby không phải máy tính cá nhân. Bản dịch tiếng Nhật đang lưu cũng dùng "PC" cho "computer", nên lỗi có khả năng đến từ bước dịch |
| Quiz 87, câu 3 | Giảm thời gian rảnh của CPU "khi chạy nhiều chương trình" thì dùng **xử lý theo lô** | Ý "chạy nhiều chương trình" là của đa nhiệm. Đáp án vẫn là lựa chọn hợp lý duy nhất |
| Quiz 90, câu 11 | TCP đảm bảo tin cậy "**tuyệt đối**" | Bài chỉ nói TCP tin cậy hơn nhờ đánh số, xác nhận và gửi lại |
| Flashcard 47, thẻ về thời gian dùng thử | Muốn dùng tiếp thì "nhập thẻ tín dụng và đăng ký trả phí" | Thẻ tín dụng nhập khi **kích hoạt dùng thử**; hết dùng thử mới đăng ký trả phí. Thẻ gộp hai bước |

### D. Sơ đồ xếp sai nhánh

| Bộ | Vấn đề |
|---|---|
| Sơ đồ 84 | "IBM 402" (phổ biến thập niên 1940) nằm dưới nhánh "bảng cắm thay được (thập niên 1920)" |
| Sơ đồ 84 | "ENIAC" (1946) nằm dưới cùng nhánh đó |
| Sơ đồ 86 | Một nút về bảo vệ bộ nhớ nối vào **chính nó**, không nối với nhánh cha, nên đứng rời khỏi sơ đồ |

### Ngoài tính đúng sai: đáp án đúng dễ đoán

Ở quiz 90, đáp án đúng là lựa chọn **dài nhất ở cả 14/14 câu**. Học viên có thể đạt điểm cao bằng cách luôn chọn câu dài nhất. Quiz 91 là 6/15, quiz 87 là 0/6.

## 5. Giới hạn của lần kiểm này

- **Chưa đo được tác dụng của quy tắc "chỉ dùng nội dung bài"** (thêm ngày 09/12). Mọi bộ AI sinh đang có đều tạo trước ngày đó. Muốn đo phải sinh bộ mới, tức là cần credit Gemini.
- Transcript của các bài "Nền tảng khoa học máy tính" được tạo lại ngày 22/11, sau khi sinh học liệu ngày 21/11. Tôi đối chiếu với bản đang lưu.
- Bản dịch mà AI đã đọc lúc sinh không còn đủ (bài 2 và 3 không có bản tiếng Nhật được lưu), nên đối chiếu với bản gốc tiếng Anh.
- Đối chiếu với transcript, không nghe lại video. Nếu nhận dạng giọng nói sai, cả học liệu và lần chấm này đều sai theo.
- Nhật ký gọi AI chỉ có từ chiều 03/09. Các bộ tạo trước đó (1, 2, 3, 8, 9, 11, 12, 14, 15) được coi là do AI sinh dựa vào nội dung.
- Mẫu nhỏ: 2 video Unity ngắn (nội dung gần giống nhau) và 4 bài giảng dài.

## 6. Phát hiện thêm: dữ liệu nhập tay đang gây rủi ro khi demo

Các bộ dưới đây **do người tạo hoặc sửa tay**, không phải AI, nên không tính vào số liệu ở trên. Tôi chưa sửa gì.

| Bộ | Vấn đề | Đang gắn vào |
|---|---|---|
| Quiz 83 "Đề thi Tổng kết Chương 1", khoá Unity | **2 câu không có đáp án đúng** (nội dung câu hỏi bị cắt tại dấu phẩy); câu hỏi về HTTP, Docker, không liên quan bài | Chương 13 và bài 28 |
| Quiz 82, khoá Unity | Như trên, 2 câu không có đáp án đúng | Bài 27 |
| Quiz 80, khoá Unity | Như trên | Chưa gắn |
| Quiz 92 "test" | Câu hỏi là chuỗi ký tự vô nghĩa | Chương 13 |
| Quiz 57 | Có một câu giữ chỗ "Câu 7 / Đáp án A" | Chưa gắn |
| Sơ đồ 35 | Tiêu đề gốc có chữ "abc" | Bài 25 |
| Sơ đồ 31 | Có các nút rác ("gdfgsgfdfgs", "Nhánh mới 123123131") | Chưa gắn |
| Flashcard 21 | Thẻ bị lặp do thêm tay | Chưa gắn |
| Flashcard 79, khoá Unity | Từ vựng tiếng Anh, không liên quan khoá | Chưa gắn |

Nguyên nhân của các câu không có đáp án đúng ở quiz 80, 82, 83: file CSV nhập vào có dấu phẩy trong câu hỏi mà không đặt trong dấu ngoặc kép, nên các cột bị lệch. Chức năng nhập CSV (`QuizService.addQuestionsFromCsv`) vẫn nhận dòng đó dù cột đáp án đúng không khớp chữ A, B, C hay D nào, thay vì báo lỗi dòng. Lỗi này đã sửa và phát hành tối 13/12: dòng lệch cột hoặc đáp án không hợp lệ nay bị từ chối kèm lý do (flashcard CSV cũng vậy). Các câu hỏng đã lưu từ trước vẫn còn, cần sửa hoặc xoá tay.

Khoá Unity đang ở trạng thái đã xuất bản. Nên dọn các bộ này trước ngày 16/12.
