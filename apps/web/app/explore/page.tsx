import { Suspense } from 'react';
import type { Metadata } from 'next';

import { ExploreClient } from '@/components/ExploreClient';

export const metadata: Metadata = {
  title: 'Explore · Xhare',
  description:
    'Discover category-wise videos, trending topics, movies, short clips, sounds, and creators on Xhare.',
};

export default function ExplorePage() {
  return (
    <Suspense fallback={null}>
      <ExploreClient />
    </Suspense>
  );
}
