/**
 * Tín hiệu khuôn mặt cho lớp phủ giám sát thi (ProctorOverlay) — toàn bộ là hàm/lớp THUẦN (không
 * đụng DOM, không đụng MediaPipe) để kiểm thử được mà không cần camera.
 *
 * Dữ liệu vào lấy từ MediaPipe Face Landmarker: 478 điểm (kể cả tròng mắt) + blendshape (điểm
 * 0..1 cho từng cử động mặt: liếc mắt, mở hàm...). Mọi ngưỡng gom ở đầu file để chỉnh sau khi test
 * thật trên nhiều thiết bị/ánh sáng — ngưỡng đang đặt NỚI (dễ vàng, khó đỏ) để tránh báo động giả.
 *
 * Đây là tín hiệu phía client, dùng để HIỂN THỊ cho học viên. Vi phạm chính thức vẫn do BE ghi
 * nhận (Gemini xác minh khung hình, hoặc sự kiện giọng nói) — xem `ProctorOverlay`.
 */

/** Bộ phận trên khuôn mặt mà lớp phủ theo dõi và tô màu riêng. */
export type PartId = 'presence' | 'head' | 'eyes' | 'mouth';

/** Ba mức: xanh (an toàn) → vàng (đáng ngờ) → đỏ (vi phạm). */
export type Level = 'safe' | 'suspicious' | 'violation';

/** Độ nặng của 1 khung hình: 0 bình thường, 1 lệch nhẹ, 2 lệch rõ. */
export type Severity = 0 | 1 | 2;

export interface Point {
  x: number;
  y: number;
}

// ── Ngưỡng ────────────────────────────────────────────────────────────────────────────────────
/** Lệch yaw/pitch so với tư thế nhìn thẳng của chính học viên (đơn vị: khoảng cách 2 mắt/chiều cao mặt). */
export const HEAD_YAW_SOFT = 0.2;
export const HEAD_YAW_HARD = 0.28;
export const HEAD_PITCH_SOFT = 0.16;
export const HEAD_PITCH_HARD = 0.22;

/** Điểm blendshape liếc mắt (0..1). Liếc ngang mới có mức "rõ"; nhìn lên/xuống chỉ đáng ngờ vì rất hay gặp khi gõ phím. */
export const GAZE_SIDE_SOFT = 0.5;
export const GAZE_SIDE_HARD = 0.7;
export const GAZE_VERTICAL_SOFT = 0.6;

/** Cửa sổ & ngưỡng nhận biết đang nói chuyện (jawOpen dao động). */
export const TALK_WINDOW_MS = 1500;
export const TALK_MIN_SAMPLES = 6;
export const TALK_MIN_RANGE = 0.12;
export const TALK_MIN_REVERSALS = 2;
const TALK_REVERSAL_EPS = 0.02;

/** Hiệu chỉnh tư thế đầu cá nhân: gom mẫu trong khoảng này lúc học viên nhìn thẳng. */
export const CALIBRATION_MS = 10_000;
export const CALIBRATION_MIN_SAMPLES = 20;

// ── Chỉ số điểm mốc MediaPipe (mô hình mặt 478 điểm) ──────────────────────────────────────────
export const LM_NOSE_TIP = 1;
export const LM_CHIN = 152;
export const LM_RIGHT_EYE_OUTER = 33;
export const LM_RIGHT_EYE_INNER = 133;
export const LM_LEFT_EYE_INNER = 362;
export const LM_LEFT_EYE_OUTER = 263;
export const LM_RIGHT_IRIS_CENTER = 468;
export const LM_LEFT_IRIS_CENTER = 473;
/** Số điểm tối thiểu để có đủ cả tròng mắt (468 điểm mặt + 10 điểm tròng mắt). */
export const LM_COUNT_WITH_IRIS = 478;

interface NormPoint {
  x: number;
  y: number;
}

function pixelPoint(lm: readonly NormPoint[], index: number, width: number, height: number): Point | null {
  const p = lm[index];
  return p ? { x: p.x * width, y: p.y * height } : null;
}

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export interface HeadPose {
  yaw: number;
  pitch: number;
}

/**
 * Ước lượng tư thế đầu từ điểm mốc (hình học, cùng cách `estimateHeadPose` cũ nhưng dùng điểm
 * mốc ổn định của MediaPipe): so đầu mũi với trung điểm 2 mắt (yaw) và với đoạn mắt→cằm (pitch),
 * chuẩn hoá theo khoảng cách 2 mắt/chiều cao mặt nên không phụ thuộc khoảng cách tới camera.
 * Toạ độ chuẩn hoá được nhân với kích thước video để tỉ lệ khung hình không làm méo kết quả.
 */
export function headPoseFromLandmarks(
  lm: readonly NormPoint[],
  videoWidth: number,
  videoHeight: number,
): HeadPose | null {
  const rOuter = pixelPoint(lm, LM_RIGHT_EYE_OUTER, videoWidth, videoHeight);
  const rInner = pixelPoint(lm, LM_RIGHT_EYE_INNER, videoWidth, videoHeight);
  const lInner = pixelPoint(lm, LM_LEFT_EYE_INNER, videoWidth, videoHeight);
  const lOuter = pixelPoint(lm, LM_LEFT_EYE_OUTER, videoWidth, videoHeight);
  const nose = pixelPoint(lm, LM_NOSE_TIP, videoWidth, videoHeight);
  const chin = pixelPoint(lm, LM_CHIN, videoWidth, videoHeight);
  if (!rOuter || !rInner || !lInner || !lOuter || !nose || !chin) return null;

  const rightEye = mid(rOuter, rInner);
  const leftEye = mid(lInner, lOuter);
  const eyeMid = mid(rightEye, leftEye);
  const eyeDist = Math.hypot(leftEye.x - rightEye.x, leftEye.y - rightEye.y);
  const faceHeight = chin.y - eyeMid.y;
  if (eyeDist < 1e-6 || Math.abs(faceHeight) < 1e-6) return null;

  return {
    yaw: (nose.x - eyeMid.x) / eyeDist,
    pitch: (nose.y - eyeMid.y) / faceHeight,
  };
}

export type HeadReason = 'turn' | 'tilt';

/** Đánh giá tư thế đầu so với baseline cá nhân. `tilt` = cúi hoặc ngẩng (không phân biệt chiều). */
export function assessHead(pose: HeadPose, baseline: HeadPose): { severity: Severity; reason: HeadReason | null } {
  const yawDev = Math.abs(pose.yaw - baseline.yaw);
  const pitchDev = Math.abs(pose.pitch - baseline.pitch);

  let severity: Severity = 0;
  if (yawDev >= HEAD_YAW_HARD || pitchDev >= HEAD_PITCH_HARD) severity = 2;
  else if (yawDev >= HEAD_YAW_SOFT || pitchDev >= HEAD_PITCH_SOFT) severity = 1;
  if (severity === 0) return { severity, reason: null };

  // Trục lệch nhiều hơn (so với ngưỡng nhẹ của chính trục đó) quyết định nhãn hiển thị.
  const reason: HeadReason = yawDev / HEAD_YAW_SOFT >= pitchDev / HEAD_PITCH_SOFT ? 'turn' : 'tilt';
  return { severity, reason };
}

export type GazeReason = 'side' | 'down' | 'up';

export interface BlendshapeCategory {
  categoryName: string;
  score: number;
}

/** Đổi danh sách category của MediaPipe thành bảng tên → điểm. */
export function blendshapeScores(categories: readonly BlendshapeCategory[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of categories) out[c.categoryName] = c.score;
  return out;
}

const avg2 = (a: number | undefined, b: number | undefined) => ((a ?? 0) + (b ?? 0)) / 2;

/**
 * Hướng liếc mắt từ blendshape. Nhìn sang trái của học viên = mắt trái "Out" + mắt phải "In" (và
 * ngược lại), nên lấy max 2 chiều để không cần quan tâm trái/phải — nhãn chỉ nói "sang bên".
 */
export function assessGaze(bs: Readonly<Record<string, number>>): { severity: Severity; reason: GazeReason | null } {
  const sideLeft = avg2(bs['eyeLookOutLeft'], bs['eyeLookInRight']);
  const sideRight = avg2(bs['eyeLookInLeft'], bs['eyeLookOutRight']);
  const side = Math.max(sideLeft, sideRight);
  const down = avg2(bs['eyeLookDownLeft'], bs['eyeLookDownRight']);
  const up = avg2(bs['eyeLookUpLeft'], bs['eyeLookUpRight']);

  if (side >= GAZE_SIDE_HARD) return { severity: 2, reason: 'side' };
  if (side >= GAZE_SIDE_SOFT && side >= down && side >= up) return { severity: 1, reason: 'side' };
  if (down >= GAZE_VERTICAL_SOFT && down >= up) return { severity: 1, reason: 'down' };
  if (up >= GAZE_VERTICAL_SOFT) return { severity: 1, reason: 'up' };
  return { severity: 0, reason: null };
}

export interface TalkSample {
  t: number;
  v: number;
}

/**
 * Đang nói chuyện = độ mở hàm (`jawOpen`) dao động lên xuống đều trong ~1,5s. Ngáp/há miệng giữ
 * nguyên 1 độ mở thì biên độ dao động nhỏ nên không bị tính là nói.
 */
export function isTalking(samples: readonly TalkSample[], now: number): boolean {
  const recent = samples.filter((s) => now - s.t <= TALK_WINDOW_MS);
  if (recent.length < TALK_MIN_SAMPLES) return false;

  let lo = Infinity;
  let hi = -Infinity;
  for (const s of recent) {
    if (s.v < lo) lo = s.v;
    if (s.v > hi) hi = s.v;
  }
  if (hi - lo < TALK_MIN_RANGE) return false;

  let reversals = 0;
  let direction = 0;
  for (let i = 1; i < recent.length; i++) {
    const prev = recent[i - 1];
    const cur = recent[i];
    if (!prev || !cur) continue;
    const diff = cur.v - prev.v;
    if (Math.abs(diff) < TALK_REVERSAL_EPS) continue;
    const d = diff > 0 ? 1 : -1;
    if (direction !== 0 && d !== direction) reversals += 1;
    direction = d;
  }
  return reversals >= TALK_MIN_REVERSALS;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? ((sorted[m - 1] ?? 0) + (sorted[m] ?? 0)) / 2 : (sorted[m] ?? 0);
}

/** Gom mẫu tư thế đầu lúc học viên nhìn thẳng để lấy baseline cá nhân (trung vị, chống nhiễu). */
export class BaselineCollector {
  private samples: HeadPose[] = [];
  private startedAt: number | null = null;
  private result: HeadPose | null = null;

  constructor(
    private readonly durationMs: number = CALIBRATION_MS,
    private readonly minSamples: number = CALIBRATION_MIN_SAMPLES,
  ) {}

  /** Thêm 1 mẫu; trả về baseline khi đã hiệu chỉnh xong, ngược lại `null`. */
  add(pose: HeadPose, now: number): HeadPose | null {
    if (this.result) return this.result;
    if (this.startedAt === null) this.startedAt = now;
    this.samples.push(pose);
    if (now - this.startedAt >= this.durationMs && this.samples.length >= this.minSamples) {
      this.result = {
        yaw: median(this.samples.map((s) => s.yaw)),
        pitch: median(this.samples.map((s) => s.pitch)),
      };
    }
    return this.result;
  }

  get baseline(): HeadPose | null {
    return this.result;
  }
}

export interface TrackerConfig {
  /** Lệch liên tục bao lâu thì chuyển vàng. */
  suspiciousAfterMs: number;
  /** Lệch (nhẹ hoặc rõ) liên tục bao lâu thì chuyển đỏ. */
  violationAfterMs: number;
  /** Lệch RÕ liên tục bao lâu thì chuyển đỏ (nhanh hơn). */
  hardViolationAfterMs: number;
  /** Quay lại bình thường ngắn hơn khoảng này thì không tính là đã hết lệch (chống chớp nháy). */
  graceMs: number;
}

/**
 * Máy trạng thái 3 mức cho 1 bộ phận: đo thời gian lệch LIÊN TỤC rồi suy ra xanh/vàng/đỏ. Nhận
 * `now` từ bên ngoài nên kiểm thử được bằng đồng hồ giả.
 */
export class PartTracker {
  private since: number | null = null;
  private hardSince: number | null = null;
  private normalSince: number | null = null;

  constructor(private readonly cfg: TrackerConfig) {}

  update(now: number, severity: Severity): Level {
    if (severity === 0) {
      if (this.normalSince === null) this.normalSince = now;
      if (now - this.normalSince >= this.cfg.graceMs) {
        this.since = null;
        this.hardSince = null;
      }
    } else {
      this.normalSince = null;
      if (this.since === null) this.since = now;
      if (severity === 2) {
        if (this.hardSince === null) this.hardSince = now;
      } else {
        this.hardSince = null;
      }
    }

    if (this.since === null) return 'safe';
    const elapsed = now - this.since;
    const hardElapsed = this.hardSince === null ? 0 : now - this.hardSince;
    if (hardElapsed >= this.cfg.hardViolationAfterMs || elapsed >= this.cfg.violationAfterMs) return 'violation';
    if (elapsed >= this.cfg.suspiciousAfterMs) return 'suspicious';
    return 'safe';
  }

  reset(): void {
    this.since = null;
    this.hardSince = null;
    this.normalSince = null;
  }
}

/** Không bao giờ tự lên đỏ — dùng cho bộ phận mà đỏ chỉ đến từ sự kiện server/âm thanh đã ghi nhận. */
const NEVER = Number.MAX_SAFE_INTEGER;

/**
 * Cấu hình theo bộ phận. Đỏ đến NHANH để giảm độ trễ: lệch rõ giữ ~2,5s là đỏ (đồng thời gửi khung
 * hình cho server xác minh ngay, xem `ProctorOverlay`).
 */
export const TRACKER_CONFIG: Record<PartId, TrackerConfig> = {
  presence: { suspiciousAfterMs: 700, violationAfterMs: 4000, hardViolationAfterMs: 2500, graceMs: 300 },
  head: { suspiciousAfterMs: 400, violationAfterMs: 6000, hardViolationAfterMs: 2500, graceMs: 300 },
  eyes: { suspiciousAfterMs: 500, violationAfterMs: 8000, hardViolationAfterMs: 2500, graceMs: 300 },
  // Nói chuyện: chỉ vàng theo hình; đỏ khi mic đã ghi nhận giọng nói kéo dài (sự kiện có sẵn).
  mouth: { suspiciousAfterMs: 600, violationAfterMs: NEVER, hardViolationAfterMs: NEVER, graceMs: 400 },
};

const LEVEL_RANK: Record<Level, number> = { safe: 0, suspicious: 1, violation: 2 };

export function worstLevel(a: Level, b: Level): Level {
  return LEVEL_RANK[a] >= LEVEL_RANK[b] ? a : b;
}
