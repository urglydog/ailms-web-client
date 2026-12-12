import { describe, expect, it } from 'vitest';
import { EDIT_TABS, activeEditTab, editCompletion, editStepDone, editTabHref } from './editNav';

describe('EDIT_TABS', () => {
  it('có 9 tab: 1 lập kế hoạch, 5 thuộc nội dung và 3 thuộc đăng tải, theo thứ tự', () => {
    expect(EDIT_TABS.map((t) => t.key)).toEqual(['goals', 'curriculum', 'materials', 'dubbing', 'resources', 'proctoring', 'basics', 'pricing', 'promotions']);
    expect(EDIT_TABS.filter((t) => t.group === 'content')).toHaveLength(5);
    expect(EDIT_TABS.filter((t) => t.group === 'publish')).toHaveLength(3);
    expect(EDIT_TABS.filter((t) => t.group === 'plan')).toHaveLength(1);
  });
});

describe('editTabHref', () => {
  it('ghép đường dẫn theo mã khóa', () => {
    expect(editTabHref(12, 'pricing')).toBe('/instructor/courses/12/edit/pricing');
  });
});

describe('activeEditTab', () => {
  it('nhận ra tab theo đường dẫn, kể cả trang con', () => {
    expect(activeEditTab('/instructor/courses/12/edit/curriculum', 12)).toBe('curriculum');
    expect(activeEditTab('/instructor/courses/12/edit/materials/folder/3', 12)).toBe('materials');
  });
  it('trang gốc /edit hoặc khóa khác thì không có tab nào', () => {
    expect(activeEditTab('/instructor/courses/12/edit', 12)).toBeNull();
    expect(activeEditTab('/instructor/courses/99/edit/pricing', 12)).toBeNull();
  });
});

describe('editCompletion', () => {
  it('đủ điều kiện thì 100%, mỗi điều kiện thiếu trừ 20%', () => {
    expect(editCompletion({ canSubmit: true, missingConditions: [] })).toBe(100);
    expect(editCompletion({ canSubmit: false, missingConditions: ['a', 'b'] })).toBe(60);
  });
  it('dùng % của máy chủ (khớp danh sách khoá) dù missingConditions có điều kiện tài khoản', () => {
    // Thiếu xác minh định danh + 4 điều kiện nội dung: danh sách hiện 20% nên trình soạn cũng 20%, không phải 0%.
    expect(editCompletion({ canSubmit: false, missingConditions: ['verify', 'b', 'c', 'd', 'e'], completionPercent: 20 })).toBe(20);
    expect(editCompletion({ canSubmit: false, missingConditions: ['verify'], completionPercent: 100 })).toBe(100);
  });
  it('không âm dù thiếu nhiều', () => {
    expect(editCompletion({ canSubmit: false, missingConditions: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] })).toBe(0);
  });
});

describe('editStepDone', () => {
  const base = { title: 'A', description: 'B', thumbnailUrl: 'x', price: 0, isFree: true, chapters: [{ lessons: [1] }], learningOutcomes: ['1', '2', '3', '4'] };
  it('chấm ✓ theo dữ liệu khoá; bước tuỳ chọn trả null', () => {
    expect(editStepDone(base, 'goals')).toBe(true);
    expect(editStepDone({ ...base, learningOutcomes: ['1'] }, 'goals')).toBe(false);
    expect(editStepDone({ ...base, chapters: [{ lessons: [] }] }, 'curriculum')).toBe(false);
    expect(editStepDone({ ...base, thumbnailUrl: null }, 'basics')).toBe(false);
    expect(editStepDone({ ...base, isFree: false, price: 0 }, 'pricing')).toBe(false);
    expect(editStepDone(base, 'materials')).toBeNull();
  });
});
