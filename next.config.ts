import type { NextConfig } from 'next';

/**
 * CSP chạy chế độ Report-Only (09/12/2026): trình duyệt chỉ ghi vi phạm vào Console, KHÔNG chặn gì, nên không thể làm
 * hỏng trang đang chạy. Cần có inline script (theme init ở app/layout.tsx), YouTube iframe, Google Sign-In,
 * LiveKit (wss), Backblaze B2, MediaPipe wasm. Khi dùng các màn chính trên bản Vercel preview mà Console không còn
 * báo vi phạm thì đổi key bên dưới thành 'Content-Security-Policy' để bật thật.
 */
const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://accounts.google.com https://www.youtube.com https://s.ytimg.com https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https: wss: blob: data:",
  "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://accounts.google.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
  "frame-ancestors 'self'",
].join('; ');

const nextConfig: NextConfig = {
  reactStrictMode: true,

  /**
   * Chặn build khi có lỗi TypeScript hoặc ESLint.
   * Quy chuẩn dự án là zero `any` nên không được nới hai mục này.
   */
  typescript: { ignoreBuildErrors: false },
  eslint: { ignoreDuringBuilds: false },

  images: {
    // BUG THẬT (17/12/2026): Vercel Hobby hết hạn mức tối ưu ảnh trong tháng → mọi ảnh `next/image` chưa có
    // trong bộ đệm trả 402 OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED (ảnh vỡ, chỉ hiện chữ alt) — gặp đầu tiên ở
    // thẻ khóa học của chatbot Discovery. Tắt tối ưu để trình duyệt tải ảnh thẳng từ nguồn (YouTube/Backblaze
    // đều đã có CDN), không phụ thuộc hạn mức Vercel nữa.
    unoptimized: true,
    remotePatterns: [
      // Ảnh bìa khoá học và avatar nằm trên Backblaze B2 sau Cloudflare CDN
      { protocol: 'https', hostname: '*.backblazeb2.com' },
      { protocol: 'https', hostname: '*.cloudflarestorage.com' },
      // Thumbnail của video YouTube (Lesson.videoSource = YOUTUBE)
      { protocol: 'https', hostname: 'i.ytimg.com' },
      { protocol: 'https', hostname: 'img.youtube.com' },
      // Ảnh minh họa chủ đề ở trang chủ
      { protocol: 'https', hostname: 'images.unsplash.com' },
      // Placeholder data
      { protocol: 'https', hostname: 'picsum.photos' },
    ],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'unsafe-none',
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Camera/mic chỉ trang của mình dùng (giám sát thi, LiveKit). KHÔNG khai báo fullscreen/autoplay ở đây:
          // làm vậy sẽ chặn nút toàn màn hình của khung YouTube nhúng.
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), display-capture=(self), geolocation=(), usb=(), payment=()' },
          { key: 'Content-Security-Policy-Report-Only', value: CSP_REPORT_ONLY },
        ],
      },
      {
        // no-cache (không phải no-store) để Vercel CDN vẫn revalidate, tránh kẹt SW cũ
        // khi file này được cập nhật ở các giai đoạn PWA sau.
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        // Model + wasm MediaPipe tự host cho giám sát thi: đường dẫn có số phiên bản (/mediapipe/v1/...) nên
        // cache 1 năm an toàn; đổi model/wasm thì tăng VISION_ASSET_VERSION để học viên tải bản mới.
        source: '/mediapipe/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/manifest.json',
        headers: [{ key: 'Content-Type', value: 'application/manifest+json' }],
      },
    ];
  },
};

export default nextConfig;
