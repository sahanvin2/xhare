import type { Metadata } from 'next';
import { VideoDownloaderView } from '@/components/VideoDownloaderView';

export const metadata: Metadata = {
  title: 'Download Video — Xhare',
  description: 'Select your preferred video quality and download directly on Xhare.',
};

export default async function DownloadVideoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VideoDownloaderView id={id} />;
}
