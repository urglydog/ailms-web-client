import { describe, expect, it } from 'vitest';
import { bestScores, nextStreak, summarizeObjects, topCategory } from './objects';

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

describe('nextStreak', () => {
  it('cộng dồn khi thấy liên tiếp, mất một lần là về 0', () => {
    let n = 0;
    n = nextStreak(n, true);
    n = nextStreak(n, true);
    expect(n).toBe(2);
    n = nextStreak(n, false);
    expect(n).toBe(0);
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
