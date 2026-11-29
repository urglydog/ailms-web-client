# Tổng kết nâng cấp giám sát thi (Proctoring v2) — web

> Ngày: 29–30/11/2026. Dùng để bổ sung vào báo cáo khóa luận. Số liệu "đã đo" là kết quả thử trên Production bằng webcam thật;
> số liệu "ước tính" là suy ra từ cấu hình, chưa đo.

## 1. Mục tiêu và ràng buộc

Bài thi giám sát trước đây chỉ có: nhận diện khuôn mặt cơ bản ở trình duyệt (`face-api`: mất mặt, nhiều người, quay đầu), kiểm tra khung hình định kỳ bằng Gemini Vision và các tín hiệu hành vi (chuyển tab, thoát toàn màn hình, DevTools, copy/paste...). Mục tiêu nâng cấp:

1. Bắt được hướng nhìn của mắt, điện thoại, sách trong khung hình.
2. Bắt nói chuyện bằng khẩu hình miệng kết hợp micro; bắt âm thanh bất thường.
3. Giảm số lần gọi Gemini (tốn quota và chi phí).
4. **Không làm server nặng thêm**: VPS 2 nhân, 3,7 GB RAM, không GPU, đang dùng swap.

Quyết định kiến trúc: **edge AI**. Toàn bộ phân tích hình ảnh/âm thanh mới chạy ngay trên trình duyệt của học viên (WebAssembly), server chỉ nhận các sự kiện nhỏ. Không cài YOLO/DeepFace/torch lên server. Có lợi thêm là không gửi luồng video liên tục (tốt cho quyền riêng tư).

## 2. Tính năng đã thêm

### 2.1 Phát hiện phía trình duyệt (MediaPipe)

| Tín hiệu | Cách phát hiện | Ghi nhận |
|---|---|---|
| Không thấy mặt / nhiều người | Face Landmarker, 5 khung/giây; mất mặt > 3 giây, nhiều mặt > 2 giây | Gửi 1 khung hình cho Gemini xác minh ở server (như cũ) |
| Quay đầu | Góc yaw/pitch từ ma trận biến đổi, so với tư thế ngồi của chính học viên (hiệu chỉnh 10 giây đầu); lệch > 25°/20°, kéo dài 2 giây | Gemini xác minh |
| Ánh mắt rời màn hình | Vị trí mống mắt (478 điểm mốc) + điểm blendshape `eyeLook*`; chỉ xét khi đầu không quay | Gợi ý |
| Mấp máy môi | Điểm `jawOpen` theo cửa sổ 3 giây, đếm số lần mở/khép (ngáp một lần không tính) | Gợi ý |
| Nói chuyện | Môi mấp máy + micro có tiếng | Gợi ý |
| Có âm thanh bất thường (không thấy môi mấp máy) | Micro có tiếng ≥ 60% trong ~5 giây, kéo dài ≥ 2 giây; tắt cho cả phiên nếu nền ồn từ đầu (quán cà phê, công trường) | Gợi ý |
| Điện thoại, sách | EfficientDet-Lite0 (COCO, lớp `cell phone`, `book`), quét mỗi 2 giây; điện thoại thấy 2/3 lần quét, sách 2/5 lần quét | Gợi ý |

"Gợi ý" nghĩa là lưu cho giảng viên xem nhưng **không cộng vào số vi phạm và không gây tự nộp bài**, vì các ngưỡng chưa được hiệu chỉnh trên dữ liệu thật; một lần báo nhầm không được phép làm học viên mất bài.

### 2.2 Độ tin cậy và an toàn khi vận hành

- **Cờ bật/tắt** `NEXT_PUBLIC_PROCTORING_VISION` (mặc định tắt); tắt là quay về hoàn toàn đường cũ.
- **Tự quay về `face-api`** nếu trình duyệt không chạy được MediaPipe (không tải được model/wasm, không có WebAssembly, lỗi khung hình liên tiếp ≥ 5). Học viên không bị chặn và không thấy lỗi.
- **Fail-open**: mỗi bộ phát hiện bọc lỗi riêng; lỗi ở ánh mắt/miệng không làm mất cảnh báo mất mặt.
- **Tự hạ nhịp quét** khi máy chậm (xử lý trung bình > 120 ms/khung trong 10 giây).
- **Tự host** model (3,76 MB + 4,60 MB) và wasm (14,7 MB), cache 1 năm, đường dẫn có số phiên bản.
- **Bảng chẩn đoán** `?pvdebug=1` trên màn thi: chế độ v2/legacy, lý do rơi về cũ, fps, độ lệch đầu/mắt, mức mic, điểm vật thể. Cần vì mở DevTools lúc thi bị tính là vi phạm.

### 2.3 Phía BE (Spring Boot)

- **Whitelist** loại vi phạm (trước đây nhận mọi chuỗi); tắt nhanh bằng `PROCTORING_VIOLATION_TYPES_ENFORCE=false`.
- **Loại "chỉ ghi nhận"** (`PROCTORING_VIOLATION_TYPES_ADVISORY`): lưu cho giảng viên, AI chấm rủi ro vẫn tính, nhưng không tăng số đếm.
- **Gọi Gemini bền hơn**: `RestTemplate` riêng có timeout (kết nối 2 giây, đọc 8 giây), giới hạn đồng thời (mặc định 8), fail-open; không còn giữ kết nối DB trong lúc chờ Gemini (trước đây mỗi lượt giữ 1 kết nối 1–3 giây, pool 20).
- **Nhãn chấm rủi ro** của tín hiệu mới có đuôi "gợi ý, chưa được xác minh", để Gemini không diễn đạt gợi ý độ tin cậy thấp thành "bằng chứng trực tiếp".
- **`violationCount`** trong phản hồi bắt đầu bài: vào làm tiếp bài dở dang thì số vi phạm hiển thị đúng.

### 2.4 Trang giảng viên

- 7 nhãn vi phạm mới (4 ngôn ngữ), phần chi tiết bấm mở được.
- Tín hiệu gợi ý có nhãn "Gợi ý", gộp các dòng cùng loại/cùng phiên cách nhau ≤ 60 giây thành "×n" kèm khoảng thời gian; dòng giải thích số gợi ý không tính điểm.
- Tách theo **phiên làm bài**: khi học viên thoát ra vào lại, video ghi lại từ đầu nên các mốc phiên trước không còn khớp video; hiển thị tiêu đề riêng và không tua video cho phiên trước.
- Sửa lỗi danh sách bị ép co, chữ chồng chéo khi có nhiều dòng.

### 2.5 Giảm số lần gọi Gemini (ước tính)

Chu kỳ ngẫu nhiên giãn từ 30–60 giây (trung bình 45) sang 60–120 giây (trung bình 90): khoảng **13 → 7 lần mỗi 10 phút** mỗi học viên. Cộng thêm lùi nhịp (20 giây → tối đa 5 phút) khi BE bỏ qua lượt quét. Con số này **chưa đo bằng Network** trên Production.

## 3. Kết quả thử nghiệm thực tế (29/11/2026, webcam laptop, có đeo kính)

| Tình huống | Kết quả |
|---|---|
| Che camera | Bắt được (qua Gemini xác minh) |
| Quay đầu, cúi xuống | Bắt được |
| Ngáp một lần | Không báo (đúng) |
| Mấp máy môi, nói chuyện (môi + tiếng) | Bắt được, sau khi sửa ngưỡng mic |
| Điện thoại | Bắt được, kể cả lộ một góc (độ tin cậy 41–50%) sau khi chuyển bộ nhận diện sang CPU |
| Sách | Bắt được khi lộ phần lớn bìa; điểm chập chờn (0,3 rồi về 0) nên phải đếm theo cửa sổ |
| Liếc mắt khi đầu đứng yên | **Không bắt được** — giới hạn thật: mắt nhỏ, kính, chất lượng webcam. Chấp nhận, không đầu tư thêm |
| Âm thanh bất thường (TikTok kề loa) | **Chưa đo được**: lúc test BE chưa phát hành bản nhận loại này. Cần test lại |
| Nhiều người trong khung | Chưa test |

## 4. Lỗi đã gặp và bài học

1. **Bộ nhận diện vật thể trả kết quả rỗng trên GPU**: model `int8` (lượng tử hóa) không chạy đúng với GPU delegate nhưng không báo lỗi (65 lượt quét, điểm luôn 0). Chuyển sang CPU là chạy. Bài học: cần số liệu chẩn đoán thật, không đoán.
2. **Ngưỡng mic cố định quá cao** (25/128): chỉ bắt khi nói rất to. Ngưỡng thích nghi nhưng không có trần lại bị "sàn nhiễu" kéo lên khi nói liên tục (~25 giây). Sửa bằng ngưỡng có trần.
3. **Điểm nhận diện chập chờn**: đòi "liên tiếp" thì không bao giờ đủ; chuyển sang "k trong n lần quét".
4. **Mốc thời gian lệch khi vào lại bài** (video ghi lại từ đầu): tách phiên.
5. **Giao diện**: dòng `overflow-hidden` trong khung cuộn flex bị ép co, cắt chữ.
6. **Phát hành chưa đủ**: FE có tính năng mà BE chưa phát hành thì tín hiệu bị từ chối âm thầm (lỗi 400). Cần phát hành BE trước, bật cờ FE sau.
7. **Quy trình BE**: lệnh `docker compose up --build` trong tài liệu cũ không build lại gì vì backend chạy image dựng sẵn; phải theo quy trình phát hành (jar → image → tạo lại container).

## 5. Hạn chế đã biết (nên nêu trong báo cáo)

- Tín hiệu mới chỉ mang tính **gợi ý**, chưa được hiệu chỉnh; bảng hiệu chỉnh ngưỡng (`CHECKLIST_NGHIEM_THU_GIAI_DOAN_B.md`) chưa được điền.
- **Lỗ hổng có sẵn** (chưa sửa): trang thi quyết định "có giám sát" chỉ dựa vào `proctored=true` trên địa chỉ; học viên sửa địa chỉ là vào thi không camera. Cần lấy trạng thái từ máy chủ.
- **Xác minh danh tính** (đăng ký/so khớp khuôn mặt chống thi hộ) chưa làm; cần migration và xử lý dữ liệu sinh trắc học (Nghị định 13/2023).
- Chưa kiểm thử trên Safari iOS/iPadOS, Chrome Android và máy cấu hình yếu.
- Mô hình chạy ở client nên người am hiểu có thể can thiệp; video bằng chứng và kiểm tra Gemini phía server là lớp bù.
- `face-api` vẫn còn trong dự án làm đường lui, chưa gỡ.
- App mobile chưa có thị giác trên thiết bị (xem kế hoạch mobile).

## 6. Mã nguồn

| Repo | Nội dung chính | PR / nhánh |
|---|---|---|
| `be` | Giai đoạn A: whitelist, timeout, giới hạn đồng thời, ngoài giao dịch, loại chỉ ghi nhận | #258 |
| `be` | `violationCount` khi bắt đầu/tiếp tục lượt thi | #259 |
| `be` | Loại `SOUND_DETECTED`, nhãn gợi ý cho AI chấm rủi ro | #260 |
| `fe` | Giai đoạn B: MediaPipe, hàm thuần + test, hook, trang thi, i18n | #320 |
| `fe` | Bảng chẩn đoán, sửa trang giảng viên, số đếm khi vào lại bài, tinh chỉnh ngưỡng (mic, vật thể, ánh mắt), tiếng riêng | các nhánh `feat/proctoring-c-fixes` … `g-final-tuning` |
| `fe` | Tách tín hiệu gợi ý khỏi vi phạm tính điểm, gộp dòng | #326 |

Kiểm thử: BE `mvn clean verify` 1.291 test đạt; FE 79 test hàm thuần (chạy bằng bộ chạy tối giản trên server, vitest thật chạy ở CI), `tsc` và lint sạch.

## 7. Cấu hình

- FE (Vercel): `NEXT_PUBLIC_PROCTORING_VISION=on` (cần deploy lại để có hiệu lực).
- BE (biến môi trường, đều có mặc định; hiện chưa ánh xạ trong `docker-compose.yml`): `PROCTORING_VIOLATION_TYPES_ENFORCE`, `PROCTORING_VIOLATION_TYPES_ADVISORY`, `PROCTORING_FRAME_MAX_CONCURRENT`, `PROCTORING_FRAME_CONNECT_TIMEOUT_MS`, `PROCTORING_FRAME_READ_TIMEOUT_MS`.
- Quay lui: FE xóa biến rồi deploy lại; BE `docker tag lms-backend:prev lms-backend:prod` rồi tạo lại container (không có migration).
