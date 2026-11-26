import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { WatchView } from '@/components/WatchView';
import { getVideo, getUserById } from '@/lib/mock/db';

export const dynamic = 'force-dynamic';

interface Props {
  params: { id: string };
}

const API_INTERNAL = (
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:3001'
).replace(/\/+$/, '');
const API_PUBLIC = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');
const API_BASE_INTERNAL = API_INTERNAL.endsWith('/api/v1') ? API_INTERNAL : `${API_INTERNAL}/api/v1`;
const API_BASE_PUBLIC = API_PUBLIC.endsWith('/api/v1') ? API_PUBLIC : `${API_PUBLIC}/api/v1`;

async function resolveWatchMeta(id: string) {
  try {
    const res = await fetch(`${API_BASE_INTERNAL}/videos/${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      const v = json?.data ?? json;
      if (v?.id) {
        const keywords = Array.isArray(v.seoKeywords) ? v.seoKeywords : [];
        return {
          id: v.id,
          title: v.seoTitle || v.title || v.caption?.slice(0, 80) || 'Watch on Xhare',
          description: v.seoDescription || v.caption || 'Watch video on Xhare.',
          keywords,
          thumbUrl: v.thumbKey
            ? `${API_BASE_PUBLIC}/media/view?key=${encodeURIComponent(v.thumbKey)}`
            : 'https://xhare.cc/images/og-image.jpg',
          publishedAt: v.publishedAt || v.createdAt || new Date().toISOString(),
          durationMs: Number(v.durationMs) > 0 ? Number(v.durationMs) : 6000,
          authorName: v.author?.displayName || v.author?.username || 'Xhare creator',
        };
      }
    }
  } catch {}

  const mock = getVideo(id);
  if (!mock) return null;
  const author = getUserById(mock.authorId);
  return {
    id: mock.id,
    title: mock.seoTitle || mock.title,
    description: mock.seoDescription || mock.description,
    keywords: mock.seoKeywords ?? mock.hashtags,
    thumbUrl: mock.thumbUrl,
    publishedAt: mock.publishedAt,
    durationMs: mock.durationMs || 6000,
    authorName: author?.displayName ?? 'Xhare creator',
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const video = await resolveWatchMeta(params.id);
  if (!video) return { title: 'Watch · Xhare' };
  return {
    title: video.title,
    description: video.description,
    keywords: video.keywords,
    openGraph: {
      title: video.title,
      description: video.description,
      type: 'video.other',
      images: [{ url: video.thumbUrl }],
    },
  };
}

export default async function WatchPage({ params }: Props) {
  const video = await resolveWatchMeta(params.id);

  // Do not prematurely 404 on SSR: logged-in creators opening private/draft/scheduled
  // videos authenticate on the client where WatchView fetches with their session token.
  const jsonLd = video
    ? {
        '@context': 'https://schema.org',
        '@type': 'VideoObject',
        name: video.title,
        description: video.description,
        keywords: video.keywords.join(', '),
        thumbnailUrl: [video.thumbUrl],
        uploadDate: video.publishedAt,
        duration: `PT${Math.max(1, Math.round(video.durationMs / 1000))}S`,
        author: { '@type': 'Person', name: video.authorName },
      }
    : null;

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
      <WatchView id={params.id} />
    </>
  );
}
