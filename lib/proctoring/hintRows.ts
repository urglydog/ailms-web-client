/**
 * Dòng hiển thị trong danh sách vi phạm của giảng viên.
 *
 * Tín hiệu "gợi ý" (camera/mic chạy trên trình duyệt, chưa hiệu chỉnh) được BE ghi lại nhưng KHÔNG tính vào số vi phạm
 * và không gây tự nộp bài. Mỗi loại tối đa 1 dòng / 20 giây nên một đoạn dài sẽ sinh nhiều dòng giống nhau; gộp các dòng
 * cùng loại, cùng phiên, cách nhau không quá `windowSec` giây thành một dòng "×n" để danh sách đọc được.
 */

/** Các loại tín hiệu gợi ý (khớp danh sách "chỉ ghi nhận" mặc định ở BE, `PROCTORING_VIOLATION_TYPES_ADVISORY`). */
export const HINT_TYPES: ReadonlySet<string> = new Set([
  'NO_FACE',
  'MULTIPLE_FACES',
  'GAZE_AWAY',
  'EYE_GAZE_AWAY',
  'TALKING_DETECTED',
  'LIP_MOVEMENT',
  'PHONE_DETECTED',
  'BOOK_DETECTED',
  'SOUND_DETECTED',
  'GAZE_UNKNOWN',
]);

export interface ViolationRowInput {
  type: string;
  offsetSec: number;
}

export interface ViolationRow<T extends ViolationRowInput> {
  /** Dòng đầu tiên của nhóm (dùng để lấy nhãn, chi tiết, mốc bắt đầu). */
  item: T;
  /** Chỉ số của `item` trong danh sách gốc. */
  index: number;
  /** Số dòng gốc đã gộp (1 = không gộp). */
  count: number;
  /** Mốc của dòng gốc cuối cùng trong nhóm. */
  lastOffsetSec: number;
  isHint: boolean;
}

export function buildRows<T extends ViolationRowInput>(
  items: readonly T[],
  sessions: readonly number[],
  windowSec = 60,
): ViolationRow<T>[] {
  const rows: ViolationRow<T>[] = [];
  const lastRowOfType = new Map<string, number>();

  items.forEach((item, index) => {
    const isHint = HINT_TYPES.has(item.type);
    const session = sessions[index] ?? 0;
    if (isHint) {
      const key = `${session}:${item.type}`;
      const previousIdx = lastRowOfType.get(key);
      const previous = previousIdx === undefined ? undefined : rows[previousIdx];
      if (previous && item.offsetSec - previous.lastOffsetSec <= windowSec) {
        previous.count += 1;
        previous.lastOffsetSec = item.offsetSec;
        return;
      }
      lastRowOfType.set(key, rows.length);
    }
    rows.push({ item, index, count: 1, lastOffsetSec: item.offsetSec, isHint });
  });
  return rows;
}
