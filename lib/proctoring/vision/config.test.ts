import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROCTORING_THRESHOLDS, VISION_ASSET_VERSION, VISION_PATHS } from './config';

describe('cấu hình giám sát thị giác', () => {
  it('script chép wasm dùng đúng phiên bản thư mục với config (nếu lệch, wasm sẽ nằm sai chỗ)', () => {
    const script = readFileSync(resolve(__dirname, '../../../scripts/copy-vision-assets.mjs'), 'utf8');
    expect(script).toContain(`const ASSET_VERSION = '${VISION_ASSET_VERSION}';`);
  });

  it('mọi đường dẫn asset nằm dưới thư mục có phiên bản', () => {
    for (const path of Object.values(VISION_PATHS)) {
      expect(path.startsWith(`/mediapipe/${VISION_ASSET_VERSION}/`)).toBe(true);
    }
  });

  it('ngưỡng hợp lý: nhịp quét nhanh hơn nhịp hạ cấp, cửa sổ vật thể đòi ≥ 2 lần thấy và không vượt kích thước', () => {
    expect(PROCTORING_THRESHOLDS.landmarkerIntervalMs).toBeLessThan(PROCTORING_THRESHOLDS.slowIntervalMs);
    expect(PROCTORING_THRESHOLDS.phoneWindowRequired).toBeGreaterThanOrEqual(2);
    expect(PROCTORING_THRESHOLDS.bookWindowRequired).toBeGreaterThanOrEqual(2);
    expect(PROCTORING_THRESHOLDS.phoneWindowRequired).toBeLessThan(PROCTORING_THRESHOLDS.phoneWindowSize + 1);
    expect(PROCTORING_THRESHOLDS.bookWindowRequired).toBeLessThan(PROCTORING_THRESHOLDS.bookWindowSize + 1);
    expect(PROCTORING_THRESHOLDS.calibrationMs).toBeGreaterThan(0);
  });
});
