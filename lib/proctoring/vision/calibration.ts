/**
 * Hiệu chỉnh cá nhân (baseline) trong những giây đầu: tư thế ngồi bình thường của từng học viên. HÀM THUẦN.
 * Dùng TRUNG VỊ (không phải trung bình) để vài khung nhiễu — chớp mắt, cúi nhặt bút — không làm lệch baseline.
 */
import type { GazeBaseline, GazeSample } from './gaze';

export interface BaselineSample {
  yaw: number;
  pitch: number;
  gaze: GazeSample | null;
}

export interface Baseline {
  yaw: number;
  pitch: number;
  /** null nếu không đủ mẫu mống mắt hợp lệ — khi đó bỏ qua tín hiệu ánh mắt. */
  gaze: GazeBaseline | null;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export function computeBaseline(samples: readonly BaselineSample[], minSamples: number): Baseline | null {
  if (samples.length < minSamples) return null;
  const gazeSamples = samples.map((s) => s.gaze).filter((g): g is GazeSample => g !== null);
  const gaze: GazeBaseline | null =
    gazeSamples.length >= minSamples
      ? {
          ratioH: median(gazeSamples.map((g) => g.ratioH)),
          blendH: median(gazeSamples.map((g) => g.blendH)),
          blendDown: median(gazeSamples.map((g) => g.blendDown)),
        }
      : null;
  return {
    yaw: median(samples.map((s) => s.yaw)),
    pitch: median(samples.map((s) => s.pitch)),
    gaze,
  };
}

/** Gom mẫu cho tới khi đủ thời lượng và đủ số mẫu thì chốt baseline (một lần). */
export function createCalibrator(durationMs: number, minSamples: number) {
  let startedAt: number | null = null;
  let samples: BaselineSample[] = [];
  let baseline: Baseline | null = null;
  return {
    add(now: number, sample: BaselineSample): Baseline | null {
      if (baseline) return baseline;
      if (startedAt === null) startedAt = now;
      samples.push(sample);
      if (now - startedAt >= durationMs) {
        baseline = computeBaseline(samples, minSamples);
        // Không đủ mẫu (vd mất mặt phần lớn thời gian): gom thêm một vòng thay vì chốt baseline sai.
        if (!baseline) {
          startedAt = now;
          samples = [];
        }
      }
      return baseline;
    },
    get(): Baseline | null {
      return baseline;
    },
    reset(): void {
      startedAt = null;
      samples = [];
      baseline = null;
    },
  };
}
