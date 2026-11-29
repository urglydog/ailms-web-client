/**
 * Hướng đầu (yaw/pitch/roll, đơn vị độ) từ ma trận biến đổi 4x4 của MediaPipe Face Landmarker
 * (`facialTransformationMatrixes[i].data`, 16 số).
 *
 * HÀM THUẦN — không đụng DOM/MediaPipe nên kiểm thử được bằng dữ liệu giả lập.
 *
 * Thứ tự phần tử (row-major hay column-major) không được tài liệu MediaPipe nêu rõ, nên tự nhận dạng: hàng cuối
 * của phép biến đổi rigid luôn là [0,0,0,1]. Hàng đó nằm ở chỉ số 12–15 (row-major) hoặc 3,7,11,15 (column-major).
 * Với phép xoay thuần (không tịnh tiến) cả hai đều khớp; khi đó chọn column-major — hai cách đọc cho ma trận xoay
 * chuyển vị của nhau, độ lớn góc như nhau, mà phát hiện quay đầu chỉ dùng độ lớn độ lệch so với baseline.
 */

export interface HeadPose {
  yaw: number;
  pitch: number;
  roll: number;
}

const EPS = 1e-4;
const toDeg = (rad: number): number => (rad * 180) / Math.PI;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const at = (data: readonly number[], i: number): number => data[i] ?? 0;

/** Ma trận xoay 3x3 (đã bỏ tịnh tiến và chuẩn hoá tỉ lệ), hoặc null nếu dữ liệu không hợp lệ. */
export function rotationFromMatrix(data: readonly number[]): number[][] | null {
  if (data.length !== 16 || data.some((v) => !Number.isFinite(v))) return null;

  const columnMajor = Math.abs(at(data, 3)) < EPS && Math.abs(at(data, 7)) < EPS && Math.abs(at(data, 11)) < EPS;
  const rowMajor = Math.abs(at(data, 12)) < EPS && Math.abs(at(data, 13)) < EPS && Math.abs(at(data, 14)) < EPS;
  if (!columnMajor && !rowMajor) return null;

  const get = (r: number, c: number): number => (columnMajor ? at(data, c * 4 + r) : at(data, r * 4 + c));

  const rot: number[][] = [
    [get(0, 0), get(0, 1), get(0, 2)],
    [get(1, 0), get(1, 1), get(1, 2)],
    [get(2, 0), get(2, 1), get(2, 2)],
  ];
  // Chuẩn hoá từng cột để bỏ phần co giãn đồng nhất (nếu có).
  for (let c = 0; c < 3; c++) {
    const norm = Math.hypot(rot[0]?.[c] ?? 0, rot[1]?.[c] ?? 0, rot[2]?.[c] ?? 0);
    if (norm < EPS) return null;
    for (let r = 0; r < 3; r++) {
      const row = rot[r];
      if (row) row[c] = (row[c] ?? 0) / norm;
    }
  }
  return rot;
}

/** Góc Euler theo thứ tự Y-X-Z (yaw = quanh trục Y, pitch = quanh X, roll = quanh Z), đơn vị độ. */
export function extractHeadPose(data: readonly number[]): HeadPose | null {
  const r = rotationFromMatrix(data);
  if (!r) return null;
  const m = (row: number, col: number): number => r[row]?.[col] ?? 0;

  const pitch = Math.asin(-clamp(m(1, 2), -1, 1));
  let yaw: number;
  let roll: number;
  if (Math.abs(m(1, 2)) < 0.9999999) {
    yaw = Math.atan2(m(0, 2), m(2, 2));
    roll = Math.atan2(m(1, 0), m(1, 1));
  } else {
    // Gần "gimbal lock" (nhìn thẳng lên/xuống): không tách được yaw và roll, gộp vào yaw.
    yaw = Math.atan2(-m(2, 0), m(0, 0));
    roll = 0;
  }
  return { yaw: toDeg(yaw), pitch: toDeg(pitch), roll: toDeg(roll) };
}

/** Độ lệch tuyệt đối (độ) giữa 2 góc, đã xử lý vòng ±180°. */
export function angleDelta(a: number, b: number): number {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

/** Quay đầu so với baseline cá nhân vượt ngưỡng yaw HOẶC pitch. */
export function isHeadTurned(
  pose: HeadPose,
  baseline: { yaw: number; pitch: number },
  limits: { yawDeg: number; pitchDeg: number },
): boolean {
  return angleDelta(pose.yaw, baseline.yaw) > limits.yawDeg || angleDelta(pose.pitch, baseline.pitch) > limits.pitchDeg;
}
