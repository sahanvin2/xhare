'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@xhare/ui';

export const XHARE_GROUP_URL = 'https://groups.google.com/g/xhare-testers';
export const XHARE_GROUP_EMAIL = 'xhare-testers@googlegroups.com';
export const XHARE_PLAY_OPTIN_URL = 'https://play.google.com/apps/testing/cc.xhare.xhare_mobile';
export const XHARE_PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=cc.xhare.xhare_mobile';
export const XHARE_APP_SHARE_URL = 'https://xhare.cc/app';
export const XHARE_CHROME_INTENT_URL =
  'intent://xhare.cc/app#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fxhare.cc%2Fapp;end';

const STORAGE_STEP1 = 'xhare_ea_v12_step1';
const STORAGE_STEP2 = 'xhare_ea_v12_step2';

interface BrowserEnv {
  inAppName: string | null;
  isAndroid: boolean;
  isIos: boolean;
}

function detectBrowserEnv(): BrowserEnv {
  if (typeof navigator === 'undefined') {
    return { inAppName: null, isAndroid: false, isIos: false };
  }
  const ua = navigator.userAgent || '';
  const isAndroid = /Android/i.test(ua);
  const isIos = /iPhone|iPad|iPod/i.test(ua);

  let inAppName: string | null = null;
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) {
    inAppName = /Messenger|Orca/i.test(ua) ? 'Messenger' : 'Facebook';
  } else if (/Instagram/i.test(ua)) {
    inAppName = 'Instagram';
  } else if (/BytedanceWebview|Musical_ly|TikTok/i.test(ua)) {
    inAppName = 'TikTok';
  } else if (/Snapchat/i.test(ua)) {
    inAppName = 'Snapchat';
  } else if (/Line\//i.test(ua)) {
    inAppName = 'LINE';
  } else if (/LinkedInApp/i.test(ua)) {
    inAppName = 'LinkedIn';
  } else if (/Twitter/i.test(ua)) {
    inAppName = 'X / Twitter';
  } else if (/MicroMessenger/i.test(ua)) {
    inAppName = 'WeChat';
  }

  // Allow QA preview of the in-app browser banner via ?inapp=1
  if (!inAppName && typeof window !== 'undefined') {
    try {
      const qs = new URLSearchParams(window.location.search);
      if (qs.get('inapp') === '1') {
        return { inAppName: 'Facebook', isAndroid: true, isIos: false };
      }
    } catch {
      // ignore
    }
  }

  return { inAppName, isAndroid, isIos };
}

export function EarlyAccessCard() {
  const [env, setEnv] = useState<BrowserEnv>({ inAppName: null, isAndroid: false, isIos: false });
  const [step1Done, setStep1Done] = useState(false);
  const [step2Done, setStep2Done] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setEnv(detectBrowserEnv());
    try {
      setStep1Done(window.localStorage.getItem(STORAGE_STEP1) === '1');
      setStep2Done(window.localStorage.getItem(STORAGE_STEP2) === '1');
    } catch {
      // ignore storage restrictions in private webviews
    }
  }, []);

  const markStep1 = (val: boolean) => {
    setStep1Done(val);
    try {
      if (val) window.localStorage.setItem(STORAGE_STEP1, '1');
      else window.localStorage.removeItem(STORAGE_STEP1);
    } catch {
      // ignore
    }
  };

  const markStep2 = (val: boolean) => {
    setStep2Done(val);
    try {
      if (val) window.localStorage.setItem(STORAGE_STEP2, '1');
      else window.localStorage.removeItem(STORAGE_STEP2);
    } catch {
      // ignore
    }
  };

  const copyText = async (text: string, key: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      // ignore
    }
  };

  const shareText = encodeURIComponent(
    '🔥 XHARE Android App (v1.0.12 · 20.5 MB) — 100+ Sinhala AI dubbed HD videos, free 1080p offline save, LIVE, chat & 9 mini-games! Join Google Play Early Access in 2 taps: https://xhare.cc/app',
  );
  const whatsappShareUrl = `https://wa.me/?text=${shareText}`;
  const facebookShareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(XHARE_APP_SHARE_URL)}`;

  return (
    <div className="space-y-4">
      {/* Auto-detected In-App Browser (Facebook / Messenger / Instagram / TikTok) Escape Banner */}
      {env.inAppName && (
        <div
          role="alert"
          className="relative overflow-hidden rounded-2xl border border-primary/60 bg-gradient-to-r from-[#2c0d17] via-[#1c0c12] to-[#170b10] p-4 sm:p-5 shadow-lg shadow-primary/15"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-white shadow-md shadow-primary/40">
                <Icon name="warning" size={18} />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-extrabold text-white">
                  Opened inside {env.inAppName}? Switch to {env.isIos ? 'Safari' : 'Chrome'} first!
                </p>
                <p className="text-xs leading-relaxed text-white/80">
                  {env.isIos
                    ? 'Tap ⋯ / Share → "Open in Safari", or use the live Mobile Web App below.'
                    : `${env.inAppName}'s built-in browser isn't signed into Google Play. Open in Chrome (or tap ⋮ → "Open in external browser") so your Gmail connects automatically.`}
                </p>
                {!env.isIos && (
                  <p className="text-[11.5px] leading-relaxed text-[#ff8fa3]">
                    {env.inAppName} ඇතුළෙන් open වුණා නම් Google login නැති නිසා <strong>&ldquo;Open in Chrome&rdquo;</strong> tap කරන්න (නැත්නම් උඩ <strong>⋮ → Open in Chrome</strong>).
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-stretch">
              {env.isAndroid && (
                <a
                  href={XHARE_CHROME_INTENT_URL}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-primary to-[#ff4d6d] px-4 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-primary/35 transition-transform hover:brightness-110 active:scale-95"
                >
                  <Icon name="globe" size={14} />
                  <span>Open in Chrome →</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => copyText(XHARE_APP_SHARE_URL, 'banner')}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-white/15"
              >
                <Icon name={copiedKey === 'banner' ? 'check' : 'copy'} size={13} />
                <span>{copiedKey === 'banner' ? 'Link copied!' : 'Copy xhare.cc/app'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Primary Hero Card: Google Play Early Access (2-Step Interactive Flow) */}
      <section className="relative overflow-hidden rounded-3xl border border-primary/30 bg-surface-1 p-5 sm:p-9 shadow-2xl shadow-primary/10">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-primary/18 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-[#ff4d6d]/12 blur-3xl" />

        <div className="relative flex flex-col gap-7 lg:flex-row lg:items-start lg:justify-between">
          {/* Left: Heading + 2-Step Google Play Stepper */}
          <div className="min-w-0 flex-1 space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/15 px-3 py-1 text-[11px] font-extrabold tracking-wide text-[#ff4d6d]">
                <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
                GOOGLE PLAY EARLY ACCESS · v1.0.12
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-muted">
                20.5 MB · Free
              </span>
            </div>

            <div className="space-y-2">
              <h1 className="text-3xl font-black tracking-tight text-fg sm:text-4xl">
                Get XHARE on{' '}
                <span className="bg-gradient-to-r from-primary to-[#ff4d6d] bg-clip-text text-transparent">
                  Google Play
                </span>
              </h1>
              <p className="text-sm leading-relaxed text-muted sm:text-[15px]">
                Watch <strong className="text-fg">100+ සිංහල (AI) dubbed HD videos</strong>, save{' '}
                <strong className="text-fg">1080p offline free</strong>, stream LIVE, chat with voice notes &amp;
                photos, and play 9 arcade games. Join Early Access in <strong className="text-fg">2 quick taps</strong>.
              </p>
            </div>

            {/* Interactive 2-Step Cards */}
            <div className="space-y-3">
              {/* STEP 1: Google Group */}
              <div
                className={`rounded-2xl border p-4 transition-all ${
                  step1Done
                    ? 'border-emerald-500/45 bg-emerald-500/[0.06]'
                    : 'border-primary/50 bg-gradient-to-r from-primary/[0.13] via-surface-2/85 to-surface-2/70 shadow-md shadow-primary/10'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => markStep1(!step1Done)}
                      aria-label="Toggle Step 1 completed"
                      title="Mark Step 1 done"
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black transition-colors ${
                        step1Done
                          ? 'bg-emerald-500 text-white'
                          : 'bg-gradient-to-br from-primary to-[#ff4d6d] text-white shadow-md shadow-primary/35'
                      }`}
                    >
                      {step1Done ? <Icon name="check" size={14} /> : '1'}
                    </button>
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-extrabold text-fg">
                          Join Early Access Google Group
                        </h2>
                        {step1Done ? (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-400">
                            Joined ✓
                          </span>
                        ) : (
                          <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[10px] font-extrabold text-[#ff4d6d]">
                            ~5 sec
                          </span>
                        )}
                      </div>
                      <p className="text-xs leading-relaxed text-muted">
                        Tap <strong className="text-fg">&ldquo;Join group&rdquo;</strong> using your{' '}
                        <strong className="text-fg">Google Play Gmail</strong>. No spam — emails stay private.
                      </p>
                      <p className="text-[11.5px] text-muted/90">
                        🇱🇰 ඔයාගේ Play Store Gmail එකෙන් <strong>&ldquo;Join group&rdquo;</strong> tap කරන්න.
                      </p>
                    </div>
                  </div>

                  <a
                    href={XHARE_GROUP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => markStep1(true)}
                    className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs font-extrabold transition-all active:scale-95 ${
                      step1Done
                        ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-gradient-to-r from-primary to-[#ff4d6d] text-white shadow-lg shadow-primary/35 hover:brightness-110'
                    }`}
                  >
                    <Icon name="following" size={14} />
                    <span>{step1Done ? 'Open Group Again' : '1. Join Group →'}</span>
                  </a>
                </div>
              </div>

              {/* STEP 2: Play Store Opt-in */}
              <div
                className={`rounded-2xl border p-4 transition-all ${
                  step2Done
                    ? 'border-emerald-500/45 bg-emerald-500/[0.06]'
                    : step1Done
                      ? 'border-primary/60 bg-gradient-to-r from-primary/[0.16] via-surface-2/85 to-surface-2/70 shadow-lg shadow-primary/15'
                      : 'border-line bg-surface-2/70'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => markStep2(!step2Done)}
                      aria-label="Toggle Step 2 completed"
                      title="Mark Step 2 done"
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black transition-colors ${
                        step2Done
                          ? 'bg-emerald-500 text-white'
                          : step1Done
                            ? 'bg-gradient-to-br from-primary to-[#ff4d6d] text-white shadow-md shadow-primary/35'
                            : 'border border-primary/40 bg-primary/15 text-[#ff4d6d]'
                      }`}
                    >
                      {step2Done ? <Icon name="check" size={14} /> : '2'}
                    </button>
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-extrabold text-fg">
                          Become a Tester &amp; Install on Play Store
                        </h2>
                        <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[10px] font-bold text-muted">
                          20.5 MB
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-muted">
                        Tap <strong className="text-fg">&ldquo;Become a tester&rdquo;</strong>, then tap{' '}
                        <strong className="text-fg">&ldquo;Download it on Google Play&rdquo;</strong> (official auto-updates!).
                      </p>
                      <p className="text-[11.5px] text-muted/90">
                        🇱🇰 <strong>&ldquo;Become a tester&rdquo;</strong> → <strong>&ldquo;Download it on Google Play&rdquo;</strong> දෙන්න.
                      </p>
                    </div>
                  </div>

                  <a
                    href={XHARE_PLAY_OPTIN_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => markStep2(true)}
                    className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs font-extrabold transition-all active:scale-95 ${
                      step1Done && !step2Done
                        ? 'bg-gradient-to-r from-primary to-[#ff4d6d] text-white shadow-lg shadow-primary/35 hover:brightness-110'
                        : step2Done
                          ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                          : 'border border-primary/45 bg-primary/15 text-fg hover:bg-primary hover:text-white'
                    }`}
                  >
                    <Icon name="play" size={13} />
                    <span>{step2Done ? 'Open Tester Page' : '2. Get on Play Store →'}</span>
                  </a>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2.5 text-[11px] text-muted">
                  <span>
                    Already opted in?{' '}
                    <a
                      href={XHARE_PLAY_STORE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-[#ff4d6d] underline-offset-2 hover:underline"
                    >
                      Open Play Store listing to update v1.0.12 →
                    </a>
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(XHARE_GROUP_EMAIL, 'group')}
                    className="inline-flex items-center gap-1 font-semibold text-muted hover:text-fg"
                  >
                    <Icon name={copiedKey === 'group' ? 'check' : 'copy'} size={11} />
                    <span>{copiedKey === 'group' ? 'Copied group email!' : XHARE_GROUP_EMAIL}</span>
                  </button>
                </div>
              </div>

              {/* STEP 3: 14-day gentle note */}
              <div className="flex items-start gap-2.5 rounded-xl border border-line/70 bg-surface-2/50 px-3.5 py-2.5 text-xs text-muted">
                <Icon name="heart" size={14} className="mt-0.5 shrink-0 text-primary" />
                <p className="leading-relaxed">
                  <strong className="text-fg">Keep XHARE installed for 14 days</strong> &amp; open it once to support our
                  full Google Play launch! <span className="text-muted/85">(දවස් 14ක් uninstall නොකර තියාගන්න — ලොකු උදව්වක්!)</span>
                </p>
              </div>
            </div>

            {/* Quick Share + Web App Row */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => copyText(XHARE_APP_SHARE_URL, 'share')}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3.5 py-2 text-xs font-bold text-fg transition-colors hover:border-primary/40 hover:bg-surface-3"
              >
                <Icon name={copiedKey === 'share' ? 'check' : 'copy'} size={13} className="text-primary" />
                <span>{copiedKey === 'share' ? 'Copied xhare.cc/app!' : 'Copy invite link'}</span>
              </button>

              <a
                href={whatsappShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3.5 py-2 text-xs font-bold text-fg transition-colors hover:border-emerald-400/50 hover:bg-surface-3"
              >
                <Icon name="share" size={13} className="text-emerald-400" />
                <span>WhatsApp</span>
              </a>

              <a
                href={facebookShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3.5 py-2 text-xs font-bold text-fg transition-colors hover:border-sky-400/50 hover:bg-surface-3"
              >
                <Icon name="globe" size={13} className="text-sky-400" />
                <span>Facebook</span>
              </a>

              <a
                href="/mobile/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3.5 py-2 text-xs font-bold text-muted transition-colors hover:text-fg hover:bg-surface-3"
              >
                <Icon name="mobile" size={13} />
                <span>Try in Browser (/mobile/)</span>
              </a>
            </div>
          </div>

          {/* Right: Sleek XHARE Phone Card */}
          <div className="mx-auto w-full max-w-[248px] shrink-0 rounded-[30px] border-2 border-primary/30 bg-bg p-3 shadow-2xl shadow-primary/15 lg:mx-0">
            <div className="mx-auto mb-3 h-1.5 w-14 rounded-full bg-surface-3" />
            <div className="space-y-3.5 rounded-2xl border border-line/70 bg-gradient-to-b from-surface-1 to-bg p-4 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-primary/35 bg-white shadow-lg shadow-primary/25">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/icon.png" alt="XHARE App Icon" width={64} height={64} className="h-full w-full object-cover" />
              </div>
              <div>
                <p className="text-base font-black tracking-tight text-fg">XHARE</p>
                <p className="text-[11px] font-medium text-muted">Videos · Sinhala AI · Live · Chat</p>
              </div>
              <div className="rounded-xl border border-primary/25 bg-primary/10 px-3 py-2 text-[11px] font-extrabold text-[#ff4d6d]">
                v1.0.12 · Google Play · 20.5 MB
              </div>
              <ul className="space-y-1.5 text-left text-[11px] text-muted">
                <li className="flex items-center gap-2">
                  <Icon name="verified" size={12} className="shrink-0 text-primary" />
                  <span>100+ සිංහල AI dubbed videos</span>
                </li>
                <li className="flex items-center gap-2">
                  <Icon name="verified" size={12} className="shrink-0 text-primary" />
                  <span>Free 1080p offline saving</span>
                </li>
                <li className="flex items-center gap-2">
                  <Icon name="verified" size={12} className="shrink-0 text-primary" />
                  <span>Voice notes, photos &amp; 9 games</span>
                </li>
                <li className="flex items-center gap-2">
                  <Icon name="verified" size={12} className="shrink-0 text-emerald-400" />
                  <span>Android 7.0+ · Signed &amp; Safe</span>
                </li>
              </ul>
              <a
                href="/mobile/"
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full rounded-full border border-primary/35 bg-primary/15 py-2 text-xs font-extrabold text-[#ff4d6d] transition-colors hover:bg-primary hover:text-white"
              >
                Open Mobile Web →
              </a>
            </div>
          </div>
        </div>

        {/* Helpful tiny hint for desktop / normal mobile browsers */}
        {!env.inAppName && (
          <p className="relative mt-5 border-t border-line/60 pt-3 text-[11px] text-muted">
            <strong className="text-fg/90">Tip for Facebook / Instagram / TikTok visitors:</strong> If you ever see
            &ldquo;App not available&rdquo;, open <span className="font-mono text-fg/90">xhare.cc/app</span> in{' '}
            <strong className="text-fg/90">Chrome</strong>, verify Step 1 shows &ldquo;Joined&rdquo; on the{' '}
            <strong className="text-fg/90">same Gmail</strong> used in Google Play, then tap Step 2.
          </p>
        )}
      </section>
    </div>
  );
}
