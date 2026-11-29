/**
 * "Đang mấp máy môi" từ chuỗi điểm `jawOpen` (blendshape) theo thời gian. HÀM THUẦN.
 *
 * Nói chuyện = hàm dao động mở/khép liên tục; ngáp hay há miệng một lần chỉ có 1 lần mở rồi khép nên KHÔNG tính.
 * Đếm số lần đổi trạng thái cao/thấp quanh mức giữa của cửa sổ trượt, có dải trễ (hysteresis) để nhiễu nhỏ không bị
 * tính là dao động.
 */

export interface TimedValue {
  t: number;
  v: number;
}

export interface LipLimits {
  windowMs: number;
  minCrossings: number;
  minAmplitude: number;
  hysteresis: number;
}

/** Cần tối thiểu từng này mẫu trong cửa sổ mới kết luận (tránh kết luận khi vừa bắt đầu / mất khuôn mặt). */
const MIN_SAMPLES = 6;

export function detectLipMovement(samples: readonly TimedValue[], now: number, limits: LipLimits): boolean {
  const win = samples.filter((s) => s.t >= now - limits.windowMs && s.t <= now);
  if (win.length < MIN_SAMPLES) return false;

  let min = Infinity;
  let max = -Infinity;
  for (const s of win) {
    if (s.v < min) min = s.v;
    if (s.v > max) max = s.v;
  }
  const amplitude = max - min;
  if (amplitude < limits.minAmplitude) return false;

  const mid = (min + max) / 2;
  const band = amplitude * limits.hysteresis;
  let state: 'hi' | 'lo' | null = null;
  let crossings = 0;
  for (const s of win) {
    let next: 'hi' | 'lo' | null = state;
    if (s.v > mid + band) next = 'hi';
    else if (s.v < mid - band) next = 'lo';
    if (next !== null && state !== null && next !== state) crossings += 1;
    state = next;
  }
  return crossings >= limits.minCrossings;
}

/** Bộ nhớ đệm cửa sổ trượt cho `detectLipMovement`. */
export function createLipTracker(limits: LipLimits) {
  let samples: TimedValue[] = [];
  return {
    push(t: number, v: number): void {
      samples.push({ t, v });
      const cutoff = t - limits.windowMs;
      if (samples.length > 0 && (samples[0]?.t ?? t) < cutoff) {
        samples = samples.filter((s) => s.t >= cutoff);
      }
    },
    moving(now: number): boolean {
      return detectLipMovement(samples, now, limits);
    },
    reset(): void {
      samples = [];
    },
  };
}
