/**
 * Tách danh sách vi phạm (đã xếp theo thời điểm ghi nhận) thành các "phiên làm bài".
 *
 * Mốc `offsetSec` của mỗi vi phạm tính từ lúc BẮT ĐẦU GHI VIDEO. Khi học viên thoát ra rồi vào làm tiếp cùng một
 * lượt thi, video được ghi lại từ đầu nên mốc về 0 — và video cuối cùng chỉ chứa phiên SAU CÙNG. Mốc tụt xuống rõ
 * rệt so với vi phạm liền trước nghĩa là bắt đầu một phiên mới.
 */

/** Mốc tụt ít nhất từng này giây mới coi là phiên mới (bỏ qua sai lệch nhỏ do làm tròn). */
export const SESSION_RESET_DROP_SEC = 10;

/** Chỉ số phiên (0, 1, 2…) của từng vi phạm, cùng thứ tự đầu vào. */
export function splitSessions(offsets: readonly number[]): number[] {
  let session = 0;
  let previous: number | null = null;
  return offsets.map((offset) => {
    if (previous !== null && offset < previous - SESSION_RESET_DROP_SEC) session += 1;
    previous = offset;
    return session;
  });
}
