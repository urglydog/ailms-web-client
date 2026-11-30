// Chép wasm của @mediapipe/tasks-vision vào public/mediapipe/<phiên bản>/wasm để TỰ HOST (không phụ thuộc CDN lúc thi).
// Chạy tự động ở `postinstall` (kể cả trên Vercel); thư mục đích không commit (xem .gitignore).
// QUAN TRỌNG: ASSET_VERSION phải khớp VISION_ASSET_VERSION trong lib/proctoring/vision/config.ts (có test kiểm tra).
// Script không bao giờ làm hỏng bước cài đặt: thiếu gói hoặc lỗi chép thì chỉ cảnh báo và thoát bình thường —
// khi đó giám sát v2 tự rơi về face-api.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ASSET_VERSION = 'v1';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const dest = resolve(root, 'public/mediapipe', ASSET_VERSION, 'wasm');

try {
  if (!existsSync(src)) {
    console.warn('[vision-assets] Chưa có @mediapipe/tasks-vision trong node_modules, bỏ qua.');
  } else {
    mkdirSync(dest, { recursive: true });
    cpSync(src, dest, { recursive: true });
    console.log('[vision-assets] Đã chép wasm →', dest);
  }
} catch (err) {
  console.warn('[vision-assets] Không chép được wasm (bỏ qua):', err instanceof Error ? err.message : err);
}
