import { describe, expect, it } from 'vitest';
import { createSustained, createThrottle } from './timing';

describe('createSustained', () => {
  it('chỉ báo khi điều kiện đúng liên tục đủ thời gian, rồi nhắc lại sau mỗi khoảng đó', () => {
    const s = createSustained(3000);
    expect(s.update(true, 0)).toBe(false);
    expect(s.update(true, 2900)).toBe(false);
    expect(s.update(true, 3000)).toBe(true);
    expect(s.update(true, 5000)).toBe(false);
    expect(s.update(true, 6000)).toBe(true);
  });

  it('điều kiện sai dù một khung thì đếm lại từ đầu', () => {
    const s = createSustained(3000);
    s.update(true, 0);
    s.update(true, 2500);
    s.update(false, 2600);
    expect(s.update(true, 3000)).toBe(false);
    expect(s.update(true, 5900)).toBe(false);
    expect(s.update(true, 6000)).toBe(true);
  });
});

describe('createThrottle', () => {
  it('tối đa 1 lần mỗi khoảng', () => {
    const t = createThrottle(20_000);
    expect(t.allow(1000)).toBe(true);
    expect(t.allow(15_000)).toBe(false);
    expect(t.allow(21_000)).toBe(true);
  });
});
