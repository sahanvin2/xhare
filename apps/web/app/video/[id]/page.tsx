import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { ShortVideoView } from '@/components/ShortVideoView';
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

async function resolveVideoSeo(id: string) {
  try {
    const res = await fetch(`${API_BASE_INTERNAL}/videos/${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      const v = json?.data ?? json;
      if (v?.id) {
        const hlsAsset = Array.isArray(v.assets) ? v.assets.find((a: any) => a.type === 'hls') : null;
        const rawAsset = Array.isArray(v.assets) ? v.assets.find((a: any) => a.type === 'raw') : null;
        const hashtags = Array.isArray(v.hashtags)
          ? v.hashtags.map((h: any) => h?.hashtag?.name || h?.name).filter(Boolean)
          : [];
        const keywords = Array.isArray(v.seoKeywords) && v.seoKeywords.length > 0 ? v.seoKeywords : hashtags;
        const resolveMediaKey = (key?: string | null) => {
          if (!key) return '';
          if (key.startsWith('http://') || key.startsWith('https://')) return key;
          if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\//i.test(key)) {
            return `https://vz-06af7a96-1ff.b-cdn.net/${key}`;
          }
          return `${API_BASE_PUBLIC}/media/view?key=${encodeURIComponent(key)}`;
        };
        return {
          id: v.id,
          title: v.seoTitle || v.title || v.caption?.slice(0, 80) || 'Watch on Xhare',
          description: v.seoDescription || v.caption || 'Watch creator videos on Xhare.',
          keywords,
          thumbUrl: v.thumbKey
            ? resolveMediaKey(v.thumbKey)
            : 'https://xhare.cc/images/og-image.jpg',
          videoUrl: (v.hlsKey || hlsAsset?.key || rawAsset?.key)
            ? resolveMediaKey(v.hlsKey || hlsAsset?.key || rawAsset?.key)
            : 'https://vz-06af7a96-1ff.b-cdn.net/1649290e-50b7-4502-a885-3ac464a4d5f6/playlist.m3u8',
          durationMs: Number(v.durationMs) > 0 ? Number(v.durationMs) : 14000,
          publishedAt: v.publishedAt || v.createdAt || new Date().toISOString(),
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
    title: mock.seoTitle || mock.title || `${author?.displayName ?? 'Video'} on Xhare`,
    description: mock.seoDescription || mock.caption,
    keywords: mock.seoKeywords ?? mock.hashtags,
    thumbUrl: mock.thumbUrl,
    videoUrl: mock.videoUrl,
    durationMs: mock.durationMs || 6000,
    publishedAt: mock.publishedAt,
    authorName: author?.displayName ?? 'Xhare creator',
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const video = await resolveVideoSeo(params.id);
  if (!video) return { title: 'Video · Xhare' };
  return {
    title: `${video.title} · ${video.authorName}`,
    description: video.description,
    keywords: video.keywords,
    openGraph: {
      title: video.title,
      description: video.description,
      type: 'video.other',
      images: [{ url: video.thumbUrl, width: 720, height: 1280 }],
      videos: [{ url: video.videoUrl, width: 720, height: 1280 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: video.title,
      description: video.description,
      images: [video.thumbUrl],
    },
  };
}

export default async function VideoPage({ params }: Props) {
  const video = await resolveVideoSeo(params.id);

  const jsonLd = video
    ? {
        '@context': 'https://schema.org',
        '@type': 'VideoObject',
        name: video.title,
        description: video.description,
        keywords: video.keywords.join(', '),
        thumbnailUrl: [video.thumbUrl],
        uploadDate: video.publishedAt,
        contentUrl: video.videoUrl,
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
      <ShortVideoView id={params.id} />
    </>
  );
}
