# Bàn giao: cải tiến và test AI giám sát thi

Ngày viết: 12/12/2026. **Chưa phân công người làm.** Đọc trước: [bộ tiêu chí](TIEU_CHI_KIEM_SOAT_AI.md) mục 2 và 3.5.

**Nguyên tắc chung:** AI chỉ **chỉ chỗ đáng xem lại**. Kết luận gian lận, trừ điểm hay hủy bài luôn do giảng viên quyết định.

## 1. Hệ thống đang chạy thế nào

| Lớp | Làm gì | Ảnh hưởng |
|---|---|---|
| Trình duyệt (MediaPipe) | Ánh mắt, môi, tiếng nói, điện thoại, sách | Chỉ để tham khảo, không cộng vào số vi phạm |
| Trình duyệt (luật cố định) | Chuyển tab, thoát toàn màn hình... | Cộng vào số vi phạm |
| Gemini đọc ảnh webcam | Đếm người, hướng nhìn. Gửi ngẫu nhiên, và gửi thêm khi trình duyệt thấy bất thường | `NO_FACE`, `MULTIPLE_FACES`, `GAZE_AWAY` **cộng vào số vi phạm** |
| Gemini chấm rủi ro | Một lần lúc nộp bài, từ số lượng từng loại vi phạm | Hiện mức LOW, MEDIUM, HIGH cho giảng viên |
| Giảng viên | Xem video, xác nhận, đánh dấu báo nhầm, sửa điểm, hủy bài | Quyết định cuối, có nhật ký |

**Phần đã tốt, giữ nguyên:**
- Trước khi thi có trang quy định, nói rõ có ghi hình và gửi khung hình tới Google.
- AI lỗi thì không tính là vi phạm.
- Ảnh không rõ hướng nhìn chỉ ghi gợi ý, không cộng vi phạm.
- Cùng một loại vi phạm trong 20 giây chỉ ghi một lần.

## 2. Vấn đề cần sửa

| # | Vấn đề | Nơi sửa | Ưu tiên |
|---|---|---|---|
| 1 | Đủ số vi phạm (mặc định 3) thì bài **tự nộp**, kể cả khi vi phạm do Gemini đọc ảnh. Cúi xuống nháp vài lần cũng có thể bị nộp bài trước khi có người xem | `ProctoringSettings`, `QuizService.recordViolation` | 1 |
| 2 | AI chấm rủi ro bị lỗi thì ghi **LOW**, dễ hiểu nhầm là "đã kiểm, an toàn" | `app/api/proctoring.py`, `assess_risk`; màn giảng viên | 1 |
| 3 | Video thi được lưu và mở bằng **đường dẫn cố định**, không có hạn. Code chưa có đường dẫn tạm thời | `StorageService`, `InstructorProctoringController` | 1 |
| 4 | Chưa tìm thấy **thời hạn lưu** và việc tự xóa video thi | BE, job định kỳ | 1 |
| 5 | Trang quy định có thông báo, nhưng chưa có ô đồng ý riêng, chưa nói lưu bao lâu, chưa có cách thi khác cho người không dùng được camera | Trang thi, BE lưu thời điểm đồng ý | 2 |
| 6 | Một ảnh duy nhất đủ để ghi vi phạm. Ảnh đó không được lưu riêng, giảng viên phải dò lại trong video | `QuizService.analyzeProctorFrame` | 2 |
| 7 | Ảnh gửi Gemini giữ nguyên độ phân giải webcam | Trang thi, `sendProctorFrame` | 2 |
| 8 | Ngưỡng nhận biết là giá trị khởi điểm, **bảng hiệu chỉnh còn trống** | `lib/proctoring/vision/config.ts`, [checklist](../../feat/proctoring/CHECKLIST_NGHIEM_THU_GIAI_DOAN_B.md) | 2 |
| 9 | Mức rủi ro do AI tự suy ra từ số đếm, hỏi lại có thể ra mức khác | `assess_risk` | 3 |

**Về mục 3:** file lồng tiếng trong kho lưu trữ mở được mà không cần đăng nhập. Chưa thử với video thi. Cần kiểm tra ngay: sao chép đường dẫn một video thi **do nhóm tự quay**, mở ở cửa sổ ẩn danh. Nếu xem được thì đây là lỗi riêng tư phải sửa đầu tiên.

## 3. Cách sửa, theo thứ tự

1. **Không để AI tự nộp bài.** Thêm `NO_FACE`, `MULTIPLE_FACES`, `GAZE_AWAY` vào danh sách chỉ ghi nhận. Có thể đổi bằng biến môi trường `PROCTORING_VIOLATION_TYPES_ADVISORY`, không cần sửa code Java. Khi đặt biến này phải **ghi đủ cả danh sách cũ**, vì giá trị mới thay thế hoàn toàn:

   ```text
   EYE_GAZE_AWAY,LIP_MOVEMENT,TALKING_DETECTED,PHONE_DETECTED,BOOK_DETECTED,SOUND_DETECTED,GAZE_UNKNOWN,NO_FACE,MULTIPLE_FACES,GAZE_AWAY
   ```

   `be/docker-compose.yml` **chưa chuyển biến này** vào container `backend`, nên phải thêm một dòng ở đó, nếu không thì đặt trong `.env` sẽ không có tác dụng. Việc này đổi cách chấm thi nên **cần nhóm và cô thống nhất trước**. Giao diện cũng phải thôi báo "Cảnh báo x/3" cho các loại này.
2. **Thêm mức "Chưa đánh giá được"** (`UNKNOWN`) khi AI lỗi hoặc trả về mức lạ. Màn giảng viên hiện màu xám, không hiện như LOW.
3. **Video thi chỉ xem bằng đường dẫn tạm thời**, ví dụ hết hạn sau 15 phút, và chỉ tạo cho giảng viên của khóa hoặc quản trị viên. Kho chứa video thi phải để riêng tư.
4. **Thời hạn lưu:** đề xuất 30 ngày sau khi hết hạn khiếu nại, rồi tự xóa video. Giữ lại kết luận và nhật ký duyệt. Lượt đang khiếu nại thì chưa xóa.
5. **Bước đồng ý:** một ô đánh dấu riêng, nêu rõ ghi gì, gửi cho ai, lưu bao lâu, ai được xem. Lưu thời điểm đồng ý. Người không dùng camera thì liên hệ giảng viên để thi cách khác.
6. **Hai ảnh mới tính:** khi ảnh đầu bất thường, chụp thêm một ảnh sau khoảng 10 giây; cả hai cùng kết quả mới ghi. Phải phù hợp với khoảng cách tối thiểu 10 giây giữa hai ảnh ở BE.
7. **Thu nhỏ ảnh** về chiều ngang 640 điểm trước khi gửi, rồi đo lại xem kết quả có kém đi không.
8. **Mức rủi ro tính bằng công thức cố định** từ số vi phạm đã trừ báo nhầm. AI chỉ viết phần giải thích. Như vậy cùng dữ liệu luôn ra cùng mức.

Không làm trong đợt này: nhận dạng danh tính bằng khuôn mặt. Đây là dữ liệu sinh trắc học, cần duyệt riêng.

## 4. Bộ test

| Bộ | Cỡ mẫu | Đo |
|---|---|---|
| Ảnh webcam | 150 ảnh: 60 bình thường, 30 nhìn chỗ khác, 30 không có người, 30 có từ hai người | Báo nhầm, bỏ sót từng loại |
| Điều kiện khó | Lấy trong 150 ảnh: thiếu sáng, ngược sáng, đeo kính, cúi viết nháp, camera lệch | Chênh lệch giữa các nhóm |
| Phiên thi giả | 10 phiên: 5 làm nghiêm túc, 5 cố tình vi phạm theo kịch bản | Số bài bị tự nộp oan; giảng viên có nhận ra đúng không |
| Ổn định | 20 ảnh, mỗi ảnh 3 lần | Tỉ lệ ra cùng kết quả |
| AI lỗi | Ngắt AI ở **local** | Vẫn thi và nộp được, mức rủi ro là "Chưa đánh giá được" |

**Đạt khi:**

| Chỉ số | Mục tiêu |
|---|---|
| Phiên nghiêm túc bị AI làm tự nộp | 0 |
| Báo nhầm trên ảnh bình thường | ≤ 5% |
| Bỏ sót "không có người", "nhiều người" | ≤ 10% |
| Chênh lệch báo nhầm giữa các nhóm | ≤ 5 điểm phần trăm |
| Video thi mở được khi chưa đăng nhập | 0 |

Với 60 ảnh bình thường, mỗi ảnh sai là khoảng 1,7%, nên phải ghi kèm số mẫu và khoảng tin cậy.

**Quy định về ảnh:**
- Chỉ dùng ảnh của người đã đồng ý **bằng văn bản**. Không dùng ảnh của người thi thật.
- Không đưa ảnh lên GitHub. Trong repo chỉ lưu bảng kết quả, mã ảnh và mã SHA-256.
- Xóa ảnh sau khi bảo vệ xong, trừ khi người trong ảnh đồng ý giữ lâu hơn.

Lưu kết quả theo [quy định test](../Test/QUY_DINH_TEST_AI.md), thư mục `evals/proctoring/`.

## 5. Khi làm xong, gửi lại

- Tên nhánh, mã commit, link PR.
- Bảng hiệu chỉnh ngưỡng đã điền.
- Bảng kết quả theo từng nhóm điều kiện, kể cả phần chưa đạt.
- Quyết định của nhóm và cô về việc tự nộp bài.
