import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const base =
    process.env.NEXT_PUBLIC_SITE_URL && !process.env.NEXT_PUBLIC_SITE_URL.includes('localhost')
      ? process.env.NEXT_PUBLIC_SITE_URL
      : 'https://xhare.cc';

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/video/*',
          '/watch/*',
          '/profile/*',
          '/@*',
          '/tag/*',
          '/explore',
          '/search',
          '/terms',
          '/privacy',
          '/dmca',
        ],
        disallow: [
          '/admin',
          '/admin/*',
          '/studio',
          '/studio/*',
          '/settings',
          '/settings/*',
          '/api/*',
          '/inbox',
          '/inbox/*',
        ],
      },
      {
        userAgent: 'Googlebot',
        allow: '/',
        disallow: ['/admin/*', '/studio/*', '/settings/*', '/api/*'],
      },
      {
        userAgent: 'Bingbot',
        allow: '/',
        disallow: ['/admin/*', '/studio/*', '/settings/*', '/api/*'],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
