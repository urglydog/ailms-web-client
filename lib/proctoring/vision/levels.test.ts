import { describe, expect, it } from 'vitest';
import { NEVER, PartTracker, trackerConfigs, worstLevel } from './levels';

const cfg = { suspiciousAfterMs: 400, violationAfterMs: 6000, hardViolationAfterMs: 2500, graceMs: 300 };

describe('PartTracker (xanh → vàng → đỏ)', () => {
  it('bình thường luôn xanh', () => {
    const t = new PartTracker(cfg);
    expect(t.update(0, 0)).toBe('safe');
    expect(t.update(5000, 0)).toBe('safe');
  });

  it('bất thường ngắn hơn ngưỡng vàng thì vẫn xanh', () => {
    const t = new PartTracker(cfg);
    expect(t.update(0, 1)).toBe('safe');
    expect(t.update(300, 1)).toBe('safe');
  });

  it('bất thường đủ lâu thì vàng, rất lâu thì đỏ', () => {
    const t = new PartTracker(cfg);
    t.update(0, 1);
    expect(t.update(500, 1)).toBe('suspicious');
    expect(t.update(5900, 1)).toBe('suspicious');
    expect(t.update(6000, 1)).toBe('violation');
  });

  it('mức nặng giữ 2,5s là đỏ ngay, nhanh hơn mức thường', () => {
    const t = new PartTracker(cfg);
    t.update(0, 2);
    expect(t.update(2400, 2)).toBe('suspicious');
    expect(t.update(2500, 2)).toBe('violation');
  });

  it('hạ từ nặng về thường thì đồng hồ "nặng" bắt đầu lại', () => {
    const t = new PartTracker(cfg);
    t.update(0, 2);
    t.update(2000, 1);
    t.update(2100, 2);
    expect(t.update(4000, 2)).toBe('suspicious');
    expect(t.update(4600, 2)).toBe('violation');
  });

  it('quay lại bình thường ngắn hơn thời gian chớp thì KHÔNG reset', () => {
    const t = new PartTracker(cfg);
    t.update(0, 2);
    t.update(2000, 0);
    expect(t.update(2200, 2)).toBe('suspicious');
    expect(t.update(2500, 2)).toBe('violation');
  });

  it('bình thường đủ lâu thì về xanh', () => {
    const t = new PartTracker(cfg);
    t.update(0, 2);
    t.update(3000, 2);
    t.update(3100, 0);
    expect(t.update(3500, 0)).toBe('safe');
  });

  it('reset đưa về xanh ngay', () => {
    const t = new PartTracker(cfg);
    t.update(0, 1);
    t.update(1000, 1);
    t.reset();
    expect(t.update(1100, 0)).toBe('safe');
  });
});

describe('trackerConfigs', () => {
  const th = { noFaceMs: 3000, multiFaceMs: 2000, headTurnedMs: 2000, gazeAwayMs: 3000 };

  it('mốc đỏ khớp ngưỡng thời gian của engine', () => {
    const c = trackerConfigs(th);
    expect(c.presence.violationAfterMs).toBe(3000);
    expect(c.presence.hardViolationAfterMs).toBe(2000);
    expect(c.head.violationAfterMs).toBe(2000);
    expect(c.eyes.violationAfterMs).toBe(3000);
  });

  it('môi không bao giờ tự lên đỏ dù bất thường rất lâu', () => {
    const t = new PartTracker(trackerConfigs(th).mouth);
    t.update(0, 1);
    expect(t.update(10 * 60 * 1000, 1)).toBe('suspicious');
    expect(trackerConfigs(th).mouth.violationAfterMs).toBe(NEVER);
  });

  it('nhiều người (nặng) lên đỏ sau 2s, không thấy mặt (thường) sau 3s', () => {
    const multi = new PartTracker(trackerConfigs(th).presence);
    multi.update(0, 2);
    expect(multi.update(1999, 2)).toBe('suspicious');
    expect(multi.update(2000, 2)).toBe('violation');

    const none = new PartTracker(trackerConfigs(th).presence);
    none.update(0, 1);
    expect(none.update(2999, 1)).toBe('suspicious');
    expect(none.update(3000, 1)).toBe('violation');
  });
});

describe('worstLevel', () => {
  it('chọn mức nặng hơn', () => {
    expect(worstLevel('safe', 'suspicious')).toBe('suspicious');
    expect(worstLevel('violation', 'suspicious')).toBe('violation');
    expect(worstLevel('safe', 'safe')).toBe('safe');
  });
});
