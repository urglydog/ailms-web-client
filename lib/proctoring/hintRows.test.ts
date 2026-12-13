import { describe, expect, it } from 'vitest';
import { buildRows, HINT_TYPES } from './hintRows';

const v = (type: string, offsetSec: number) => ({ type, offsetSec });

describe('buildRows', () => {
  it('vi phạm tính điểm luôn là dòng riêng, không bao giờ bị gộp', () => {
    const items = [v('TAB_SWITCH', 10), v('TAB_SWITCH', 20), v('TAB_SWITCH', 30)];
    const rows = buildRows(items, [0, 0, 0]);
    expect(rows.length).toBe(3);
    expect(rows.every((r) => !r.isHint && r.count === 1)).toBe(true);
  });

  it('gộp tín hiệu gợi ý cùng loại ở gần nhau (≤ 60 giây) thành một dòng ×n', () => {
    const items = [v('PHONE_DETECTED', 185), v('PHONE_DETECTED', 212), v('PHONE_DETECTED', 243)];
    const rows = buildRows(items, [0, 0, 0]);
    expect(rows.length).toBe(1);
    expect(rows[0]?.count).toBe(3);
    expect(rows[0]?.item.offsetSec).toBe(185);
    expect(rows[0]?.lastOffsetSec).toBe(243);
    expect(rows[0]?.isHint).toBe(true);
  });

  it('cách nhau quá 60 giây thì là hai dòng', () => {
    const rows = buildRows([v('TAB_SWITCH', 0), v('BOOK_DETECTED', 84), v('BOOK_DETECTED', 200)], [0, 0, 0]);
    expect(rows.map((r) => r.item.type)).toEqual(['TAB_SWITCH', 'BOOK_DETECTED', 'BOOK_DETECTED']);
  });

  it('xen kẽ loại khác vẫn gộp đúng theo từng loại và giữ thứ tự xuất hiện đầu tiên', () => {
    const items = [v('PHONE_DETECTED', 10), v('LIP_MOVEMENT', 15), v('PHONE_DETECTED', 30), v('TAB_SWITCH', 35), v('LIP_MOVEMENT', 40)];
    const rows = buildRows(items, [0, 0, 0, 0, 0]);
    expect(rows.map((r) => `${r.item.type}×${r.count}`)).toEqual(['PHONE_DETECTED×2', 'LIP_MOVEMENT×2', 'TAB_SWITCH×1']);
  });

  it('không gộp qua ranh giới giữa các phiên làm bài', () => {
    const items = [v('PHONE_DETECTED', 100), v('PHONE_DETECTED', 120), v('PHONE_DETECTED', 130)];
    const rows = buildRows(items, [0, 0, 1]);
    expect(rows.map((r) => r.count)).toEqual([2, 1]);
  });

  it('chỉ số dòng gốc được giữ để mở rộng/tua đúng', () => {
    const rows = buildRows([v('TAB_SWITCH', 5), v('PHONE_DETECTED', 10), v('PHONE_DETECTED', 20)], [0, 0, 0]);
    expect(rows.map((r) => r.index)).toEqual([0, 1]);
  });

  it('HINT_TYPES gồm đúng 10 loại tín hiệu thị giác/âm thanh (kể cả không có mặt, nhiều mặt)', () => {
    expect(HINT_TYPES.size).toBe(10);
    expect(HINT_TYPES.has('NO_FACE')).toBe(true);
    expect(HINT_TYPES.has('MULTIPLE_FACES')).toBe(true);
    expect(HINT_TYPES.has('TAB_SWITCH')).toBe(false);
    expect(HINT_TYPES.has('SOUND_DETECTED')).toBe(true);
  });
});
