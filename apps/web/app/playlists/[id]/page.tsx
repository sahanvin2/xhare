import type { Metadata } from 'next';

import { PlaylistDetailView } from '@/components/PlaylistDetailView';
import { getPlaylistById } from '@/lib/mock/db';

interface Props {
  params: { id: string };
}

export function generateMetadata({ params }: Props): Metadata {
  const playlist = getPlaylistById(params.id);
  return {
    title: playlist ? playlist.name : 'Playlist',
    description: playlist?.description ?? 'Curated Xhare video playlist',
  };
}

/**
 * Interactive playlist viewer & manager backed by Postgres + client cache.
 */
export default function PlaylistPage({ params }: Props) {
  return <PlaylistDetailView playlistId={params.id} />;
}
