/** Bộ đếm thời gian dùng chung cho các tín hiệu giám sát. HÀM THUẦN theo nghĩa nhận thời gian từ bên ngoài (không gọi Date.now). */

/**
 * "Điều kiện đúng LIÊN TỤC ≥ requiredMs". `update` trả true khi đạt ngưỡng; nếu điều kiện vẫn tiếp tục thì lại trả
 * true sau mỗi requiredMs nữa (để một tình huống kéo dài vẫn được nhắc lại, giống cơ chế leo thang cũ). Điều kiện
 * sai dù một khung là bắt đầu đếm lại từ đầu.
 */
export function createSustained(requiredMs: number) {
  let since: number | null = null;
  return {
    update(active: boolean, now: number): boolean {
      if (!active) {
        since = null;
        return false;
      }
      if (since === null) {
        since = now;
        return false;
      }
      if (now - since >= requiredMs) {
        since = now;
        return true;
      }
      return false;
    },
    reset(): void {
      since = null;
    },
  };
}

/** Cho phép tối đa 1 lần mỗi `intervalMs`. */
export function createThrottle(intervalMs: number) {
  let last = Number.NEGATIVE_INFINITY;
  return {
    allow(now: number): boolean {
      if (now - last < intervalMs) return false;
      last = now;
      return true;
    },
    reset(): void {
      last = Number.NEGATIVE_INFINITY;
    },
  };
}
