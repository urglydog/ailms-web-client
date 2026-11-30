/**
 * Lọc kết quả Object Detector (EfficientDet-Lite0, COCO): chỉ quan tâm `cell phone` và `book`. HÀM THUẦN.
 *
 * Model nhỏ, nhìn qua webcam dễ bỏ sót vật để dưới bàn / ngoài khung và dễ nhận nhầm — vì vậy kết quả chỉ là GỢI Ý
 * cho giảng viên, và phải thấy ở nhiều lần quét gần nhất mới được ghi nhận (xem `createHitWindow`).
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

/**
 * Cửa sổ trượt các lần quét gần nhất: số lần "có thấy vật thể" trong `size` lần quét cuối. Dùng thay cho "liên tiếp"
 * vì điểm nhận diện chập chờn (vd sách 0.3 rồi về 0): đòi liên tiếp thì gần như không bao giờ đủ.
 */
export function createHitWindow(size: number) {
  let history: boolean[] = [];
  return {
    push(present: boolean): number {
      history.push(present);
      if (history.length > size) history = history.slice(history.length - size);
      return history.filter(Boolean).length;
    },
    reset(): void {
      history = [];
    },
  };
}
