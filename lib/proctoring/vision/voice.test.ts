import { describe, expect, it } from 'vitest';
import { ambientNoise, nextNoiseFloor, voiceRatio, voiceThreshold, type VoiceLimits } from './voice';

const limits: VoiceLimits = { minRms: 3.5, maxThreshold: 10, floorRise: 0.002 };

describe('nextNoiseFloor', () => {
  it('tụt ngay khi yên lặng hơn', () => {
    expect(nextNoiseFloor(20, 0.8, 0.002)).toBeCloseTo(0.8, 6);
  });

  it('nhích lên rất chậm khi to hơn', () => {
    expect(nextNoiseFloor(1, 11, 0.002)).toBeCloseTo(1.02, 6);
  });

  it('nói liên tục 60 giây (120 lần đo, rms 12) KHÔNG kéo ngưỡng lên quá trần', () => {
    let floor = 0.6;
    for (let i = 0; i < 120; i++) floor = nextNoiseFloor(floor, 12, limits.floorRise);
    expect(voiceThreshold(floor, limits)).toBeLessThan(12);
  });
});

describe('voiceThreshold', () => {
  it('phòng rất yên tĩnh: ngưỡng bằng mức tối thiểu', () => {
    expect(voiceThreshold(0.2, limits)).toBe(3.5); // 0.2×3+2 = 2.6 < 3.5
  });

  it('phòng yên tĩnh thường (sàn 0.6): ngưỡng ~3.8', () => {
    expect(voiceThreshold(0.6, limits)).toBeCloseTo(3.8, 6);
  });

  it('nền ồn vừa: ngưỡng tăng theo sàn', () => {
    expect(voiceThreshold(2, limits)).toBe(8);
  });

  it('nền rất ồn: ngưỡng bị kẹp ở trần', () => {
    expect(voiceThreshold(50, limits)).toBe(10);
  });
});

describe('voiceRatio', () => {
  it('chưa đủ mẫu → 0', () => {
    expect(voiceRatio([true, true, true], 6)).toBe(0);
  });

  it('tính tỉ lệ có tiếng', () => {
    expect(voiceRatio([true, true, true, false, true, false, true, true, false, true], 6)).toBeCloseTo(0.7, 6);
  });

  it('toàn yên lặng → 0', () => {
    expect(voiceRatio(new Array(10).fill(false), 6)).toBe(0);
  });
});

describe('ambientNoise', () => {
  it('chưa đủ mẫu → null (chưa kết luận)', () => {
    expect(ambientNoise([1, 2, 3], 40)).toBeNull();
  });

  it('phòng yên tĩnh (có vài tiếng động nhất thời) → trung vị thấp', () => {
    const samples = [...new Array(36).fill(0.8), 15, 20, 12, 9];
    expect(ambientNoise(samples, 40)).toBeCloseTo(0.8, 6);
  });

  it('nền ồn liên tục (quán cà phê) → trung vị cao', () => {
    const samples = new Array(40).fill(11);
    expect(ambientNoise(samples, 40)).toBe(11);
  });
});
