import type { Metadata } from 'next';
import { CommunitiesHubClient } from '@/components/CommunitiesHubClient';

export const metadata: Metadata = {
  title: 'Communities — Xhare',
  description: 'Join creator communities, collaborate on videos and articles, and chat live on Xhare.',
};

export default function CommunitiesPage() {
  return <CommunitiesHubClient />;
}
