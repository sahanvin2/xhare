'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon } from '@xhare/ui';
import { TOUR_CLOSED_EVENT } from './OnboardingTour';

const COOKIE_STORAGE_KEY = 'xhare_cookie_consent_v1';

type CookiePreferences = {
  essential: true;
  preferences: boolean;
  analytics: boolean;
  updatedAt: string;
};

/**
 * Floating cookie consent banner powered by Flaticon UIcons (`cookie`, `shield`, `settings`).
 * Persists user choices in `localStorage` and stays clear of the mobile bottom navigation bar.
 */
export function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [preferences, setPreferences] = useState(true);
  const [analytics, setAnalytics] = useState(true);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(COOKIE_STORAGE_KEY);
    } catch {
      return undefined;
    }
    if (saved) return undefined;

    let timer: number | undefined;
    const reveal = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => setVisible(true), 450);
    };

    if ((window as Window & { __xhareTourClosed?: boolean }).__xhareTourClosed) {
      reveal();
    } else {
      window.addEventListener(TOUR_CLOSED_EVENT, reveal, { once: true });
    }
    return () => {
      window.removeEventListener(TOUR_CLOSED_EVENT, reveal);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  const saveConsent = (prefs: boolean, stats: boolean) => {
    const payload: CookiePreferences = {
      essential: true,
      preferences: prefs,
      analytics: stats,
      updatedAt: new Date().toISOString(),
    };
    try {
      window.localStorage.setItem(COOKIE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Non-fatal if storage is blocked.
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <aside
      role="dialog"
      aria-label="Cookie preferences"
      className="fixed bottom-20 left-3 right-3 z-40 mx-auto max-w-md rounded-2xl border border-line bg-surface/95 p-4 shadow-2xl backdrop-blur-xl md:bottom-5 md:left-auto md:right-5"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
          <Icon name="cookie" size="md" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-fg">Cookies &amp; Privacy</h2>
            <button
              type="button"
              onClick={() => saveConsent(false, false)}
              aria-label="Use essential cookies only"
              className="rounded-lg p-1 text-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <Icon name="close" size="sm" />
            </button>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            XHARE uses essential cookies to keep you signed in, plus optional cookies for theme, language, and playback quality.{' '}
            <Link href="/legal/cookie-policy" className="font-semibold text-primary hover:underline">
              Cookie Policy
            </Link>
          </p>
        </div>
      </div>

      {showCustomize && (
        <div className="mt-3 space-y-2 rounded-xl border border-line bg-surface-2/80 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-fg">
              <Icon name="shield" size="sm" className="text-emerald-400" />
              <span>Essential (Always active)</span>
            </div>
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
              ON
            </span>
          </div>
          <label className="flex cursor-pointer items-center justify-between gap-2">
            <span className="text-muted">Theme, language &amp; player preferences</span>
            <input
              type="checkbox"
              checked={preferences}
              onChange={(e) => setPreferences(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
          </label>
          <label className="flex cursor-pointer items-center justify-between gap-2">
            <span className="text-muted">Performance &amp; stream analytics</span>
            <input
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
          </label>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setShowCustomize((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-3"
        >
          <Icon name="settings" size="sm" />
          <span>{showCustomize ? 'Hide' : 'Customize'}</span>
        </button>
        <button
          type="button"
          onClick={() => saveConsent(false, false)}
          className="rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-3"
        >
          Essential Only
        </button>
        <button
          type="button"
          onClick={() => saveConsent(showCustomize ? preferences : true, showCustomize ? analytics : true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-bold text-white transition-opacity hover:opacity-90"
        >
          <Icon name="check" size="sm" />
          <span>{showCustomize ? 'Save Choices' : 'Accept All'}</span>
        </button>
      </div>
    </aside>
  );
}
