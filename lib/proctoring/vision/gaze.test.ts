import { describe, expect, it } from 'vitest';
import { blendshapeMap, computeGazeSample, gazeDeltas, isGazeAway, MIN_LANDMARKS_WITH_IRIS, type GazeBaseline, type GazeLimits, type Point2 } from './gaze';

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

const limits: GazeLimits = { ratioDelta: 0.1, blendDelta: 0.2, strongFactor: 2, downDelta: 0.25, blinkScore: 0.5 };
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

  it('nhìn ngang: cả hai tín hiệu cùng vượt ngưỡng thì báo', () => {
    expect(isGazeAway({ ...straight, ratioH: 0.65, blendH: 0.45 }, base, limits)).toBe(true);
  });

  it('một tín hiệu vượt ngưỡng nhưng yếu (dưới ngưỡng × hệ số) thì KHÔNG báo', () => {
    expect(isGazeAway({ ...straight, ratioH: 0.65 }, base, limits)).toBe(false); // lệch 0.15: trên 0.1 nhưng dưới 0.2
    expect(isGazeAway({ ...straight, blendH: 0.3 }, base, limits)).toBe(false); // lệch 0.3: trên 0.2 nhưng dưới 0.4
  });

  it('một tín hiệu rất mạnh (ngưỡng × hệ số) cũng đủ — liếc mắt khi đầu đứng yên', () => {
    expect(isGazeAway({ ...straight, ratioH: 0.75 }, base, limits)).toBe(true); // lệch 0.25 > 0.2
    expect(isGazeAway({ ...straight, blendH: 0.5 }, base, limits)).toBe(true); // lệch 0.5 > 0.4
  });

  it('nhìn xuống chỉ cần blendshape tăng vượt ngưỡng so với baseline', () => {
    expect(isGazeAway({ ...straight, blendDown: 0.4 }, base, limits)).toBe(true); // tăng 0.35 > 0.25
    expect(isGazeAway({ ...straight, blendDown: 0.2 }, base, limits)).toBe(false); // tăng 0.15
  });

  it('đang chớp mắt thì bỏ qua khung', () => {
    expect(isGazeAway({ ratioH: 0.9, blendH: 0.9, blendDown: 0.9, blink: 0.8 }, base, limits)).toBe(false);
  });
});

describe('gazeDeltas', () => {
  it('trả độ lệch tuyệt đối ngang và mức tăng nhìn xuống', () => {
    const d = gazeDeltas({ ratioH: 0.35, blendH: -0.3, blendDown: 0.25, blink: 0 }, base);
    expect(d.ratio).toBeCloseTo(0.15, 6);
    expect(d.blend).toBeCloseTo(0.3, 6);
    expect(d.down).toBeCloseTo(0.2, 6);
  });
});
