import type { MetadataRoute } from 'next';

import { hashtags, users, videos } from '@/lib/mock/data';

export default function sitemap(): MetadataRoute.Sitemap {
  const base =
    process.env.NEXT_PUBLIC_SITE_URL && !process.env.NEXT_PUBLIC_SITE_URL.includes('localhost')
      ? process.env.NEXT_PUBLIC_SITE_URL
      : 'https://xhare.cc';
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified: now, changeFrequency: 'hourly', priority: 1.0 },
    { url: `${base}/explore`, lastModified: now, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${base}/search`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${base}/login`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/signup`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/upload`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/terms`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${base}/privacy`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${base}/dmca`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
  ];

  const profileRoutes: MetadataRoute.Sitemap = users.flatMap((c) => [
    {
      url: `${base}/profile/${c.username}`,
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: 0.8,
    },
    {
      url: `${base}/@${c.username}`,
      lastModified: now,
      changeFrequency: 'daily' as const,
      priority: 0.8,
    },
  ]);

  const videoRoutes: MetadataRoute.Sitemap = videos.map((video) => ({
    url: `${base}/video/${video.id}`,
    lastModified: video.publishedAt ? new Date(video.publishedAt) : now,
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }));

  const tagRoutes: MetadataRoute.Sitemap = hashtags.map((tag) => ({
    url: `${base}/tag/${tag.slug}`,
    lastModified: now,
    changeFrequency: 'daily' as const,
    priority: 0.6,
  }));

  return [...staticRoutes, ...profileRoutes, ...videoRoutes, ...tagRoutes];
}
