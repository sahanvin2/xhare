import type { Metadata } from 'next';
import { PostsHubClient } from '@/components/PostsHubClient';

export const metadata: Metadata = {
  title: 'Posts & Articles — Xhare',
  description: 'Read and publish modern creator articles, stories, and media posts on Xhare.',
};

export default function PostsPage() {
  return <PostsHubClient />;
}
