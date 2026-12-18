const hosted = process.env.HOTEL_MODE === 'hosted' || Boolean(process.env.VERCEL || process.env.DATABASE_URL)

// Applied to every response, including API routes and static files.
const security = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
  {
    key: 'Permissions-Policy',
    value:
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), browsing-topics=()',
  },
  ...(hosted
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]
    : []),
]

// Photos and icons are not content-hashed, so they get a week plus background revalidation.
const assetCache = {
  key: 'Cache-Control',
  value: 'public, max-age=604800, stale-while-revalidate=2592000',
}

export default {
  poweredByHeader: false,
  compress: true,
  outputFileTracingRoot: process.cwd(),
  devIndicators: false,
  productionBrowserSourceMaps: false,
  // The app serves its own optimized WebP files and does not need the remote URL optimizer.
  images: { unoptimized: true },
  agentRules: false,
  experimental: { agentUpgrade: false },
  reactStrictMode: true,
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'sharp'],
  async headers() {
    return [
      { source: '/:path*', headers: security },
      {
        // JSON endpoints never render markup, so they get the strictest policy.
        source: '/api/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: "default-src 'none'; frame-ancestors 'none'" },
        ],
      },
      { source: '/images/:file*', headers: [assetCache] },
      { source: '/icon-:size.png', headers: [assetCache] },
      {
        // The worker must always be revalidated so fixes reach returning guests.
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ]
  },
}
