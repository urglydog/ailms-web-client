import { describe, expect, it } from 'vitest';
import {
  BaselineCollector,
  GAZE_SIDE_HARD,
  GAZE_SIDE_SOFT,
  LM_CHIN,
  LM_COUNT_WITH_IRIS,
  LM_LEFT_EYE_INNER,
  LM_LEFT_EYE_OUTER,
  LM_NOSE_TIP,
  LM_RIGHT_EYE_INNER,
  LM_RIGHT_EYE_OUTER,
  PartTracker,
  TRACKER_CONFIG,
  assessGaze,
  assessHead,
  blendshapeScores,
  headPoseFromLandmarks,
  isTalking,
  median,
  worstLevel,
  type TalkSample,
} from './faceSignals';

/** Mặt nhìn thẳng trên khung 100×100: mắt ở y=0.4, mũi ở giữa, cằm ở y=0.8. */
function frontalFace(noseX = 0.5, noseY = 0.55) {
  const lm = Array.from({ length: LM_COUNT_WITH_IRIS }, () => ({ x: 0.5, y: 0.5 }));
  lm[LM_RIGHT_EYE_OUTER] = { x: 0.35, y: 0.4 };
  lm[LM_RIGHT_EYE_INNER] = { x: 0.45, y: 0.4 };
  lm[LM_LEFT_EYE_INNER] = { x: 0.55, y: 0.4 };
  lm[LM_LEFT_EYE_OUTER] = { x: 0.65, y: 0.4 };
  lm[LM_NOSE_TIP] = { x: noseX, y: noseY };
  lm[LM_CHIN] = { x: 0.5, y: 0.8 };
  return lm;
}

describe('headPoseFromLandmarks', () => {
  it('mặt nhìn thẳng cho yaw ≈ 0', () => {
    const pose = headPoseFromLandmarks(frontalFace(), 100, 100);
    expect(pose).not.toBeNull();
    expect(pose?.yaw).toBeCloseTo(0, 5);
  });

  it('mũi lệch sang bên làm yaw đổi dấu theo chiều lệch', () => {
    const right = headPoseFromLandmarks(frontalFace(0.6), 100, 100);
    const left = headPoseFromLandmarks(frontalFace(0.4), 100, 100);
    expect(right?.yaw).toBeGreaterThan(0);
    expect(left?.yaw).toBeLessThan(0);
  });

  it('thiếu điểm mốc thì trả null thay vì ném lỗi', () => {
    expect(headPoseFromLandmarks([], 100, 100)).toBeNull();
  });
});

describe('assessHead', () => {
  const base = { yaw: 0, pitch: 0.4 };

  it('gần baseline là bình thường', () => {
    expect(assessHead({ yaw: 0.05, pitch: 0.42 }, base)).toEqual({ severity: 0, reason: null });
  });

  it('lệch yaw vừa là mức nhẹ, nhãn "quay đầu"', () => {
    expect(assessHead({ yaw: 0.22, pitch: 0.4 }, base)).toEqual({ severity: 1, reason: 'turn' });
  });

  it('lệch yaw nhiều là mức rõ', () => {
    expect(assessHead({ yaw: -0.35, pitch: 0.4 }, base)).toEqual({ severity: 2, reason: 'turn' });
  });

  it('lệch pitch là nhãn "cúi/ngẩng"', () => {
    expect(assessHead({ yaw: 0, pitch: 0.65 }, base)).toEqual({ severity: 2, reason: 'tilt' });
  });
});

describe('assessGaze', () => {
  it('mắt nhìn thẳng là bình thường', () => {
    expect(assessGaze({}).severity).toBe(0);
  });

  it('liếc sang trái của học viên (mắt trái Out + mắt phải In) là liếc ngang', () => {
    const r = assessGaze({ eyeLookOutLeft: 0.6, eyeLookInRight: 0.6 });
    expect(r).toEqual({ severity: 1, reason: 'side' });
  });

  it('liếc sang phải của học viên (mắt trái In + mắt phải Out) cũng là liếc ngang', () => {
    const r = assessGaze({ eyeLookInLeft: 0.55, eyeLookOutRight: 0.55 });
    expect(r.reason).toBe('side');
    expect(r.severity).toBe(1);
  });

  it('liếc ngang rất mạnh là mức rõ', () => {
    const r = assessGaze({ eyeLookOutLeft: GAZE_SIDE_HARD, eyeLookInRight: GAZE_SIDE_HARD });
    expect(r.severity).toBe(2);
  });

  it('dưới ngưỡng nhẹ thì bỏ qua', () => {
    const v = GAZE_SIDE_SOFT - 0.1;
    expect(assessGaze({ eyeLookOutLeft: v, eyeLookInRight: v }).severity).toBe(0);
  });

  it('nhìn xuống chỉ ở mức nhẹ, không bao giờ "rõ"', () => {
    expect(assessGaze({ eyeLookDownLeft: 0.95, eyeLookDownRight: 0.95 })).toEqual({ severity: 1, reason: 'down' });
  });

  it('nhìn lên có nhãn riêng', () => {
    expect(assessGaze({ eyeLookUpLeft: 0.8, eyeLookUpRight: 0.8 })).toEqual({ severity: 1, reason: 'up' });
  });
});

describe('blendshapeScores', () => {
  it('đổi danh sách category thành bảng tên → điểm', () => {
    expect(blendshapeScores([{ categoryName: 'jawOpen', score: 0.3 }])).toEqual({ jawOpen: 0.3 });
  });
});

describe('isTalking', () => {
  const wave = (values: number[], stepMs = 100): TalkSample[] => values.map((v, i) => ({ t: i * stepMs, v }));

  it('hàm đóng/mở đều đặn là đang nói', () => {
    const samples = wave([0.02, 0.3, 0.05, 0.28, 0.04, 0.3, 0.03, 0.25]);
    expect(isTalking(samples, 700)).toBe(true);
  });

  it('há miệng giữ nguyên (ngáp) không phải nói', () => {
    expect(isTalking(wave([0.4, 0.41, 0.4, 0.42, 0.4, 0.41, 0.4]), 600)).toBe(false);
  });

  it('miệng đóng yên không phải nói', () => {
    expect(isTalking(wave([0.01, 0.01, 0.02, 0.01, 0.01, 0.01, 0.01]), 600)).toBe(false);
  });

  it('quá ít mẫu thì chưa kết luận', () => {
    expect(isTalking(wave([0.02, 0.3, 0.02]), 200)).toBe(false);
  });

  it('chỉ tính mẫu trong cửa sổ gần nhất', () => {
    const old = wave([0.02, 0.3, 0.05, 0.28, 0.04, 0.3, 0.03, 0.25]);
    expect(isTalking(old, 700 + 5000)).toBe(false);
  });
});

describe('median / BaselineCollector', () => {
  it('median của số lẻ và số chẵn phần tử', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBe(0);
  });

  it('chưa đủ thời gian hoặc chưa đủ mẫu thì chưa có baseline', () => {
    const c = new BaselineCollector(1000, 3);
    expect(c.add({ yaw: 0.1, pitch: 0.4 }, 0)).toBeNull();
    expect(c.add({ yaw: 0.1, pitch: 0.4 }, 500)).toBeNull();
    expect(c.baseline).toBeNull();
  });

  it('đủ thời gian và mẫu thì lấy trung vị, bỏ qua mẫu nhiễu', () => {
    const c = new BaselineCollector(1000, 3);
    c.add({ yaw: 0.1, pitch: 0.4 }, 0);
    c.add({ yaw: 0.9, pitch: 0.4 }, 300); // nhiễu
    c.add({ yaw: 0.12, pitch: 0.4 }, 600);
    const result = c.add({ yaw: 0.11, pitch: 0.4 }, 1000);
    expect(result?.yaw).toBeCloseTo(0.115, 5);
  });

  it('đã có baseline thì giữ nguyên, không đổi theo mẫu sau', () => {
    const c = new BaselineCollector(0, 1);
    const first = c.add({ yaw: 0.1, pitch: 0.4 }, 0);
    const second = c.add({ yaw: 0.8, pitch: 0.9 }, 100);
    expect(second).toEqual(first);
  });
});

describe('PartTracker (xanh → vàng → đỏ)', () => {
  const cfg = { suspiciousAfterMs: 400, violationAfterMs: 6000, hardViolationAfterMs: 2500, graceMs: 300 };

  it('bình thường luôn xanh', () => {
    const t = new PartTracker(cfg);
    expect(t.update(0, 0)).toBe('safe');
    expect(t.update(5000, 0)).toBe('safe');
  });

  it('lệch ngắn hơn ngưỡng vàng thì vẫn xanh', () => {
    const t = new PartTracker(cfg);
    expect(t.update(0, 1)).toBe('safe');
    expect(t.update(300, 1)).toBe('safe');
  });

  it('lệch nhẹ đủ lâu thì vàng, lệch nhẹ rất lâu thì đỏ', () => {
    const t = new PartTracker(cfg);
    t.update(0, 1);
    expect(t.update(500, 1)).toBe('suspicious');
    expect(t.update(5900, 1)).toBe('suspicious');
    expect(t.update(6000, 1)).toBe('violation');
  });

  it('lệch rõ giữ 2,5s là đỏ ngay, nhanh hơn lệch nhẹ', () => {
    const t = new PartTracker(cfg);
    t.update(0, 2);
    expect(t.update(2400, 2)).toBe('suspicious');
    expect(t.update(2500, 2)).toBe('violation');
  });

  it('chuyển từ rõ về nhẹ thì đồng hồ "rõ" bắt đầu lại', () => {
    const t = new PartTracker(cfg);
    t.update(0, 2);
    t.update(2000, 1); // hạ về nhẹ
    t.update(2100, 2); // rõ trở lại, tính lại từ 2100
    expect(t.update(4000, 2)).toBe('suspicious');
    expect(t.update(4600, 2)).toBe('violation');
  });

  it('quay lại bình thường ngắn hơn thời gian chớp thì KHÔNG reset', () => {
    const t = new PartTracker(cfg);
    t.update(0, 2);
    t.update(2000, 0);
    expect(t.update(2200, 2)).toBe('suspicious');
    expect(t.update(2500, 2)).toBe('violation'); // hardSince không bị xoá nhầm nên vẫn tính từ 0
  });

  it('bình thường đủ lâu thì về xanh', () => {
    const t = new PartTracker(cfg);
    t.update(0, 2);
    t.update(3000, 2);
    t.update(3100, 0);
    expect(t.update(3500, 0)).toBe('safe');
  });

  it('mouth không bao giờ tự lên đỏ dù lệch rất lâu', () => {
    const t = new PartTracker(TRACKER_CONFIG.mouth);
    t.update(0, 1);
    expect(t.update(10 * 60 * 1000, 1)).toBe('suspicious');
  });
});

describe('worstLevel', () => {
  it('chọn mức nặng hơn', () => {
    expect(worstLevel('safe', 'suspicious')).toBe('suspicious');
    expect(worstLevel('violation', 'suspicious')).toBe('violation');
    expect(worstLevel('safe', 'safe')).toBe('safe');
  });
});
