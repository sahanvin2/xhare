import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { LiveRoom } from '@/components/LiveRoom';
import { getLiveStreams, getUserById } from '@/lib/mock/db';

export const dynamic = 'force-dynamic';

interface Props {
  params: { id: string };
}

const API_INTERNAL = (
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:3001'
).replace(/\/+$/, '');
const API_BASE = API_INTERNAL.endsWith('/api/v1') ? API_INTERNAL : `${API_INTERNAL}/api/v1`;

async function fetchStream(id: string) {
  try {
    const res = await fetch(`${API_BASE}/live/${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      const s = json?.data ?? json;
      if (s?.id) {
        const mockFallback = getUserById(s.userId);
        return {
          id: s.id,
          hostUserId: s.userId,
          streamTitle: s.title,
          description: s.description || '',
          categoryName: s.category?.name || null,
          tags: Array.isArray(s.tags) ? (s.tags as string[]) : [],
          thumbUrl: typeof s.thumbUrl === 'string' ? s.thumbUrl : null,
          status: s.status || 'LIVE',
          scheduledFor: s.scheduledFor || null,
          startedAt: s.startedAt || null,
          endedAt: s.endedAt || null,
          username: s.user?.username || mockFallback?.username || 'creator',
          displayName: s.user?.displayName || mockFallback?.displayName || 'Creator',
          avatarUrl: mockFallback?.avatarUrl || '/icon.png',
          verified: Boolean(s.user?.isVerified ?? mockFallback?.verified),
          viewerCount: Number(s.viewerCount ?? 1),
          peakViewerCount: Number(s.peakViewerCount ?? s.viewerCount ?? 1),
          totalViews: Number(s.totalViews ?? 1),
          likeCount: Number(s.likeCount ?? 0),
          playbackUrl: typeof s.playbackUrl === 'string' ? s.playbackUrl : null,
          replayFallbackUrl: typeof s.replayFallbackUrl === 'string' ? s.replayFallbackUrl : null,
          replayReady: Boolean(s.replayReady),
        };
      }
    }
  } catch {}

  const stream = getLiveStreams().find((item) => item.id === id);
  if (!stream) return null;
  const user = getUserById(stream.userId);
  return {
    id: stream.id,
    hostUserId: stream.userId,
    streamTitle: stream.title,
    description: '',
    categoryName: null,
    tags: [],
    thumbUrl: null,
    status: stream.status,
    scheduledFor: stream.scheduledAt ?? null,
    startedAt: null,
    endedAt: null,
    username: user?.username ?? 'creator',
    displayName: user?.displayName ?? 'Creator',
    avatarUrl: user?.avatarUrl ?? '/icon.png',
    verified: Boolean(user?.verified),
    viewerCount: stream.viewerCount,
    peakViewerCount: stream.viewerCount,
    totalViews: stream.viewerCount,
    likeCount: 0,
    playbackUrl: null,
    replayFallbackUrl: null,
    replayReady: false,
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const stream = await fetchStream(params.id);
  return {
    title: stream ? `${stream.displayName} — ${stream.streamTitle}` : 'LIVE · Xhare',
    description: stream?.streamTitle,
  };
}

export default async function LiveRoomPage({ params }: Props) {
  const stream = await fetchStream(params.id);
  if (!stream) notFound();

  return (
    <LiveRoom
      streamId={stream.id}
      hostUserId={stream.hostUserId}
      streamTitle={stream.streamTitle}
      description={stream.description}
      categoryName={stream.categoryName}
      tags={stream.tags}
      thumbUrl={stream.thumbUrl}
      initialStatus={stream.status}
      scheduledFor={stream.scheduledFor}
      startedAt={stream.startedAt}
      endedAt={stream.endedAt}
      username={stream.username}
      displayName={stream.displayName}
      avatarUrl={stream.avatarUrl}
      verified={stream.verified}
      viewerCount={stream.viewerCount}
      peakViewerCount={stream.peakViewerCount}
      totalViews={stream.totalViews}
      initialLikeCount={stream.likeCount}
      initialPlaybackUrl={stream.playbackUrl}
      replayFallbackUrl={stream.replayFallbackUrl}
      replayReady={stream.replayReady}
    />
  );
}
