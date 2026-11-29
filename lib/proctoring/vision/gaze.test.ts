import { describe, expect, it } from 'vitest';
import { blendshapeMap, computeGazeSample, isGazeAway, MIN_LANDMARKS_WITH_IRIS, type GazeBaseline, type GazeLimits, type Point2 } from './gaze';

/** Tạo 478 điểm; đặt mắt phải (33/133/468) và mắt trái (362/263/473) với vị trí mống mắt theo tỉ lệ 0..1. */
function face(irisRatio: number): Point2[] {
  const pts: Point2[] = Array.from({ length: MIN_LANDMARKS_WITH_IRIS }, () => ({ x: 0.5, y: 0.5 }));
  pts[33] = { x: 0.3, y: 0.4 };
  pts[133] = { x: 0.4, y: 0.4 };
  pts[468] = { x: 0.3 + 0.1 * irisRatio, y: 0.4 };
  pts[362] = { x: 0.6, y: 0.4 };
  pts[263] = { x: 0.7, y: 0.4 };
  pts[473] = { x: 0.6 + 0.1 * irisRatio, y: 0.4 };
  return pts;
}

const limits: GazeLimits = { ratioDelta: 0.18, blendDelta: 0.35, downDelta: 0.4, blinkScore: 0.5 };
const base: GazeBaseline = { ratioH: 0.5, blendH: 0, blendDown: 0.05 };

describe('computeGazeSample', () => {
  it('tỉ lệ mống mắt 0.5 khi nhìn thẳng', () => {
    const s = computeGazeSample(face(0.5), {});
    expect(s?.ratioH).toBeCloseTo(0.5, 6);
    expect(s?.blendH).toBe(0);
  });

  it('không phụ thuộc thứ tự khoé trong/ngoài (ảnh lật gương)', () => {
    const a = computeGazeSample(face(0.8), {});
    expect(a?.ratioH).toBeCloseTo(0.8, 6);
  });

  it('thiếu điểm mống mắt (ít hơn 478) → null', () => {
    expect(computeGazeSample(face(0.5).slice(0, 468), {})).toBeNull();
  });

  it('khoé mắt trùng nhau (chiều rộng 0) → null, không chia cho 0', () => {
    const pts = face(0.5);
    pts[133] = { x: 0.3, y: 0.4 };
    expect(computeGazeSample(pts, {})).toBeNull();
  });

  it('gom blendshape: nhìn ngang có dấu, nhìn xuống và chớp mắt là trung bình hai mắt', () => {
    const bs = blendshapeMap([
      { categoryName: 'eyeLookOutLeft', score: 0.8 },
      { categoryName: 'eyeLookInRight', score: 0.6 },
      { categoryName: 'eyeLookInLeft', score: 0.0 },
      { categoryName: 'eyeLookOutRight', score: 0.0 },
      { categoryName: 'eyeLookDownLeft', score: 0.5 },
      { categoryName: 'eyeLookDownRight', score: 0.3 },
      { categoryName: 'eyeBlinkLeft', score: 0.2 },
      { categoryName: 'eyeBlinkRight', score: 0.4 },
    ]);
    const s = computeGazeSample(face(0.5), bs);
    expect(s?.blendH).toBeCloseTo(0.7, 6);
    expect(s?.blendDown).toBeCloseTo(0.4, 6);
    expect(s?.blink).toBeCloseTo(0.3, 6);
  });
});

describe('isGazeAway', () => {
  const straight = { ratioH: 0.5, blendH: 0, blendDown: 0.05, blink: 0.05 };

  it('nhìn thẳng → không báo', () => {
    expect(isGazeAway(straight, base, limits)).toBe(false);
  });

  it('nhìn ngang cần CẢ hình học và blendshape cùng xác nhận', () => {
    expect(isGazeAway({ ...straight, ratioH: 0.8, blendH: 0.7 }, base, limits)).toBe(true);
    expect(isGazeAway({ ...straight, ratioH: 0.8 }, base, limits)).toBe(false); // chỉ hình học
    expect(isGazeAway({ ...straight, blendH: 0.7 }, base, limits)).toBe(false); // chỉ blendshape
  });

  it('nhìn xuống chỉ cần blendshape tăng vượt ngưỡng so với baseline', () => {
    expect(isGazeAway({ ...straight, blendDown: 0.6 }, base, limits)).toBe(true);
    expect(isGazeAway({ ...straight, blendDown: 0.3 }, base, limits)).toBe(false);
  });

  it('đang chớp mắt thì bỏ qua khung', () => {
    expect(isGazeAway({ ratioH: 0.9, blendH: 0.9, blendDown: 0.9, blink: 0.8 }, base, limits)).toBe(false);
  });
});
