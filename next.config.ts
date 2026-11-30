import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,

  /**
   * Chặn build khi có lỗi TypeScript hoặc ESLint.
   * Quy chuẩn dự án là zero `any` nên không được nới hai mục này.
   */
  typescript: { ignoreBuildErrors: false },
  eslint: { ignoreDuringBuilds: false },

  images: {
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
        // Model + wasm MediaPipe (~18MB, lớp phủ giám sát thi): đổi rất hiếm nên cache dài hạn,
        // học viên chỉ tải 1 lần. Nếu thay file, đổi tên file hoặc nâng version đường dẫn.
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
