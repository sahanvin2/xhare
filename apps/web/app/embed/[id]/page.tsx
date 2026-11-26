import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { EmbedPlayer } from '@/components/EmbedPlayer';
import { getVideo } from '@/lib/mock/db';

interface Props {
  params: { id: string };
}

export const metadata: Metadata = {
  title: 'Embed',
  robots: { index: false, follow: false },
};

/**
 * Embeddable player iframe surface. Resolves the video server-side and renders
 * a bare player (the root AppShell skips chrome for `/embed` routes).
 */
export default function EmbedPage({ params }: Props) {
  const video = getVideo(params.id);
  if (!video) notFound();

  return <EmbedPlayer src={video.videoUrl} poster={video.thumbUrl} title={video.id} />;
}