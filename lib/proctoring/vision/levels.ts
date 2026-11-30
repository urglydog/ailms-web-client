/**
 * Máy trạng thái 3 mức cho lớp phủ giám sát (ProctorOverlay): xanh (an toàn) → vàng (đáng ngờ) → đỏ (vi phạm).
 * HÀM/LỚP THUẦN: nhận thời gian từ bên ngoài, không đụng DOM hay MediaPipe → kiểm thử được bằng đồng hồ giả.
 *
 * Việc ĐO (quay đầu, ánh mắt, mấp máy môi...) do `useProctoringVision` đảm nhận; ở đây chỉ biến cờ "đang bất
 * thường" của từng khung thành màu, theo thời gian bất thường LIÊN TỤC. Mốc thời gian lấy từ cùng cấu hình
 * (`config.ts`) với engine nên màu đỏ lên đúng lúc engine leo thang/ghi nhận.
 */

/** Bộ phận trên khuôn mặt mà lớp phủ tô màu riêng. */
export type PartId = 'presence' | 'head' | 'eyes' | 'mouth';

export type Level = 'safe' | 'suspicious' | 'violation';

/** Độ nặng của 1 khung hình: 0 bình thường, 1 bất thường, 2 bất thường nặng (đỏ sớm hơn). */
export type Severity = 0 | 1 | 2;

export interface TrackerConfig {
  /** Bất thường liên tục bao lâu thì chuyển vàng. */
  suspiciousAfterMs: number;
  /** Bất thường (mọi mức) liên tục bao lâu thì chuyển đỏ. */
  violationAfterMs: number;
  /** Bất thường NẶNG liên tục bao lâu thì chuyển đỏ (nhanh hơn). */
  hardViolationAfterMs: number;
  /** Quay lại bình thường ngắn hơn khoảng này thì không tính là đã hết (chống chớp nháy giữa 2 khung). */
  graceMs: number;
}

/** Không bao giờ tự lên đỏ — dùng cho bộ phận mà đỏ chỉ đến từ sự kiện đã được ghi nhận. */
export const NEVER = Number.MAX_SAFE_INTEGER;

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

const LEVEL_RANK: Record<Level, number> = { safe: 0, suspicious: 1, violation: 2 };

export function worstLevel(a: Level, b: Level): Level {
  return LEVEL_RANK[a] >= LEVEL_RANK[b] ? a : b;
}

interface DurationSource {
  noFaceMs: number;
  multiFaceMs: number;
  headTurnedMs: number;
  gazeAwayMs: number;
}

/** Cấu hình theo bộ phận, dựng từ ngưỡng thời gian của engine (xem `PROCTORING_THRESHOLDS`). */
export function trackerConfigs(th: DurationSource): Record<PartId, TrackerConfig> {
  const noticeMs = 300;
  const graceMs = 400;
  return {
    // Không thấy mặt (mức 1) và nhiều người (mức 2, đỏ nhanh hơn) dùng chung 1 bộ đếm.
    presence: { suspiciousAfterMs: noticeMs, violationAfterMs: th.noFaceMs, hardViolationAfterMs: th.multiFaceMs, graceMs },
    head: { suspiciousAfterMs: noticeMs, violationAfterMs: th.headTurnedMs, hardViolationAfterMs: th.headTurnedMs, graceMs },
    eyes: { suspiciousAfterMs: noticeMs, violationAfterMs: th.gazeAwayMs, hardViolationAfterMs: th.gazeAwayMs, graceMs },
    // Môi: chỉ vàng theo hình; đỏ khi mic + môi/âm thanh đã được ghi nhận (sự kiện của engine).
    mouth: { suspiciousAfterMs: noticeMs, violationAfterMs: NEVER, hardViolationAfterMs: NEVER, graceMs },
  };
}
