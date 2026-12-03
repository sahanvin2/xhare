/**
 * @type {import('next').NextConfig}
 *
 * Next.js config for the Xhare web client (`@xhare/ui` and `@xhare/config`
 * are workspace packages transpiled on demand).
 */

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://accounts.google.com https://www.payhere.lk https://sandbox.payhere.lk",
  "style-src 'self' 'unsafe-inline' https://cdn-uicons.flaticon.com https://accounts.google.com https://www.payhere.lk https://sandbox.payhere.lk",
  "img-src 'self' data: blob: http://localhost:3001 http://127.0.0.1:3001 https://*.xhare.cc https://vz-06af7a96-1ff.b-cdn.net https://*.b-cdn.net https://f005.backblazeb2.com https://*.backblazeb2.com https://api.dicebear.com https://lh3.googleusercontent.com https://picsum.photos https://fastly.picsum.photos https://i.pravatar.cc https://images.unsplash.com https://assets.mixkit.co https://www.payhere.lk https://sandbox.payhere.lk",
  "font-src 'self' data: https://cdn-uicons.flaticon.com https://www.payhere.lk",
  "media-src 'self' blob: http://localhost:3001 http://127.0.0.1:3001 https://*.xhare.cc https://vz-06af7a96-1ff.b-cdn.net https://*.b-cdn.net https://video.bunnycdn.com https://*.bunnycdn.com https://f005.backblazeb2.com https://*.backblazeb2.com https://commondatastorage.googleapis.com https://assets.mixkit.co",
  "connect-src 'self' blob: https://accounts.google.com https://oauth2.googleapis.com https://www.googleapis.com https://ipwho.is https://ipapi.co https://vz-06af7a96-1ff.b-cdn.net https://*.b-cdn.net https://video.bunnycdn.com https://*.bunnycdn.com https://*.r2.cloudflarestorage.com https://f005.backblazeb2.com https://*.backblazeb2.com https://www.payhere.lk https://sandbox.payhere.lk http://localhost:3001 ws://localhost:3001 http://127.0.0.1:3001 ws://127.0.0.1:3001 https://xhare.cc wss://xhare.cc https://*.xhare.cc wss://*.xhare.cc https://*.swarmcloud.net wss://*.swarmcloud.net https://*.swarmcloud.org wss://*.swarmcloud.org https://*.p2pengine.net wss://*.p2pengine.net https://*.p2pengine.com wss://*.p2pengine.com https://*.meshify.cloud wss://*.meshify.cloud https://*.gooogol.com wss://*.gooogol.com https://*.web3-lab.com wss://*.web3-lab.com https://*.web3-lab.com:2096 wss://*.web3-lab.com:2096 https://*.cdnbye.com wss://*.cdnbye.com",
  "frame-src 'self' https://accounts.google.com https://www.payhere.lk https://sandbox.payhere.lk https://iframe.mediadelivery.net",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com https://www.payhere.lk https://sandbox.payhere.lk",
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: CONTENT_SECURITY_POLICY },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@xhare/ui', '@xhare/config'],
  images: {
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 86400,
    remotePatterns: [
      { protocol: 'https', hostname: 'cdn.xhare.cc' },
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'vz-06af7a96-1ff.b-cdn.net' },
      { protocol: 'https', hostname: '**.b-cdn.net' },
      { protocol: 'https', hostname: 'f005.backblazeb2.com' },
      { protocol: 'https', hostname: '**.backblazeb2.com' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'assets.mixkit.co' },
    ],
  },
  async headers() {
    return [
      { source: '/(.*)', headers: securityHeaders },
      {
        source: '/(favicon.*|icon.*|apple-icon.*|site.webmanifest|images/.*)',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
  async rewrites() {
    return [
      { source: '/@:username', destination: '/profile/:username' },
      { source: '/500', destination: '/server-error' },
    ];
  },
};

export default nextConfig;
