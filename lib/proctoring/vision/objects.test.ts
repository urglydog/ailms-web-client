import { describe, expect, it } from 'vitest';
import { bestScores, createHitWindow, summarizeObjects, topCategory } from './objects';

const limits = { phoneScore: 0.5, bookScore: 0.5 };

describe('summarizeObjects', () => {
  it('lấy điểm cao nhất của điện thoại và sách, bỏ qua dưới ngưỡng và loại khác', () => {
    const hits = summarizeObjects(
      [
        { categories: [{ categoryName: 'cell phone', score: 0.72 }] },
        { categories: [{ categoryName: 'cell phone', score: 0.55 }] },
        { categories: [{ categoryName: 'book', score: 0.4 }] },
        { categories: [{ categoryName: 'person', score: 0.99 }] },
      ],
      limits,
    );
    expect(hits.phone).toBeCloseTo(0.72, 6);
    expect(hits.book).toBe(0);
  });

  it('không phân biệt hoa/thường và khoảng trắng thừa', () => {
    expect(summarizeObjects([{ categories: [{ categoryName: ' Book ', score: 0.8 }] }], limits).book).toBeCloseTo(0.8, 6);
  });

  it('không có phát hiện → 0', () => {
    expect(summarizeObjects([], limits)).toEqual({ phone: 0, book: 0 });
  });
});

describe('createHitWindow', () => {
  it('đếm số lần thấy trong các lần quét gần nhất, kể cả khi bị ngắt quãng', () => {
    const w = createHitWindow(5);
    expect(w.push(true)).toBe(1);
    expect(w.push(false)).toBe(1);
    expect(w.push(true)).toBe(2); // 2 lần trong 3 lần quét dù không liên tiếp
  });

  it('lần quét cũ trượt ra khỏi cửa sổ', () => {
    const w = createHitWindow(3);
    w.push(true);
    w.push(false);
    w.push(false);
    expect(w.push(false)).toBe(0); // lần "true" đầu đã trượt ra
  });

  it('reset xóa lịch sử', () => {
    const w = createHitWindow(3);
    w.push(true);
    w.reset();
    expect(w.push(false)).toBe(0);
  });
});

describe('bestScores', () => {
  it('lấy điểm cao nhất kể cả dưới ngưỡng (để chẩn đoán)', () => {
    const hits = bestScores([
      { categories: [{ categoryName: 'cell phone', score: 0.21 }] },
      { categories: [{ categoryName: 'cell phone', score: 0.33 }, { categoryName: 'book', score: 0.28 }] },
      { categories: [{ categoryName: 'person', score: 0.9 }] },
    ]);
    expect(hits.phone).toBeCloseTo(0.33, 6);
    expect(hits.book).toBeCloseTo(0.28, 6);
  });

  it('không có gì → 0', () => {
    expect(bestScores([])).toEqual({ phone: 0, book: 0 });
  });
});

describe('topCategory', () => {
  it('vật có điểm cao nhất, kể cả loại khác', () => {
    expect(topCategory([{ categories: [{ categoryName: 'person', score: 0.87 }, { categoryName: 'cell phone', score: 0.3 }] }])).toBe('person 0.87');
  });

  it('không có gì → chuỗi báo không thấy', () => {
    expect(topCategory([])).toBe('không thấy gì');
  });
});
