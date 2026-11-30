import { describe, expect, it } from 'vitest';
import { computeBaseline, createCalibrator, median, type BaselineSample } from './calibration';

const gaze = { ratioH: 0.5, blendH: 0.02, blendDown: 0.05, blink: 0.05 };
const sample = (yaw: number, pitch: number, withGaze = true): BaselineSample => ({ yaw, pitch, gaze: withGaze ? gaze : null });

describe('median', () => {
  it('số lẻ và số chẵn phần tử, bền với giá trị ngoại lai', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([1, 1, 1, 100])).toBe(1);
    expect(median([])).toBe(0);
  });
});

describe('computeBaseline', () => {
  it('chưa đủ mẫu → null', () => {
    expect(computeBaseline([sample(0, 0)], 5)).toBeNull();
  });

  it('dùng trung vị nên vài khung nhiễu không làm lệch baseline', () => {
    const samples = [...Array.from({ length: 10 }, () => sample(2, -3)), sample(60, 40), sample(-50, 30)];
    const b = computeBaseline(samples, 5);
    expect(b?.yaw).toBe(2);
    expect(b?.pitch).toBe(-3);
    expect(b?.gaze?.ratioH).toBeCloseTo(0.5, 6);
  });

  it('thiếu mẫu mống mắt → baseline vẫn có đầu nhưng gaze = null (bỏ qua tín hiệu ánh mắt)', () => {
    const samples = [...Array.from({ length: 10 }, () => sample(0, 0, false)), sample(0, 0, true)];
    const b = computeBaseline(samples, 5);
    expect(b).not.toBeNull();
    expect(b?.gaze).toBeNull();
  });
});

describe('createCalibrator', () => {
  it('chỉ chốt baseline khi đủ thời lượng, và chốt một lần', () => {
    const c = createCalibrator(10_000, 5);
    for (let t = 0; t < 10_000; t += 500) expect(c.add(t, sample(1, 1))).toBeNull();
    const done = c.add(10_000, sample(1, 1));
    expect(done?.yaw).toBe(1);
    expect(c.get()).toBe(done);
    // Thêm mẫu lệch sau khi đã chốt không đổi baseline.
    expect(c.add(11_000, sample(50, 50))?.yaw).toBe(1);
  });

  it('hết giờ mà quá ít mẫu → gom lại một vòng thay vì chốt baseline sai', () => {
    const c = createCalibrator(10_000, 15);
    c.add(0, sample(1, 1));
    expect(c.add(10_000, sample(1, 1))).toBeNull(); // chỉ 2 mẫu
    expect(c.get()).toBeNull();
    for (let t = 10_500; t <= 20_000; t += 500) c.add(t, sample(1, 1));
    expect(c.get()).not.toBeNull();
  });
});
