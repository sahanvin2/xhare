'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Icon, type IconName } from '@xhare/ui';

const TOUR_STORAGE_KEY = 'xhare_onboarding_tour_v1';
export const OPEN_TOUR_EVENT = 'xhare:open-tour';

interface TourStep {
  number: number;
  icon: IconName;
  badge: string;
  title: string;
  subtitle: string;
  description: string;
  tips: readonly string[];
  href: string;
  ctaLabel: string;
}

const TOUR_STEPS: readonly TourStep[] = [
  {
    number: 1,
    icon: 'home',
    badge: 'Feed & Player',
    title: 'For You & Video Playback',
    subtitle: 'Watch short reels and full-length videos in crisp original framing.',
    description:
      'Scroll vertically to discover videos. Tap the player controls to adjust speed (0.5x–2x), switch video quality, enable multi-language community subtitles (.srt / .vtt), or toggle Clean Mode.',
    tips: [
      'Like, comment, bookmark, or share any video from the right action rail',
      'Upload or select community subtitle tracks directly on the watch screen',
      'Switch between Following, All, Videos, Posts, and Communities tabs',
    ],
    href: '/',
    ctaLabel: 'Open For You',
  },
  {
    number: 2,
    icon: 'explore',
    badge: 'Discover & Search',
    title: 'Discover Hub & Instant Search',
    subtitle: 'Find trending videos, creators, topics, music, and games in one place.',
    description:
      'Use Discover to browse curated categories and trending tags, or press Search in the sidebar to find creators, communities, posts, and tracks instantly.',
    tips: [
      'Filter by topic tags like Science, Technology, Music, or Gaming',
      'Jump straight into trending creators and active discussions',
    ],
    href: '/explore',
    ctaLabel: 'Explore Discover',
  },
  {
    number: 3,
    icon: 'upload',
    badge: 'Create & Upload',
    title: 'Upload Videos, Posts & Music',
    subtitle: 'Share your own content with the XHARE community in seconds.',
    description:
      'Use the Upload / Create button anytime to publish short reels, long-form videos with optional subtitle files (.srt / .vtt), rich Posts & Articles, or original audio tracks.',
    tips: [
      'Videos keep their true aspect ratio with automatic adaptive streaming',
      'Posts support rich formatting, cover images, and community tags',
      'Track views and audience reach later in Creator Studio',
    ],
    href: '/upload',
    ctaLabel: 'Go to Upload',
  },
  {
    number: 4,
    icon: 'live',
    badge: 'Real-Time LIVE',
    title: 'Go LIVE & Interactive Rooms',
    subtitle: 'Broadcast from your camera or screen with real-time chat and polls.',
    description:
      'Join live broadcasts to chat, send cheers, and vote in live polls — or schedule and launch your own LIVE room with automatic replay saving.',
    tips: [
      'Browse Live Now, Upcoming Schedules, and Past Broadcast replays',
      'Engage viewers with real-time Socket.IO chat and polls',
    ],
    href: '/live',
    ctaLabel: 'Open XHARE Live',
  },
  {
    number: 5,
    icon: 'communities',
    badge: 'Communities & Posts',
    title: 'Communities, Articles & Collabs',
    subtitle: 'Join topic-based spaces and collaborate with fellow creators.',
    description:
      'Follow Communities around your interests, read long-form articles, start collaborative threads, and discuss ideas with creators worldwide.',
    tips: [
      'Create your own public community or join existing ones',
      'Save favorite posts and articles to read again anytime',
    ],
    href: '/communities',
    ctaLabel: 'Browse Communities',
  },
  {
    number: 6,
    icon: 'gamepad',
    badge: 'Music & Arcade',
    title: 'Music Hub & 9 Arcade Mini-Games',
    subtitle: 'Stream community tracks and challenge friends in 1v1 live games.',
    description:
      'Listen to community music playlists with the persistent bottom player, or play 9 built-in games solo or in 1v1 live rooms with in-game chat.',
    tips: [
      'Includes Tic-Tac-Toe Blitz, Mini Car Racing, Ping Pong Duel, Neon Snake & more',
      'Create a 1v1 game room code and invite any friend to play live',
    ],
    href: '/games',
    ctaLabel: 'Play Mini-Games',
  },
  {
    number: 7,
    icon: 'settings',
    badge: 'Messages, Studio & Safety',
    title: 'Chat, Creator Studio & Controls',
    subtitle: 'Customize your experience and stay in full control.',
    description:
      'Message creators 1-on-1, review analytics in Studio, switch between Light/Dark themes and English, Sinhala, or Tamil, and manage privacy, 2FA, Report, or Block settings anytime.',
    tips: [
      'Re-open this interactive guide anytime from the sidebar "Site Tour" button',
      'Manage your account, privacy, and notifications in Settings',
    ],
    href: '/settings',
    ctaLabel: 'Open Settings',
  },
];

const SUPPRESSED_PREFIXES = ['/login', '/signup', '/auth', '/legal', '/embed'];

/**
 * Interactive 7-step welcome tour for first-time web visitors.
 * Auto-launches once per browser and can be reopened anytime via `xhare:open-tour`.
 */
export function OnboardingTour() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    const onOpenTour = () => {
      setStepIndex(0);
      setOpen(true);
    };
    window.addEventListener(OPEN_TOUR_EVENT, onOpenTour);
    return () => window.removeEventListener(OPEN_TOUR_EVENT, onOpenTour);
  }, []);

  useEffect(() => {
    if (SUPPRESSED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
      return undefined;
    }
    try {
      const done = window.localStorage.getItem(TOUR_STORAGE_KEY);
      if (!done) {
        const timer = window.setTimeout(() => setOpen(true), 1600);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // Ignore storage access errors.
    }
    return undefined;
  }, [pathname]);

  const finishTour = () => {
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch {
      // Non-fatal if storage is blocked.
    }
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        finishTour();
      } else if (event.key === 'ArrowRight') {
        setStepIndex((prev) => Math.min(TOUR_STEPS.length - 1, prev + 1));
      } else if (event.key === 'ArrowLeft') {
        setStepIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open) return null;

  const step = TOUR_STEPS[stepIndex]!;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  const handleVisitPage = () => {
    finishTour();
    router.push(step.href);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="XHARE Interactive Guide"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-xl overflow-hidden rounded-3xl border border-line bg-surface shadow-2xl">
        {/* Top Progress Bar */}
        <div className="h-1.5 w-full bg-surface-2">
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${((stepIndex + 1) / TOUR_STEPS.length) * 100}%` }}
          />
        </div>

        <div className="p-5 sm:p-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <Icon name={step.icon} size="lg" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-bold text-primary">
                    Step {step.number} of {TOUR_STEPS.length}
                  </span>
                  <span className="text-xs font-semibold text-muted">{step.badge}</span>
                </div>
                <h2 className="mt-1 text-lg font-extrabold tracking-tight text-fg sm:text-xl">
                  {step.title}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={finishTour}
              aria-label="Close guide"
              className="rounded-xl p-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <Icon name="close" size="md" />
            </button>
          </div>

          {/* Interactive Step Pills (1..7) */}
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            {TOUR_STEPS.map((item, idx) => {
              const active = idx === stepIndex;
              const completed = idx < stepIndex;
              return (
                <button
                  key={item.number}
                  type="button"
                  onClick={() => setStepIndex(idx)}
                  aria-label={`Go to step ${item.number}: ${item.title}`}
                  className={
                    active
                      ? 'inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-bold text-white transition-all'
                      : completed
                        ? 'inline-flex h-8 w-8 items-center justify-center rounded-full bg-primary/20 text-xs font-bold text-primary transition-colors hover:bg-primary/30'
                        : 'inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface-2 text-xs font-semibold text-muted transition-colors hover:bg-surface-3 hover:text-fg'
                  }
                >
                  <span>{item.number}</span>
                  {active && <span className="hidden sm:inline">{item.badge}</span>}
                </button>
              );
            })}
          </div>

          {/* Body */}
          <div className="mt-4 rounded-2xl border border-line bg-surface-2/70 p-4">
            <p className="text-sm font-semibold text-fg">{step.subtitle}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{step.description}</p>
            <ul className="mt-3 space-y-1.5">
              {step.tips.map((tip) => (
                <li key={tip} className="flex items-start gap-2 text-xs text-fg/90">
                  <Icon name="check" size="sm" className="mt-0.5 shrink-0 text-primary" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Footer Controls */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleVisitPage}
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3.5 py-2 text-xs font-bold text-primary transition-colors hover:bg-primary/20"
              >
                <Icon name={step.icon} size="sm" />
                <span>{step.ctaLabel}</span>
              </button>
              <button
                type="button"
                onClick={finishTour}
                className="rounded-full px-3 py-2 text-xs font-semibold text-muted transition-colors hover:text-fg"
              >
                Skip Tour
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isFirst}
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-3.5 py-2 text-xs font-semibold text-fg transition-colors hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Icon name="chevronLeft" size="sm" />
                <span>Back</span>
              </button>
              {isLast ? (
                <button
                  type="button"
                  onClick={finishTour}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
                >
                  <Icon name="check" size="sm" />
                  <span>Finish Tour</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStepIndex((prev) => Math.min(TOUR_STEPS.length - 1, prev + 1))}
                  className="inline-flex items-center gap-1 rounded-full bg-primary px-4 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
                >
                  <span>Next</span>
                  <Icon name="chevronRight" size="sm" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
