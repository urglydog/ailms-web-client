/**
 * Nhận biết "có tiếng" từ mic cho giám sát thi. HÀM THUẦN.
 *
 * Mức âm (RMS) đo trên thang ±128 của AnalyserNode. Ngưỡng tự thích nghi với tiếng ồn nền, NHƯNG có TRẦN: nếu để
 * ngưỡng tăng tự do theo sàn nhiễu thì âm thanh phát liên tục (loa điện thoại, người nói dài) sẽ tự kéo sàn lên và
 * bị coi là "nền" sau khoảng nửa phút — đúng tình huống cần bắt nhất (lần thử 29/11/2026: nói liên tục thì mất tín hiệu).
 */

export interface VoiceLimits {
  /** Ngưỡng tối thiểu (phòng yên tĩnh). */
  minRms: number;
  /** Ngưỡng tối đa, dù sàn nhiễu có tăng. */
  maxThreshold: number;
  /** Tốc độ sàn nhiễu nhích lên mỗi lần đo (0..1); tụt xuống thì theo ngay. */
  floorRise: number;
}

/** Sàn nhiễu mới: tụt ngay khi yên lặng hơn, nhích lên rất chậm khi to hơn. */
export function nextNoiseFloor(floor: number, rms: number, floorRise: number): number {
  return rms < floor ? rms : floor + (rms - floor) * floorRise;
}

/** Ngưỡng "có tiếng" theo sàn nhiễu, kẹp giữa `minRms` và `maxThreshold`. */
export function voiceThreshold(floor: number, limits: VoiceLimits): number {
  return Math.max(limits.minRms, Math.min(floor * 3 + 2, limits.maxThreshold));
}

/** Tỉ lệ các lần đo gần đây có tiếng (0..1); chưa đủ mẫu thì trả 0 để không kết luận sớm. */
export function voiceRatio(history: readonly boolean[], minSamples: number): number {
  if (history.length < minSamples) return 0;
  return history.filter(Boolean).length / history.length;
}

/**
 * Môi trường ồn từ đầu phiên? Dùng TRUNG VỊ các lần đo trong giai đoạn đầu (không phải giá trị nhỏ nhất) để biết nền
 * thật sự ồn liên tục như quán cà phê/công trường, chứ không chỉ một tiếng động nhất thời. Chưa đủ mẫu thì trả null.
 */
export function ambientNoise(samples: readonly number[], minSamples: number): number | null {
  if (samples.length < minSamples) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}
