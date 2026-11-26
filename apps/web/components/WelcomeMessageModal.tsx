'use client';

import { useRouter } from 'next/navigation';
import { Button, Icon, Modal } from '@xhare/ui';

import { Logo } from '@/components/Logo';

interface WelcomeMessageModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  body?: string;
  videoUrl?: string | null;
  isVideoMessage?: boolean;
  senderName?: string;
}

export function WelcomeMessageModal({
  open,
  onClose,
  title = 'Welcome to Xhare! 🎉',
  body,
  videoUrl,
  isVideoMessage = false,
  senderName = 'Xhare Community Team',
}: WelcomeMessageModalProps) {
  const router = useRouter();

  if (!open) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      showClose={false}
      className="max-w-3xl lg:max-w-4xl rounded-3xl border border-line bg-surface-1 shadow-2xl"
    >
      <div className="relative overflow-hidden p-6 md:p-8">
        {/* Subtle Ambient Glow */}
        <div className="pointer-events-none absolute -top-24 left-1/2 h-56 w-96 -translate-x-1/2 rounded-full bg-primary/20 blur-3xl" />

        {/* Header with Official Platform Emblem & Aligned Close Button */}
        <div className="relative mb-6 flex items-start justify-between gap-4 border-b border-line/70 pb-5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-surface-2 border border-line shadow-md">
              <Logo size={28} showIcon={true} wordmark={false} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-primary">
                  {isVideoMessage ? '🎬 Video Message' : '✨ Welcome to Xhare'}
                </span>
                <span className="text-xs text-muted">Official Dispatch</span>
              </div>
              <h2 className="mt-1 text-xl font-extrabold text-fg sm:text-2xl">{title}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2 text-muted transition-colors hover:bg-surface-3 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Icon name="close" size="sm" />
          </button>
        </div>

        {/* Video Player (If this notification includes a welcome video) */}
        {videoUrl && (
          <div className="relative mb-6 overflow-hidden rounded-2xl border border-line bg-black shadow-2xl">
            <video
              src={videoUrl}
              controls
              autoPlay
              playsInline
              className="max-h-[380px] w-full object-contain"
              poster="/images/og-image.jpg"
            />
            <div className="border-t border-line/60 bg-surface-1/90 px-4 py-2.5 flex items-center justify-between text-xs text-muted">
              <span className="font-semibold text-fg">XHARE Welcome Broadcast · HD</span>
              <span className="text-[11px]">Click full-screen for theater view</span>
            </div>
          </div>
        )}

        {/* Warm Personal Letter / Body Text */}
        <div className="relative mb-6 space-y-3 rounded-2xl border border-line/70 bg-surface-1/60 p-5 text-sm leading-relaxed text-fg/90">
          <p className="font-semibold text-fg">
            We are deeply grateful and thrilled to welcome you to the Xhare community!
          </p>
          <p className="text-muted text-xs sm:text-sm leading-relaxed">
            {body ||
              'Xhare is a modern creator hub crafted for passionate video makers, editorial writers, and curious minds. Your workspace, high-speed storage, and Google account are completely ready.'}
          </p>
        </div>

        {/* Platform Pillars / Feature Highlights with clean flaticon-style badges */}
        <div className="relative mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Pillar 1: HD Video */}
          <div className="flex items-start gap-3 rounded-xl border border-line/60 bg-surface-2/40 p-3.5 transition-colors hover:border-primary/40">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Icon name="video" size="md" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-bold uppercase tracking-wider text-fg">Ultra-HD &amp; Theater</h4>
              <p className="text-[11px] text-muted leading-snug mt-0.5">
                Stream vertical shorts, longform cinema, custom playback speeds &amp; CC subtitles.
              </p>
            </div>
          </div>

          {/* Pillar 2: Editorial Articles */}
          <div className="flex items-start gap-3 rounded-xl border border-line/60 bg-surface-2/40 p-3.5 transition-colors hover:border-accent/40">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <Icon name="edit" size="md" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-bold uppercase tracking-wider text-fg">Editorial Articles</h4>
              <p className="text-[11px] text-muted leading-snug mt-0.5">
                Publish rich stories with custom typography, attachments, and download vaults.
              </p>
            </div>
          </div>

          {/* Pillar 3: Topic Communities */}
          <div className="flex items-start gap-3 rounded-xl border border-line/60 bg-surface-2/40 p-3.5 transition-colors hover:border-emerald-500/40">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Icon name="following" size="md" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-bold uppercase tracking-wider text-fg">Topic Communities</h4>
              <p className="text-[11px] text-muted leading-snug mt-0.5">
                Join private or public clubs in cinema, gaming, technology, and art.
              </p>
            </div>
          </div>

          {/* Pillar 4: Monetization */}
          <div className="flex items-start gap-3 rounded-xl border border-line/60 bg-surface-2/40 p-3.5 transition-colors hover:border-amber-500/40">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Icon name="coins" size="md" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-bold uppercase tracking-wider text-fg">Creator Monetization</h4>
              <p className="text-[11px] text-muted leading-snug mt-0.5">
                Earn revenue from impressions, verified result clicks, and direct fan gifts.
              </p>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="relative flex flex-wrap items-center justify-between gap-3 border-t border-line/80 pt-5">
          <div className="text-xs text-muted">
            From <strong className="text-fg">{senderName}</strong> with gratitude ❤️
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="rounded-full"
              onClick={() => {
                onClose();
                router.push('/communities');
              }}
            >
              Browse Communities
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="rounded-full"
              onClick={() => {
                onClose();
                router.push('/posts');
              }}
            >
              Read Articles
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="rounded-full"
              onClick={() => {
                onClose();
                router.push('/?tab=all');
              }}
            >
              Explore Feed
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
