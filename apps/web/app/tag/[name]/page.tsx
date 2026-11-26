import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { HashtagChip } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { VideoGridCard } from '@/components/VideoGridCard';
import { getHashtag, getUserById, listVideosByTag } from '@/lib/mock/db';
import { formatCount } from '@/lib/utils';

interface Props {
  params: { name: string };
}

export function generateMetadata({ params }: Props): Metadata {
  const tag = getHashtag(params.name);
  if (!tag) return { title: 'Hashtag' };
  return {
    title: `#${tag.name}`,
    description: `${formatCount(tag.videoCount)} videos on Xhare`,
  };
}

export default function TagPage({ params }: Props) {
  const tag = getHashtag(params.name);
  if (!tag) notFound();

  const videos = listVideosByTag(tag.slug);

  return (
    <PageShell>
      <div className="flex items-center gap-4">
        <HashtagChip tag={tag.name} size="lg" />
        <div>
          <h1 className="text-xl font-bold text-fg">#{tag.name}</h1>
          <p className="text-sm text-muted">
            {formatCount(tag.videoCount)} videos · {formatCount(tag.viewCount)} views
          </p>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {videos.map((video) => (
          <VideoGridCard key={video.id} video={video} authorName={getUserById(video.authorId)?.username} />
        ))}
      </div>
    </PageShell>
  );
}