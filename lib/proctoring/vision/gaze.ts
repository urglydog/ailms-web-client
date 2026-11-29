/**
 * Ánh mắt từ 478 điểm mốc của MediaPipe Face Landmarker (có mống mắt) kết hợp điểm blendshape `eyeLook*`.
 *
 * HÀM THUẦN. Chỉ dùng ĐỘ LỆCH so với baseline cá nhân (10 giây đầu) nên ảnh webcam bị lật gương hay không, hay
 * bên "trái/phải" đặt tên theo chủ thể hay theo ảnh, đều không ảnh hưởng kết quả.
 *
 * Chỉ số điểm mốc (MediaPipe Face Mesh): mắt phải 33 (khoé ngoài), 133 (khoé trong), tâm mống mắt 468;
 * mắt trái 263 (khoé ngoài), 362 (khoé trong), tâm mống mắt 473.
 */

export interface Point2 {
  x: number;
  y: number;
}

/** Tên blendshape đã xác minh bằng cách đọc trực tiếp model `face_blendshapes.tflite` của face_landmarker.task. */
export type Blendshapes = Readonly<Record<string, number>>;

export interface GazeSample {
  /** Vị trí ngang của mống mắt trong mắt, 0..1, trung bình 2 mắt. */
  ratioH: number;
  /** Điểm nhìn ngang có dấu (-1..1): dương = chủ thể nhìn về phía trái của họ. */
  blendH: number;
  /** Điểm nhìn xuống (0..1), trung bình 2 mắt. */
  blendDown: number;
  /** Điểm chớp mắt (0..1), trung bình 2 mắt. */
  blink: number;
}

export interface GazeBaseline {
  ratioH: number;
  blendH: number;
  blendDown: number;
}

export interface GazeLimits {
  ratioDelta: number;
  blendDelta: number;
  /** Một tín hiệu đơn lẻ vượt ngưỡng × hệ số này cũng đủ để báo. */
  strongFactor: number;
  downDelta: number;
  blinkScore: number;
}

/** Độ lệch so với baseline (dùng cho chẩn đoán và cho `isGazeAway`). */
export function gazeDeltas(sample: GazeSample, baseline: GazeBaseline): { ratio: number; blend: number; down: number } {
  return {
    ratio: Math.abs(sample.ratioH - baseline.ratioH),
    blend: Math.abs(sample.blendH - baseline.blendH),
    down: sample.blendDown - baseline.blendDown,
  };
}

const RIGHT_EYE = { outer: 33, inner: 133, iris: 468 } as const;
const LEFT_EYE = { outer: 263, inner: 362, iris: 473 } as const;
/** Cần đủ 478 điểm (468 điểm mặt + 10 điểm mống mắt). */
export const MIN_LANDMARKS_WITH_IRIS = 478;

export function blendshapeMap(categories: readonly { categoryName: string; score: number }[] | undefined): Record<string, number> {
  const map: Record<string, number> = {};
  for (const c of categories ?? []) {
    map[c.categoryName] = c.score;
  }
  return map;
}

function eyeRatio(lm: readonly Point2[], eye: { outer: number; inner: number; iris: number }): number | null {
  const a = lm[eye.outer];
  const b = lm[eye.inner];
  const iris = lm[eye.iris];
  if (!a || !b || !iris) return null;
  const left = Math.min(a.x, b.x);
  const width = Math.abs(a.x - b.x);
  if (width < 1e-6) return null;
  return (iris.x - left) / width;
}

export function computeGazeSample(landmarks: readonly Point2[], bs: Blendshapes): GazeSample | null {
  if (landmarks.length < MIN_LANDMARKS_WITH_IRIS) return null;
  const rRatio = eyeRatio(landmarks, RIGHT_EYE);
  const lRatio = eyeRatio(landmarks, LEFT_EYE);
  if (rRatio === null || lRatio === null) return null;

  const v = (name: string): number => bs[name] ?? 0;
  return {
    ratioH: (rRatio + lRatio) / 2,
    blendH: (v('eyeLookOutLeft') + v('eyeLookInRight') - v('eyeLookInLeft') - v('eyeLookOutRight')) / 2,
    blendDown: (v('eyeLookDownLeft') + v('eyeLookDownRight')) / 2,
    blink: (v('eyeBlinkLeft') + v('eyeBlinkRight')) / 2,
  };
}

/**
 * Ánh mắt rời màn hình. Nhìn NGANG: cả hai tín hiệu (hình học mống mắt và blendshape) cùng vượt ngưỡng, HOẶC một
 * tín hiệu vượt rất mạnh (ngưỡng × `strongFactor`) — liếc mắt khi đầu đứng yên thường chỉ làm lệch ít. Nhìn XUỐNG:
 * blendshape tăng vượt ngưỡng so với baseline. Đang chớp mắt thì bỏ qua.
 */
export function isGazeAway(sample: GazeSample, baseline: GazeBaseline, limits: GazeLimits): boolean {
  if (sample.blink > limits.blinkScore) return false;
  const d = gazeDeltas(sample, baseline);
  const horizontal =
    (d.ratio > limits.ratioDelta && d.blend > limits.blendDelta) ||
    d.ratio > limits.ratioDelta * limits.strongFactor ||
    d.blend > limits.blendDelta * limits.strongFactor;
  return horizontal || d.down > limits.downDelta;
}
