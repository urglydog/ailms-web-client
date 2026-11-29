import { describe, expect, it } from 'vitest';
import { createLipTracker, detectLipMovement, type LipLimits, type TimedValue } from './mouth';

const limits: LipLimits = { windowMs: 3000, minCrossings: 4, minAmplitude: 0.12, hysteresis: 0.15 };

/** Chuỗi mẫu mỗi 200ms từ t=0 theo hàm `f`. */
const series = (n: number, f: (i: number) => number): TimedValue[] => Array.from({ length: n }, (_, i) => ({ t: i * 200, v: f(i) }));

describe('detectLipMovement', () => {
  it('nói chuyện (mở/khép liên tục) → true', () => {
    const s = series(16, (i) => (i % 2 === 0 ? 0.05 : 0.5));
    expect(detectLipMovement(s, 3000, limits)).toBe(true);
  });

  it('ngáp (mở 1 lần rồi khép) → false', () => {
    const s = series(16, (i) => (i >= 5 && i <= 10 ? 0.7 : 0.03));
    expect(detectLipMovement(s, 3000, limits)).toBe(false);
  });

  it('miệng khép/nhiễu nhỏ (biên độ dưới ngưỡng) → false', () => {
    const s = series(16, (i) => 0.03 + (i % 2) * 0.02);
    expect(detectLipMovement(s, 3000, limits)).toBe(false);
  });

  it('quá ít mẫu trong cửa sổ → false', () => {
    const s = series(4, (i) => (i % 2 === 0 ? 0.05 : 0.5));
    expect(detectLipMovement(s, 800, limits)).toBe(false);
  });

  it('mẫu cũ ngoài cửa sổ không được tính', () => {
    const talking = series(16, (i) => (i % 2 === 0 ? 0.05 : 0.5)); // t = 0..3000
    // 10 giây sau, cửa sổ 3 giây gần nhất không còn mẫu nào
    expect(detectLipMovement(talking, 13_000, limits)).toBe(false);
  });
});

describe('createLipTracker', () => {
  it('tích luỹ mẫu và báo khi đang nói; reset thì hết', () => {
    const tracker = createLipTracker(limits);
    for (let i = 0; i < 16; i++) tracker.push(i * 200, i % 2 === 0 ? 0.05 : 0.5);
    expect(tracker.moving(3000)).toBe(true);
    tracker.reset();
    expect(tracker.moving(3000)).toBe(false);
  });
});
