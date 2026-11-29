/**
 * Lọc kết quả Object Detector (EfficientDet-Lite0, COCO): chỉ quan tâm `cell phone` và `book`. HÀM THUẦN.
 *
 * Model nhỏ, nhìn qua webcam dễ bỏ sót vật để dưới bàn / ngoài khung và dễ nhận nhầm — vì vậy kết quả chỉ là GỢI Ý
 * cho giảng viên, và phải xuất hiện ở nhiều lần quét liên tiếp mới được ghi nhận (xem `nextStreak`).
 */

export interface RawDetection {
  categories: readonly { categoryName: string; score: number }[];
}

export interface ObjectHits {
  /** Điểm tin cậy cao nhất của điện thoại trong khung (0 = không thấy). */
  phone: number;
  /** Điểm tin cậy cao nhất của sách (0 = không thấy). */
  book: number;
}

export interface ObjectLimits {
  phoneScore: number;
  bookScore: number;
}

export function summarizeObjects(detections: readonly RawDetection[], limits: ObjectLimits): ObjectHits {
  let phone = 0;
  let book = 0;
  for (const d of detections) {
    for (const c of d.categories) {
      const name = c.categoryName.trim().toLowerCase();
      if (name === 'cell phone' && c.score >= limits.phoneScore) phone = Math.max(phone, c.score);
      if (name === 'book' && c.score >= limits.bookScore) book = Math.max(book, c.score);
    }
  }
  return { phone, book };
}

/** Điểm cao nhất của điện thoại/sách trong khung, KHÔNG áp ngưỡng — chỉ để chẩn đoán và hiệu chỉnh ngưỡng. */
export function bestScores(detections: readonly RawDetection[]): ObjectHits {
  let phone = 0;
  let book = 0;
  for (const d of detections) {
    for (const c of d.categories) {
      const name = c.categoryName.trim().toLowerCase();
      if (name === 'cell phone') phone = Math.max(phone, c.score);
      if (name === 'book') book = Math.max(book, c.score);
    }
  }
  return { phone, book };
}

/** Vật có điểm cao nhất trong khung (mọi loại) — để chẩn đoán xem bộ nhận diện có đang "thấy gì đó" không. */
export function topCategory(detections: readonly RawDetection[]): string {
  let name = '';
  let score = 0;
  for (const d of detections) {
    for (const c of d.categories) {
      if (c.score > score) {
        score = c.score;
        name = c.categoryName;
      }
    }
  }
  return name ? `${name} ${score.toFixed(2)}` : 'không thấy gì';
}

/** Số lần quét liên tiếp thấy vật thể; mất một lần là về 0. */
export function nextStreak(previous: number, present: boolean): number {
  return present ? previous + 1 : 0;
}
