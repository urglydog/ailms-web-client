/**
 * Cấu hình giám sát bằng thị giác chạy NGAY TRÊN TRÌNH DUYỆT (MediaPipe) — giai đoạn B của "Giám sát thi v2".
 *
 * Mọi ngưỡng nằm ở đây, không rải số cứng. Các ngưỡng có ghi "khởi điểm" là giá trị ban đầu CHƯA hiệu chỉnh trên
 * dữ liệu thật; vì vậy BE đang xếp các loại vi phạm thị giác mới ở chế độ "chỉ ghi nhận" (không cộng số đếm tự nộp
 * bài) cho tới khi có bảng hiệu chỉnh — xem `PROCTORING_VIOLATION_TYPES_ADVISORY` ở BE.
 */

/** Đổi số này khi thay model/wasm để trình duyệt tải bản mới (các file được cache `immutable` 1 năm). */
export const VISION_ASSET_VERSION = 'v1';
const VISION_ASSET_BASE = `/mediapipe/${VISION_ASSET_VERSION}`;

export const VISION_PATHS = {
  /** Thư mục wasm do `scripts/copy-vision-assets.mjs` chép từ node_modules (không commit). */
  wasm: `${VISION_ASSET_BASE}/wasm`,
  faceLandmarker: `${VISION_ASSET_BASE}/models/face_landmarker.task`,
  objectDetector: `${VISION_ASSET_BASE}/models/efficientdet_lite0.tflite`,
} as const;

/**
 * Công tắc tổng. Mặc định TẮT: chỉ bật khi đặt `NEXT_PUBLIC_PROCTORING_VISION=on` (Vercel: bật riêng môi trường
 * Preview để thử trước). Tắt/đổi về khác `on` rồi deploy lại = quay về hoàn toàn đường face-api cũ.
 */
export const PROCTORING_VISION_ENABLED = process.env.NEXT_PUBLIC_PROCTORING_VISION === 'on';

export const PROCTORING_THRESHOLDS = {
  // --- Nhịp quét ---
  /** Face Landmarker ~5 khung/giây. */
  landmarkerIntervalMs: 200,
  /** Nhịp hạ xuống khi máy yếu (xử lý trung bình 1 khung > slowAvgMs trong slowWindowMs). */
  slowIntervalMs: 500,
  slowAvgMs: 120,
  slowWindowMs: 10_000,
  /** Object Detector mỗi 3 giây. */
  objectIntervalMs: 3_000,
  /** Số lần phát hiện liên tiếp (~6 giây) mới coi là có vật thể. */
  objectConsecutive: 2,
  /** Số lần quét lỗi liên tiếp thì coi là hỏng nặng và rơi về face-api. */
  fatalConsecutiveErrors: 5,

  // --- Có mặt / nhiều người ---
  noFaceMs: 3_000,
  multiFaceMs: 2_000,

  // --- Hiệu chỉnh cá nhân (baseline) ---
  calibrationMs: 10_000,
  calibrationMinSamples: 15,

  // --- Quay đầu (độ lệch so với baseline, đơn vị độ) — khởi điểm ---
  headYawDeg: 25,
  headPitchDeg: 20,
  headTurnedMs: 2_000,

  // --- Ánh mắt — khởi điểm ---
  // Hạ ngưỡng sau lần thử 29/11/2026: khi đầu đứng yên và chỉ liếc mắt, các độ lệch nhỏ hơn ngưỡng cũ (0.18 / 0.35 / 0.40)
  // nên không bắt được; chỉ khi xoay đầu mới đủ. Tín hiệu chỉ ghi nhận cho giảng viên nên ưu tiên bắt được rồi hiệu chỉnh.
  /** Độ lệch tỉ lệ vị trí mống mắt trong mắt (0..1). */
  gazeRatioDelta: 0.1,
  /** Độ lệch điểm blendshape eyeLook* (0..1). */
  gazeBlendDelta: 0.2,
  /** Một tín hiệu đơn lẻ vượt ngưỡng nhân hệ số này cũng đủ để báo (không cần cả hai cùng vượt). */
  gazeStrongFactor: 2,
  /** Mức tăng của điểm nhìn xuống so với baseline (thường là điện thoại/tài liệu trên bàn). */
  gazeDownDelta: 0.25,
  gazeAwayMs: 3_000,
  /** Điểm chớp mắt trung bình trên mức này thì bỏ qua khung. */
  blinkScore: 0.5,

  // --- Mấp máy môi — khởi điểm ---
  mouthWindowMs: 3_000,
  mouthMinCrossings: 4,
  mouthMinAmplitude: 0.12,
  /** Dải trễ quanh mức giữa, tính theo tỉ lệ biên độ, để nhiễu nhỏ không bị đếm là dao động. */
  mouthHysteresis: 0.15,
  /** Mic có tiếng trong khoảng này thì coi là "đang có giọng nói". */
  voiceWindowMs: 3_000,
  // Nhận biết tiếng nói (xem voice.ts): ngưỡng tối thiểu/tối đa trên thang ±128, tốc độ nhích sàn nhiễu mỗi lần đo (500ms).
  voiceMinRms: 3.5,
  voiceMaxThreshold: 10,
  voiceFloorRise: 0.002,
  /** Lịch sử 10 lần đo (~5 giây), cần ít nhất 6 mẫu mới kết luận. */
  voiceHistorySamples: 10,
  voiceHistoryMinSamples: 6,
  // "Có âm thanh nhưng không thấy môi mấp máy" (loa điện thoại, người khác nói): cần có tiếng ở ≥ 60% lịch sử, kéo dài ≥ 2 giây.
  soundRatio: 0.6,
  soundSustainedMs: 2_000,

  // --- Vật thể (COCO) ---
  /** Bộ nhận diện trả về mọi kết quả từ mức này (thấp) để bảng chẩn đoán thấy điểm thật; ngưỡng GHI NHẬN là 2 giá trị dưới. */
  objectDetectorFloor: 0.2,
  /** Hạ từ 0.5 vì lần thử thực tế (29/11/2026) chưa bắt được điện thoại/sách; tín hiệu chỉ ghi nhận cho giảng viên và cần 2 lần quét liên tiếp. */
  phoneScore: 0.4,
  bookScore: 0.4,

  /** Mỗi loại tối đa 1 lần ghi vi phạm / khoảng này. */
  emitThrottleMs: 20_000,
} as const;

export type ProctoringThresholds = typeof PROCTORING_THRESHOLDS;
