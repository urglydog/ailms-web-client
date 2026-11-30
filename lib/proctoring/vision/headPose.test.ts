import { describe, expect, it } from 'vitest';
import { angleDelta, extractHeadPose, isHeadTurned, rotationFromMatrix } from './headPose';

const rad = (d: number) => (d * Math.PI) / 180;
type M3 = number[][];
const mul = (a: M3, b: M3): M3 => a.map((_, i) => [0, 1, 2].map((j) => [0, 1, 2].reduce((s, k) => s + (a[i]?.[k] ?? 0) * (b[k]?.[j] ?? 0), 0)));
const rotY = (a: number): M3 => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const rotX = (a: number): M3 => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const rotZ = (a: number): M3 => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
/** R = Ry(yaw)·Rx(pitch)·Rz(roll) — thứ tự Y-X-Z như `extractHeadPose`. */
const rotation = (yaw: number, pitch: number, roll: number): M3 => mul(mul(rotY(rad(yaw)), rotX(rad(pitch))), rotZ(rad(roll)));

function columnMajor(r: M3, t: [number, number, number] = [1, 2, -30], scale = 1): number[] {
  const out: number[] = [];
  for (let c = 0; c < 3; c++) for (let row = 0; row < 3; row++) out.push((r[row]?.[c] ?? 0) * scale);
  // hàng cuối [0,0,0,1] nằm ở chỉ số 3,7,11,15; tịnh tiến ở 12,13,14
  return [out[0]!, out[1]!, out[2]!, 0, out[3]!, out[4]!, out[5]!, 0, out[6]!, out[7]!, out[8]!, 0, t[0], t[1], t[2], 1];
}
function rowMajor(r: M3, t: [number, number, number] = [1, 2, -30]): number[] {
  return [
    ...(r[0] ?? []), t[0],
    ...(r[1] ?? []), t[1],
    ...(r[2] ?? []), t[2],
    0, 0, 0, 1,
  ];
}

describe('extractHeadPose', () => {
  it('ma trận đơn vị → mọi góc bằng 0', () => {
    const p = extractHeadPose(columnMajor(rotation(0, 0, 0)));
    expect(p?.yaw).toBeCloseTo(0, 4);
    expect(p?.pitch).toBeCloseTo(0, 4);
    expect(p?.roll).toBeCloseTo(0, 4);
  });

  it.each([
    [30, 10, 5],
    [-40, -15, 0],
    [0, 25, -10],
    [60, 0, 0],
  ])('khôi phục yaw=%d pitch=%d roll=%d (column-major, có tịnh tiến)', (yaw, pitch, roll) => {
    const p = extractHeadPose(columnMajor(rotation(yaw, pitch, roll)));
    expect(p?.yaw).toBeCloseTo(yaw, 3);
    expect(p?.pitch).toBeCloseTo(pitch, 3);
    expect(p?.roll).toBeCloseTo(roll, 3);
  });

  it('nhận ra cả dạng row-major (độ lớn góc như nhau)', () => {
    const p = extractHeadPose(rowMajor(rotation(30, 10, 5)));
    expect(p).not.toBeNull();
    // row-major của R chính là cách đọc column-major của chuyển vị → góc là của phép xoay ngược; độ lớn pitch vẫn là 10°
    expect(Math.abs(p?.pitch ?? 0)).toBeCloseTo(10, 0);
  });

  it('bỏ qua phần co giãn đồng nhất', () => {
    const p = extractHeadPose(columnMajor(rotation(30, 10, 5), [0, 0, -30], 2.5));
    expect(p?.yaw).toBeCloseTo(30, 3);
    expect(p?.pitch).toBeCloseTo(10, 3);
  });

  it('dữ liệu không hợp lệ → null', () => {
    expect(extractHeadPose([1, 2, 3])).toBeNull();
    expect(extractHeadPose(new Array(16).fill(Number.NaN))).toBeNull();
    // hàng cuối không phải [0,0,0,1] ở cả hai cách đọc
    expect(rotationFromMatrix([1, 0, 0, 5, 0, 1, 0, 5, 0, 0, 1, 5, 5, 5, 5, 1])).toBeNull();
    // cột toàn 0 (suy biến)
    expect(rotationFromMatrix(new Array(16).fill(0))).toBeNull();
  });
});

describe('angleDelta / isHeadTurned', () => {
  it('xử lý vòng ±180°', () => {
    expect(angleDelta(179, -179)).toBeCloseTo(2, 6);
    expect(angleDelta(10, 40)).toBeCloseTo(30, 6);
  });

  it('chỉ báo khi vượt ngưỡng yaw hoặc pitch so với baseline', () => {
    const base = { yaw: 2, pitch: -3 };
    const limits = { yawDeg: 25, pitchDeg: 20 };
    expect(isHeadTurned({ yaw: 10, pitch: 5, roll: 0 }, base, limits)).toBe(false);
    expect(isHeadTurned({ yaw: 30, pitch: -3, roll: 0 }, base, limits)).toBe(true);
    expect(isHeadTurned({ yaw: 2, pitch: 20, roll: 0 }, base, limits)).toBe(true);
    // đúng bằng ngưỡng thì chưa báo
    expect(isHeadTurned({ yaw: 27, pitch: -3, roll: 0 }, base, limits)).toBe(false);
  });
});
