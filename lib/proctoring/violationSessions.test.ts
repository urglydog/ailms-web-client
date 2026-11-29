import { describe, expect, it } from 'vitest';
import { splitSessions } from './violationSessions';

describe('splitSessions', () => {
  it('một phiên liên tục → toàn bộ là phiên 0', () => {
    expect(splitSessions([5, 20, 60, 61, 300])).toEqual([0, 0, 0, 0, 0]);
  });

  it('mốc tụt về gần 0 sau khi vào làm tiếp → phiên mới (đúng trường hợp 0:49…4:06 rồi 0:14…)', () => {
    expect(splitSessions([49, 53, 76, 246, 14, 20, 53, 124])).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
  });

  it('nhiều lần vào lại → nhiều phiên', () => {
    expect(splitSessions([30, 100, 5, 80, 2, 9])).toEqual([0, 0, 1, 1, 2, 2]);
  });

  it('sai lệch nhỏ (≤ 10 giây) không bị coi là phiên mới', () => {
    expect(splitSessions([100, 95, 108])).toEqual([0, 0, 0]);
  });

  it('danh sách rỗng', () => {
    expect(splitSessions([])).toEqual([]);
  });
});
