'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * Invokes `handler` when a pointer/touch press occurs outside `ref`.
 */
export function useOnClickOutside<T extends HTMLElement>(
  ref: RefObject<T | null>,
  handler: (event: MouseEvent | TouchEvent) => void,
  active = true,
): void {
  useEffect(() => {
    if (!active) return;
    const listener = (event: MouseEvent | TouchEvent) => {
      const el = ref.current;
      if (!el || el.contains(event.target as Node)) return;
      handler(event);
    };
    document.addEventListener('mousedown', listener);
    document.addEventListener('touchstart', listener);
    return () => {
      document.removeEventListener('mousedown', listener);
      document.removeEventListener('touchstart', listener);
    };
  }, [ref, handler, active]);
}

/**
 * Invokes `handler` when the Escape key is pressed anywhere in the document.
 */
export function useEscapeKey(handler: (event: KeyboardEvent) => void, active = true): void {
  useEffect(() => {
    if (!active) return;
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handler(event);
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, [handler, active]);
}

/**
 * Traps Tab focus within `ref`, focuses its first focusable element on mount,
 * and restores focus to the previously focused element on unmount.
 */
export function useFocusTrap<T extends HTMLElement>(ref: RefObject<T | null>, active = true): void {
  useEffect(() => {
    if (!active) return;
    const el = ref.current;
    if (!el) return;

    const getFocusable = () =>
      Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const nodes = getFocusable();
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };

    const previouslyFocused = document.activeElement as HTMLElement | null;
    el.addEventListener('keydown', handleKeyDown);
    getFocusable()[0]?.focus();

    return () => {
      el.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [ref, active]);
}

/**
 * Reactive `prefers-reduced-motion` flag (mirrors Framer Motion's
 * `useReducedMotion` for non-motion code paths).
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return reduced;
}

export interface UseVisibilityPlaybackOptions {
  /** Minimum intersection ratio required to consider the element visible. */
  threshold?: number;
  /** Whether this player is allowed to auto-play when visible (defaults to true). */
  enabled?: boolean;
  /** Called whenever visibility crosses the threshold. */
  onVisibilityChange?: (visible: boolean) => void;
  /** Called if browser autoplay policy temporarily blocked unmuted playback. */
  onAutoplayBlocked?: () => void;
}

function pauseAllOtherVideos(activeVideo: HTMLVideoElement): void {
  if (typeof document === 'undefined') return;
  const allMedia = document.querySelectorAll('video, audio');
  allMedia.forEach((node) => {
    const media = node as HTMLMediaElement;
    if (media !== activeVideo && !media.hasAttribute('data-xhare-bg-audio')) {
      if (!media.paused) {
        media.pause();
      }
    }
  });
}

export interface UseVisibilityPlaybackResult {
  /** Attach to the `<video>` element. */
  ref: RefObject<HTMLVideoElement>;
  /** Whether the element currently satisfies the visibility threshold. */
  visible: boolean;
  /** Whether playback is currently paused. */
  paused: boolean;
  /** Unload the media source to free memory (for far off-screen players). */
  freeMemory: () => void;
  /** Mark the user's intent so auto-resume does not fight a manual pause. */
  setUserPaused: (paused: boolean) => void;
  play: () => void;
  pause: () => void;
}

/**
 * Autoplay/pause a `<video>` based on IntersectionObserver visibility. When
 * the element drops below `threshold` it pauses; when it rises above it plays
 * again (unless the user explicitly paused). `freeMemory` detaches the source
 * so feed lists can reclaim memory for players beyond the active window.
 */
export function useVisibilityPlayback(
  options: UseVisibilityPlaybackOptions = {},
): UseVisibilityPlaybackResult {
  const { threshold = 0.7, enabled = true, onVisibilityChange, onAutoplayBlocked } = options;
  const ref = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(true);
  const userPausedRef = useRef(false);
  const visibleRef = useRef(false);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const thresholdRef = useRef(threshold);
  thresholdRef.current = threshold;
  const onVisibilityChangeRef = useRef(onVisibilityChange);
  onVisibilityChangeRef.current = onVisibilityChange;
  const onAutoplayBlockedRef = useRef(onAutoplayBlocked);
  onAutoplayBlockedRef.current = onAutoplayBlocked;

  const getActiveFullscreenElement = useCallback((): Element | null => {
    if (typeof document === 'undefined') return null;
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return (
      doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      document.querySelector('[data-xhare-fullscreen="true"]')
    );
  }, []);

  const isBlockedByOtherFullscreen = useCallback(
    (video: HTMLVideoElement): boolean => {
      const vid = video as HTMLVideoElement & { webkitDisplayingFullscreen?: boolean };
      if (vid.webkitDisplayingFullscreen) return false;
      const fsEl = getActiveFullscreenElement();
      if (fsEl && !fsEl.contains(video)) {
        return true;
      }
      return false;
    },
    [getActiveFullscreenElement],
  );

  const tryPlay = useCallback(
    (video: HTMLVideoElement) => {
      if (!enabledRef.current || isBlockedByOtherFullscreen(video)) {
        video.pause();
        setPaused(true);
        return;
      }
      pauseAllOtherVideos(video);
      const attempt = video.play();
      if (!attempt) return;
      attempt
        .then(() => {
          if (!enabledRef.current || isBlockedByOtherFullscreen(video)) {
            video.pause();
            setPaused(true);
            return;
          }
          pauseAllOtherVideos(video);
          setPaused(false);
        })
        .catch((err: unknown) => {
          const isNotAllowed =
            err instanceof DOMException
              ? err.name === 'NotAllowedError'
              : typeof err === 'object' && err !== null && (err as { name?: string }).name === 'NotAllowedError';
          if (isNotAllowed && !video.muted) {
            onAutoplayBlockedRef.current?.();
            video.muted = true;
            video
              .play()
              .then(() => {
                if (!enabledRef.current || isBlockedByOtherFullscreen(video)) {
                  video.pause();
                  setPaused(true);
                  return;
                }
                pauseAllOtherVideos(video);
                setPaused(false);
              })
              .catch(() => {});
          }
        });
    },
    [isBlockedByOtherFullscreen],
  );

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (!enabled) {
      video.pause();
      setPaused(true);
    } else if (visibleRef.current && !userPausedRef.current && !isBlockedByOtherFullscreen(video)) {
      tryPlay(video);
    }
  }, [enabled, isBlockedByOtherFullscreen, tryPlay]);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;

    const handleNativePlay = () => {
      if (!enabledRef.current || isBlockedByOtherFullscreen(video)) {
        video.pause();
        setPaused(true);
        return;
      }
      pauseAllOtherVideos(video);
      setPaused(false);
    };

    const handleNativePause = () => {
      setPaused(true);
    };

    video.addEventListener('play', handleNativePlay);
    video.addEventListener('pause', handleNativePause);

    if (typeof IntersectionObserver === 'undefined') {
      visibleRef.current = true;
      setVisible(true);
      return () => {
        video.removeEventListener('play', handleNativePlay);
        video.removeEventListener('pause', handleNativePause);
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const isVisible = entry.intersectionRatio >= thresholdRef.current;
        visibleRef.current = isVisible;
        setVisible(isVisible);
        onVisibilityChangeRef.current?.(isVisible);

        if (isVisible && enabledRef.current && !isBlockedByOtherFullscreen(video)) {
          if (!userPausedRef.current) {
            tryPlay(video);
          }
        } else {
          // Do not pause if THIS video is currently inside the active fullscreen element
          const vid = video as HTMLVideoElement & { webkitDisplayingFullscreen?: boolean };
          if (vid.webkitDisplayingFullscreen) {
            return;
          }
          const fsEl = getActiveFullscreenElement();
          if (fsEl && fsEl.contains(video)) {
            return;
          }
          video.pause();
          setPaused(true);
        }
      },
      { threshold: Array.from(new Set([0, Math.min(1, Math.max(0, threshold)), 1])).sort((a, b) => a - b) },
    );

    observer.observe(video);
    return () => {
      observer.disconnect();
      video.removeEventListener('play', handleNativePlay);
      video.removeEventListener('pause', handleNativePause);
    };
  }, [getActiveFullscreenElement, isBlockedByOtherFullscreen, threshold, tryPlay]);

  const play = useCallback(() => {
    userPausedRef.current = false;
    if (ref.current) tryPlay(ref.current);
  }, [tryPlay]);

  const pause = useCallback(() => {
    userPausedRef.current = true;
    ref.current?.pause();
    setPaused(true);
  }, []);

  const setUserPaused = useCallback((value: boolean) => {
    userPausedRef.current = value;
  }, []);

  const freeMemory = useCallback(() => {
    const video = ref.current;
    if (!video) return;
    video.pause();
    video.removeAttribute('src');
    video.load();
    setPaused(true);
  }, []);

  return { ref, visible, paused, freeMemory, setUserPaused, play, pause };
}

/**
 * Reference-counted body scroll lock so stacked modals and bottom sheets
 * (e.g. ShareSheet opened over a Post Reader modal) never leave
 * `document.body.style.overflow` stuck at `'hidden'`.
 */
let bodyScrollLockCount = 0;

export function resetAllBodyScrollLocks(): void {
  bodyScrollLockCount = 0;
  if (typeof document !== 'undefined') {
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
  }
}

export function useBodyScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;
    bodyScrollLockCount += 1;
    document.body.style.overflow = 'hidden';
    return () => {
      bodyScrollLockCount = Math.max(0, bodyScrollLockCount - 1);
      if (bodyScrollLockCount === 0) {
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';
      }
    };
  }, [active]);
}