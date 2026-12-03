'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@xhare/ui';
import { getApiBase } from '@/lib/api-base';

const TOUR_STORAGE_KEY = 'xhare_tour_seen_v2';
const TOUR_COOKIE_NAME = 'xhare_tour_seen';
export const OPEN_TOUR_EVENT = 'xhare:open-tour';
export const TOUR_CLOSED_EVENT = 'xhare:tour-closed';

function signalTourClosed() {
  (window as Window & { __xhareTourClosed?: boolean }).__xhareTourClosed = true;
  window.dispatchEvent(new CustomEvent(TOUR_CLOSED_EVENT));
}

type Placement = 'right' | 'bottom' | 'top';

interface SpotStep {
  id: string;
  selector: string;
  icon: IconName;
  area: string;
  message: string;
  placement: Placement;
}

const DESKTOP_STEPS: readonly SpotStep[] = [
  {
    id: 'for-you',
    selector: '[data-tour="nav-for-you"]',
    icon: 'home',
    area: 'For You Feed',
    message:
      'Hey! Welcome to XHARE 👋 Start right here — scroll short reels and full-length videos with speed, quality, and multi-language subtitles.',
    placement: 'right',
  },
  {
    id: 'search',
    selector: '[data-tour="search"]',
    icon: 'search',
    area: 'Instant Search',
    message:
      'Looking for someone or a topic? Click here (or press Ctrl+K) to search creators, videos, communities, and music.',
    placement: 'right',
  },
  {
    id: 'discover',
    selector: '[data-tour="nav-discover"]',
    icon: 'explore',
    area: 'Discover Hub',
    message:
      'Open Discover to explore trending categories, popular hashtags, and featured creators across XHARE.',
    placement: 'right',
  },
  {
    id: 'games',
    selector: '[data-tour="nav-games"]',
    icon: 'gamepad',
    area: '9 Arcade Mini-Games',
    message:
      'Play 9 built-in arcade mini-games solo or challenge friends in live 1v1 rooms right from here!',
    placement: 'right',
  },
  {
    id: 'music',
    selector: '[data-tour="nav-music"]',
    icon: 'headphones',
    area: 'XHARE Music',
    message:
      'Stream community music tracks, build your own playlists, or upload original audio tracks here.',
    placement: 'right',
  },
  {
    id: 'live',
    selector: '[data-tour="nav-live"]',
    icon: 'live',
    area: 'Go LIVE',
    message:
      'Watch real-time broadcasts with live chat & polls — or go LIVE yourself from your camera or screen.',
    placement: 'right',
  },
  {
    id: 'posts',
    selector: '[data-tour="nav-posts"]',
    icon: 'posts',
    area: 'Posts & Articles',
    message:
      'Read long-form articles, share rich posts, and join topic discussions in Posts and Communities right below.',
    placement: 'right',
  },
  {
    id: 'top-actions',
    selector: '[data-tour="top-actions"]',
    icon: 'upload',
    area: 'Upload, Inbox & Account',
    message:
      'Up here is where you Upload videos/posts, check Messages & Notifications, or switch Light/Dark theme & language.',
    placement: 'bottom',
  },
  {
    id: 'studio',
    selector: '[data-tour="studio"]',
    icon: 'analytics',
    area: 'Creator Studio',
    message:
      'Track your views, audience reach, and uploads anytime inside Creator Studio. You are all set — enjoy XHARE!',
    placement: 'right',
  },
];

const MOBILE_STEPS: readonly SpotStep[] = [
  {
    id: 'mobile-home',
    selector: '[data-tour="mobile-home"]',
    icon: 'home',
    area: 'Home Feed',
    message:
      'Hey! Welcome to XHARE 👋 Watch short reels and full videos right here with subtitles and clean controls.',
    placement: 'top',
  },
  {
    id: 'mobile-discover',
    selector: '[data-tour="mobile-discover"]',
    icon: 'explore',
    area: 'Discover Everything',
    message:
      'Tap Discover to explore 9 Arcade Mini-Games, Music, LIVE rooms, Communities, and Posts in one place.',
    placement: 'top',
  },
  {
    id: 'mobile-upload',
    selector: '[data-tour="mobile-upload"]',
    icon: 'upload',
    area: 'Create & Upload',
    message:
      'Tap this pink + button anytime to upload videos, publish posts/articles, or share music tracks!',
    placement: 'top',
  },
  {
    id: 'mobile-messages',
    selector: '[data-tour="mobile-messages"]',
    icon: 'messages',
    area: 'Direct Messages',
    message: 'Chat 1-on-1 in real time with creators and friends right inside Messages.',
    placement: 'top',
  },
  {
    id: 'mobile-search',
    selector: '[data-tour="mobile-search"]',
    icon: 'search',
    area: 'Quick Search',
    message: 'Use this button anytime to search creators, videos, communities, and songs.',
    placement: 'bottom',
  },
  {
    id: 'mobile-profile',
    selector: '[data-tour="mobile-profile"]',
    icon: 'profile',
    area: 'Profile & Settings',
    message:
      'Sign in, open Creator Studio, switch themes/languages, or manage privacy from your Profile. Enjoy XHARE!',
    placement: 'top',
  },
];

const SUPPRESSED_PREFIXES = ['/login', '/signup', '/auth', '/legal', '/embed'];

function getDeviceFingerprint(): string {
  try {
    const raw = [
      navigator.platform || '',
      navigator.language || '',
      Intl.DateTimeFormat().resolvedOptions().timeZone || '',
      `${window.screen.width}x${window.screen.height}x${window.screen.colorDepth}`,
      String(navigator.hardwareConcurrency || ''),
    ].join('|');
    let hash = 0;
    for (let i = 0; i < raw.length; i++) {
      hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
  } catch {
    return '';
  }
}

function hasLocalSeenFlag(): boolean {
  try {
    if (window.localStorage.getItem(TOUR_STORAGE_KEY) === '1') return true;
    if (document.cookie.includes(`${TOUR_COOKIE_NAME}=1`)) return true;
  } catch {
    // Ignore restricted storage.
  }
  return false;
}

function setLocalSeenFlag() {
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
    document.cookie = `${TOUR_COOKIE_NAME}=1; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
  } catch {
    // Non-fatal.
  }
}

function findVisibleRect(selector: string): DOMRect | null {
  const el = document.querySelector(selector);
  if (!(el instanceof HTMLElement)) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 4 || rect.height < 4) return null;
  return rect;
}

/**
 * First-visit spotlight + chat-bubble guide that highlights real UI areas one by one.
 * Persists seen state via localStorage, 1-year cookie, AND server-side hashed IP/device check
 * so returning visitors are never annoyed.
 */
export function OnboardingTour() {
  const pathname = usePathname() || '/';
  const [open, setOpen] = useState(false);
  const [steps, setSteps] = useState<readonly SpotStep[]>([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [viewport, setViewport] = useState({ w: 1280, h: 720 });

  const resolveActiveSteps = useCallback((): readonly SpotStep[] => {
    const isDesktop = window.innerWidth >= 768;
    const candidates = isDesktop ? DESKTOP_STEPS : MOBILE_STEPS;
    return candidates.filter((s) => findVisibleRect(s.selector) !== null);
  }, []);

  const dismissTour = useCallback(() => {
    setLocalSeenFlag();
    setOpen(false);
    signalTourClosed();
    const fp = getDeviceFingerprint();
    fetch(`${getApiBase()}/telemetry/onboarding-seen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fp }),
      keepalive: true,
    }).catch(() => {});
  }, []);

  // Manual trigger support if ever invoked programmatically
  useEffect(() => {
    const onOpenTour = () => {
      const available = resolveActiveSteps();
      if (available.length > 0) {
        setSteps(available);
        setStepIndex(0);
        setOpen(true);
      }
    };
    window.addEventListener(OPEN_TOUR_EVENT, onOpenTour);
    return () => window.removeEventListener(OPEN_TOUR_EVENT, onOpenTour);
  }, [resolveActiveSteps]);

  // First-visit check (localStorage + cookie + server IP/device check)
  useEffect(() => {
    if (SUPPRESSED_PREFIXES.some((p) => pathname.startsWith(p))) {
      signalTourClosed();
      return undefined;
    }

    if (hasLocalSeenFlag()) {
      signalTourClosed();
      return undefined;
    }

    let cancelled = false;
    const fp = getDeviceFingerprint();

    const checkAndLaunch = async () => {
      try {
        const res = await fetch(
          `${getApiBase()}/telemetry/onboarding-status?fp=${encodeURIComponent(fp)}`,
          { cache: 'no-store' },
        );
        if (res.ok) {
          const raw = await res.json();
          const seen = Boolean(raw?.seen ?? raw?.data?.seen);
          if (seen) {
            setLocalSeenFlag();
            if (!cancelled) signalTourClosed();
            return;
          }
        }
      } catch {
        // Fallback cleanly to local flag if API check fails.
      }

      if (cancelled) return;
      const available = resolveActiveSteps();
      if (available.length > 0) {
        setSteps(available);
        setStepIndex(0);
        setOpen(true);
      } else {
        signalTourClosed();
      }
    };

    const timer = window.setTimeout(() => {
      void checkAndLaunch();
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pathname, resolveActiveSteps]);

  // Keep spotlight rect & viewport synced for the active step
  useEffect(() => {
    if (!open || steps.length === 0) return undefined;
    const current = steps[stepIndex];
    if (!current) return undefined;

    const updateRect = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      const el = document.querySelector(current.selector);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          setRect(r);
          return;
        }
      }
      setRect(null);
    };

    updateRect();
    const t = window.setTimeout(updateRect, 220);
    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', updateRect, true);

    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', updateRect, true);
    };
  }, [open, steps, stepIndex]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        dismissTour();
      } else if (ev.key === 'ArrowRight') {
        if (stepIndex >= steps.length - 1) dismissTour();
        else setStepIndex((prev) => prev + 1);
      } else if (ev.key === 'ArrowLeft') {
        setStepIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, stepIndex, steps.length, dismissTour]);

  const currentStep = steps[stepIndex];

  // Compute chat-bubble card coordinates clamped safely inside viewport
  const bubbleLayout = useMemo(() => {
    const bubbleW = Math.min(330, viewport.w - 24);
    const bubbleH = 195;
    const pad = 12;

    if (!rect || !currentStep) {
      return {
        left: Math.max(pad, (viewport.w - bubbleW) / 2),
        top: Math.max(pad, (viewport.h - bubbleH) / 2),
        arrowSide: 'none' as const,
        arrowOffset: 24,
        width: bubbleW,
      };
    }

    if (currentStep.placement === 'right' && rect.right + 18 + bubbleW < viewport.w - pad) {
      const top = Math.min(
        Math.max(pad, rect.top + rect.height / 2 - 58),
        viewport.h - bubbleH - pad,
      );
      const arrowOffset = Math.min(
        Math.max(22, rect.top + rect.height / 2 - top - 7),
        bubbleH - 36,
      );
      return {
        left: rect.right + 18,
        top,
        arrowSide: 'left' as const,
        arrowOffset,
        width: bubbleW,
      };
    }

    if (currentStep.placement === 'bottom') {
      const left = Math.min(
        Math.max(pad, rect.left + rect.width / 2 - bubbleW / 2),
        viewport.w - bubbleW - pad,
      );
      const top = Math.min(rect.bottom + 16, viewport.h - bubbleH - pad);
      const arrowOffset = Math.min(
        Math.max(22, rect.left + rect.width / 2 - left - 7),
        bubbleW - 36,
      );
      return {
        left,
        top,
        arrowSide: 'top' as const,
        arrowOffset,
        width: bubbleW,
      };
    }

    // Default: 'top' (above mobile bottom bar)
    const left = Math.min(
      Math.max(pad, rect.left + rect.width / 2 - bubbleW / 2),
      viewport.w - bubbleW - pad,
    );
    const top = Math.max(pad, rect.top - bubbleH - 18);
    const arrowOffset = Math.min(
      Math.max(22, rect.left + rect.width / 2 - left - 7),
      bubbleW - 36,
    );
    return {
      left,
      top,
      arrowSide: 'bottom' as const,
      arrowOffset,
      width: bubbleW,
    };
  }, [rect, currentStep, viewport]);

  if (!open || !currentStep) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="XHARE Quick Guide"
      className="fixed inset-0 z-[140]"
    >
      {/* Clickable transparent scrim to let users click outside to dismiss */}
      <div
        onClick={dismissTour}
        className="fixed inset-0 cursor-pointer"
        aria-hidden="true"
      />

      {/* Glowing Spotlight Cutout Ring on the actual target area */}
      {rect && (
        <div
          aria-hidden="true"
          style={{
            left: rect.left - 6,
            top: rect.top - 6,
            width: rect.width + 12,
            height: rect.height + 12,
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.62), 0 0 0 2px #ff2e55, 0 0 22px rgba(255, 46, 85, 0.45)',
          }}
          className="pointer-events-none fixed z-[145] rounded-2xl transition-all duration-300 ease-out"
        />
      )}

      {/* Sleek Chat-Bubble Guide Card anchored next to the highlighted area */}
      <div
        style={{
          left: bubbleLayout.left,
          top: bubbleLayout.top,
          width: bubbleLayout.width,
        }}
        className="fixed z-[150] rounded-2xl border border-line bg-surface/95 p-3.5 shadow-2xl backdrop-blur-xl transition-all duration-300 ease-out"
      >
        {/* Speech-bubble directional arrow */}
        {bubbleLayout.arrowSide === 'left' && (
          <div
            style={{ top: bubbleLayout.arrowOffset }}
            className="absolute -left-2 h-3.5 w-3.5 rotate-45 border-b border-l border-line bg-surface"
          />
        )}
        {bubbleLayout.arrowSide === 'top' && (
          <div
            style={{ left: bubbleLayout.arrowOffset }}
            className="absolute -top-2 h-3.5 w-3.5 rotate-45 border-l border-t border-line bg-surface"
          />
        )}
        {bubbleLayout.arrowSide === 'bottom' && (
          <div
            style={{ left: bubbleLayout.arrowOffset }}
            className="absolute -bottom-2 h-3.5 w-3.5 rotate-45 border-b border-r border-line bg-surface"
          />
        )}

        {/* Chat Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary ring-1 ring-primary/30">
              <Icon name={currentStep.icon} size="sm" />
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-emerald-400" />
            </div>
            <div className="leading-tight">
              <p className="text-xs font-extrabold text-fg">{currentStep.area}</p>
              <p className="text-[10px] font-medium text-muted">
                XHARE Guide · {stepIndex + 1} / {steps.length}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissTour}
            aria-label="Close guide"
            className="rounded-lg p-1 text-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            <Icon name="close" size="sm" />
          </button>
        </div>

        {/* Conversational Chat Bubble Message */}
        <div className="mt-2.5 rounded-2xl rounded-tl-sm bg-surface-2/90 px-3 py-2.5 text-[13px] leading-relaxed text-fg/95">
          {currentStep.message}
        </div>

        {/* Footer Controls */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={dismissTour}
            className="text-xs font-semibold text-muted transition-colors hover:text-fg"
          >
            Skip
          </button>
          <div className="flex items-center gap-1.5">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-3"
              >
                <Icon name="chevronLeft" size="sm" />
                <span>Back</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) dismissTour();
                else setStepIndex((prev) => prev + 1);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-primary px-3.5 py-1.5 text-xs font-bold text-white transition-opacity hover:opacity-90"
            >
              <span>{isLast ? 'Got it!' : 'Next'}</span>
              <Icon name={isLast ? 'check' : 'chevronRight'} size="sm" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
