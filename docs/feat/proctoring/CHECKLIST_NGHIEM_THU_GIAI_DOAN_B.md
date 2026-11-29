# Nghiệm thu Giai đoạn B — Giám sát thi v2: thị giác chạy trên trình duyệt (FE)

> Phạm vi: **chỉ repo `fe`**. Không đổi BE, ai-worker, mobile, DB.
> Nhánh: `feat/proctoring-b-fe-vision` (tách từ `develop`).
> Điều kiện để BẬT trên production: PR BE Giai đoạn A (`feat/proctoring-a-be-hardening`) đã merge và phát hành.
> Mã FE **tắt mặc định** nên có thể merge trước; chưa bật cờ thì hành vi y hệt cũ.

## Thay đổi

| File | Nội dung |
|---|---|
| `lib/proctoring/vision/*.ts` (mới) | Hàm thuần: hướng đầu (`headPose`), ánh mắt (`gaze`), mấp máy môi (`mouth`), vật thể (`objects`), gộp tín hiệu (`fusion`), baseline (`calibration`), bộ đếm (`timing`), cấu hình + ngưỡng (`config`), tải MediaPipe (`loadVision`) và 8 file `*.test.ts` |
| `hooks/useProctoringVision.ts` (mới) | Vòng lặp khung hình ~5 khung/giây, tự hạ nhịp nếu máy chậm, mỗi bộ phát hiện cô lập lỗi riêng |
| `app/(student)/exam/[quizId]/page.tsx` | Chọn chế độ `v2`/`legacy`; hook v2; backoff gửi khung hình khi BE bỏ qua lượt quét; thông báo nhẹ cho tín hiệu mới; chu kỳ Gemini 60–120 giây ở chế độ v2 |
| `app/instructor/proctoring/attempts/[attemptId]/page.tsx` | Hiện 7 loại vi phạm mới (kèm phần chi tiết bấm mở) |
| `lib/api/quizzes.ts` | Thêm 7 loại vào `ViolationType` |
| `messages/{vi,en,ja,zh}.json` | +16 khóa mỗi file (nhãn vi phạm, thông báo, trạng thái camera) |
| `package.json`, `package-lock.json` | Thêm `@mediapipe/tasks-vision@1.2.3` (ghim cứng) + script `postinstall` |
| `scripts/copy-vision-assets.mjs` | Chép wasm vào `public/mediapipe/v1/wasm` lúc cài (không commit). Không bao giờ làm hỏng bước cài |
| `public/mediapipe/v1/models/` | `face_landmarker.task` (3,76 MB), `efficientdet_lite0.tflite` (4,60 MB) — tải từ kho model chính thức của Google |
| `next.config.ts`, `.gitignore` | Header cache 1 năm cho `/mediapipe/*`; bỏ qua thư mục wasm |

Không gỡ `@vladmandic/face-api`: giữ làm đường lui (gỡ ở một PR riêng sau khi v2 chạy ổn định).

## Bật / tắt / quay lui

- **Bật:** Vercel → Settings → Environment Variables → `NEXT_PUBLIC_PROCTORING_VISION` = `on`. Nên bật ở **Preview** trước, Production bật sau khi nghiệm thu. Phải deploy lại để có hiệu lực (biến `NEXT_PUBLIC_*` được nhúng lúc build).
- **Tắt/quay lui:** xóa biến hoặc đặt khác `on`, deploy lại (khoảng vài phút) → quay về hoàn toàn đường face-api cũ. Hoặc revert PR.
- **Tự quay về:** nếu trình duyệt không chạy được MediaPipe (không tải được model/wasm, WebAssembly không hỗ trợ, lỗi khung hình liên tiếp ≥ 5), trang thi tự rơi về face-api, học viên không bị chặn và không thấy lỗi.
- **Tín hiệu mới ở chế độ "chỉ ghi nhận"** (do BE giai đoạn A): `EYE_GAZE_AWAY`, `TALKING_DETECTED`, `LIP_MOVEMENT`, `PHONE_DETECTED`, `BOOK_DETECTED` được lưu cho giảng viên nhưng **không cộng số đếm, không gây tự nộp bài** cho tới khi đặt `PROCTORING_VIOLATION_TYPES_ADVISORY` rỗng ở BE.

## Checklist kiểm thử chức năng

Chuẩn bị: một quiz bật giám sát, tài khoản học viên, webcam + micro, trang Preview đã bật cờ. Mở DevTools → Network + Console.

**A. Cờ tắt (hồi quy — phải y hệt cũ)**

| # | Làm gì | Kết quả đúng |
|---|---|---|
| A1 | Vào bài thi (Production hoặc Preview tắt cờ) | Network KHÔNG có request tới `/mediapipe/`; badge camera và Gemini 30–60 giây như cũ |
| A2 | Che camera > 6 giây | Badge "KHÔNG THẤY KHUÔN MẶT", sau đó Gemini xác minh và ghi `NO_FACE` |

**B. Cờ bật — tải và khởi động**

| # | Làm gì | Kết quả đúng |
|---|---|---|
| B1 | Vào màn quy định, quan sát Network | Tải `vision_wasm_internal.wasm` (~14,7 MB), `face_landmarker.task`, từ `/mediapipe/v1/…`; lần sau lấy từ cache. Ghi lại dung lượng và thời gian tải ở mạng Fast 4G |
| B2 | Bấm bắt đầu thi | Badge "Camera giám sát AI (bình thường)"; Console có dòng `[Proctoring] blendshape khả dụng … jawOpen= true` (chỉ ở môi trường dev) |

**C. Cờ bật — từng tình huống** (ngồi thẳng, nhìn màn hình 10–15 giây đầu để hiệu chỉnh)

| # | Làm gì | Kết quả đúng |
|---|---|---|
| C1 | Ngồi bình thường 3 phút, chớp mắt, gõ phím | Không có cảnh báo |
| C2 | Che camera > 3 giây | Badge `NO_FACE`, rồi Gemini xác minh (Network: `proctor-frame`) |
| C3 | Hai người vào khung > 2 giây | Badge nhiều người, Gemini xác minh |
| C4 | Quay đầu ~30° sang một bên > 2 giây | Badge quay đầu, Gemini xác minh; quay lại thì hết |
| C5 | Giữ đầu thẳng, liếc mắt sang trái/phải > 3 giây | Thông báo nhẹ + dòng `EYE_GAZE_AWAY` ở trang giảng viên; **số vi phạm không tăng** |
| C6 | Nhìn xuống bàn > 3 giây | Như C5 |
| C7 | Nói to liên tục 5 giây | Có `TALKING_DETECTED` (và `AUDIO_VOICE_DETECTED` cũ) |
| C8 | Mấp máy môi, không phát tiếng | `LIP_MOVEMENT` |
| C9 | Ngáp một lần | KHÔNG có cảnh báo |
| C10 | Cầm điện thoại trước camera ~6 giây | `PHONE_DETECTED` kèm độ tin cậy trong phần chi tiết |
| C11 | Đặt cuốn sách trước camera ~6 giây | `BOOK_DETECTED` |
| C12 | Đeo kính, thiếu sáng, ngược sáng | Ghi lại tỉ lệ báo nhầm vào bảng hiệu chỉnh (mục dưới) |

**D. Chịu lỗi (bắt buộc trước khi bật Production)**

| # | Làm gì | Kết quả đúng |
|---|---|---|
| D1 | DevTools → chặn request `/mediapipe/*`, tải lại trang thi | Vẫn vào thi được; Console có `[Proctoring] MediaPipe không khởi tạo được, dùng face-api`; badge và Gemini chạy như cũ |
| D2 | Tắt mạng giữa bài | Bài thi không đứng; nhịp gửi Gemini lùi dần (20 giây → 5 phút) |
| D3 | Từ chối camera | Hành vi như cũ |
| D4 | Dừng `lms_ai_api` trên server rồi tiếp tục thi 1–2 phút | Bài thi không lỗi; không có vi phạm "ma" |

**E. Thiết bị** (ghi kết quả từng dòng: chạy v2 hay tự rơi về cũ, có giật không)

Chrome Windows · Chrome macOS · Edge · Firefox · Safari macOS · Chrome Android · Safari iOS/iPadOS · một laptop yếu (RAM ≤ 8 GB, không GPU rời).

**F. Số lần gọi Gemini và hiệu năng**

| # | Cách đo | Kỳ vọng |
|---|---|---|
| F1 | Network, lọc `proctor-frame`, thi 10 phút khi ngồi bình thường | Cờ tắt ≈ 13 lần; cờ bật ≈ 7 lần |
| F2 | Performance panel 60 giây trong lúc thi | CPU tab < 40%, chọn đáp án không giật; máy yếu thì Console báo `hạ nhịp quét` |

**G. Giảng viên**

| # | Làm gì | Kết quả đúng |
|---|---|---|
| G1 | Mở trang chi tiết lượt thi có các tín hiệu mới | Nhãn đúng ngôn ngữ giao diện; bấm dòng thì tua video và hiện phần chi tiết |

## Bảng hiệu chỉnh ngưỡng (điền sau khi thử thực tế)

Ngưỡng ở `lib/proctoring/vision/config.ts` là **giá trị khởi điểm chưa hiệu chỉnh**. Điền bảng này rồi mới đề xuất tắt chế độ "chỉ ghi nhận" ở BE.

| Tình huống | Ngưỡng hiện tại | Báo đúng | Báo nhầm | Bỏ sót | Đề xuất |
|---|---|---|---|---|---|
| Quay đầu (yaw / pitch) | 25° / 20° | | | | |
| Ánh mắt ngang (tỉ lệ / blendshape) | 0,18 / 0,35 | | | | |
| Ánh mắt xuống | +0,40 | | | | |
| Mấp máy môi | 4 lần đổi trạng thái, biên độ 0,12 | | | | |
| Điện thoại / sách | 0,5 / 0,5, 2 lần liên tiếp | | | | |

## Ngoài phạm vi (cố ý chưa làm)

- Xác minh danh tính (đăng ký/so khớp khuôn mặt, `@vladmandic/human`) — Giai đoạn C, cần duyệt riêng (migration, sinh trắc học).
- Gỡ `@vladmandic/face-api` và model cũ — PR riêng sau khi v2 ổn định.
- App mobile — chỉ sau khi web nghiệm thu xong.
