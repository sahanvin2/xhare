import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { Badge, Icon, SoundChip } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { VideoGridCard } from '@/components/VideoGridCard';
import { getSound, getUserById, listVideosBySound } from '@/lib/mock/db';
import type { VideoView } from '@/lib/mock/types';
import { formatCount } from '@/lib/utils';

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

async function fetchSoundAndVideos(id: string) {
  try {
    const [soundRes, vidRes] = await Promise.all([
      fetch(`${API_BASE_INTERNAL}/sounds/${encodeURIComponent(id)}`, { cache: 'no-store' }),
      fetch(`${API_BASE_INTERNAL}/sounds/${encodeURIComponent(id)}/videos?limit=30`, { cache: 'no-store' }),
    ]);
    if (soundRes.ok) {
      const sJson = await soundRes.json();
      const s = sJson?.data ?? sJson;
      const vJson = vidRes.ok ? await vidRes.json() : { items: [] };
      const rawVideos = (vJson?.data ?? vJson)?.items ?? [];
      const videos: VideoView[] = Array.isArray(rawVideos)
        ? rawVideos.map((v: any) => {
            const rawAsset = Array.isArray(v.assets) ? v.assets.find((a: any) => a.type === 'raw') : null;
            return {
              id: v.id,
              authorId: v.authorId || v.author?.id || 'usr_sahan',
              kind: v.kind || 'SHORT',
              title: v.title || v.caption?.slice(0, 60) || 'Xhare Video',
              caption: v.caption || '',
              description: v.caption || '',
              durationMs: v.durationMs || 6000,
              thumbUrl: v.thumbKey
                ? `${API_BASE_PUBLIC}/media/view?key=${encodeURIComponent(v.thumbKey)}`
                : '/images/og-image.jpg',
              videoUrl: rawAsset?.key
                ? `${API_BASE_PUBLIC}/media/view?key=${encodeURIComponent(rawAsset.key)}`
                : '/Dark.mp4',
              viewCount: Number(v.stats?.viewCount ?? 0),
              likeCount: Number(v.stats?.likeCount ?? 0),
              commentCount: Number(v.stats?.commentCount ?? 0),
              shareCount: Number(v.stats?.shareCount ?? 0),
              saveCount: Number(v.stats?.saveCount ?? 0),
              hashtags: [],
              soundId: v.soundId ?? id,
              publishedAt: v.publishedAt || v.createdAt || new Date().toISOString(),
              isPinned: Boolean(v.isPinned),
            };
          })
        : [];
      return {
        sound: {
          id: s.id,
          title: s.title,
          artist: s.artist || s.creator?.displayName || s.creator?.username || 'Xhare Creator',
          creatorUsername: s.creator?.username,
          audioUrl: s.audioKey ? `${API_BASE_PUBLIC}/media/view?key=${encodeURIComponent(s.audioKey)}` : null,
          useCount: Number(s.useCount ?? videos.length ?? 0),
          isOriginal: Boolean(s.isOriginal),
        },
        videos,
      };
    }
  } catch {}

  const mockSound = getSound(id);
  if (!mockSound) return null;
  return {
    sound: {
      id: mockSound.id,
      title: mockSound.title,
      artist: mockSound.artist,
      creatorUsername: undefined,
      audioUrl: mockSound.audioUrl || null,
      useCount: mockSound.useCount,
      isOriginal: mockSound.original,
    },
    videos: listVideosBySound(mockSound.id),
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await fetchSoundAndVideos(params.id);
  if (!data) return { title: 'Sound' };
  return {
    title: `${data.sound.title} · ${data.sound.artist}`,
    description: `${formatCount(data.sound.useCount)} videos use this sound on Xhare`,
  };
}

export default async function SoundPage({ params }: Props) {
  const data = await fetchSoundAndVideos(params.id);
  if (!data) notFound();

  const { sound, videos } = data;

  return (
    <PageShell className="pb-16">
      <div className="rounded-3xl border border-line bg-surface-1 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <SoundChip title={sound.title} artist={sound.artist} className="max-w-md" />
              <Badge variant={sound.isOriginal ? 'creator' : 'default'}>
                {sound.isOriginal ? 'Creator Sound' : 'Xhare Music'}
              </Badge>
            </div>
            <p className="text-xs text-muted">
              {formatCount(sound.useCount)} {sound.useCount === 1 ? 'video' : 'videos'} using this track
              {sound.creatorUsername ? ` · Uploaded by @${sound.creatorUsername}` : ''}
            </p>
          </div>

          <Link
            href={`/upload?sound=${encodeURIComponent(sound.id)}`}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white shadow transition-all hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Icon name="music" size="sm" /> Use this sound in video
          </Link>
        </div>

        {sound.audioUrl && (
          <div className="mt-4 rounded-2xl border border-line bg-surface-2 p-3">
            <audio src={sound.audioUrl} controls preload="metadata" className="w-full h-10" />
          </div>
        )}
      </div>

      <h2 className="mt-6 text-base font-bold text-fg">Videos with this sound ({videos.length})</h2>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {videos.map((video) => (
          <VideoGridCard key={video.id} video={video} authorName={getUserById(video.authorId)?.username} />
        ))}
      </div>
    </PageShell>
  );
}
