import type { Metadata } from 'next';
import Link from 'next/link';
import { Button, Icon } from '@xhare/ui';
import { PageShell } from '@/components/PageShell';

export const metadata: Metadata = {
  title: 'Download Xhare App (Android APK & Mobile Web) — Xhare',
  description:
    'Download the official Xhare Flutter Android app directly to your phone or launch the interactive mobile app preview in your browser.',
};

const FEATURES = [
  {
    icon: 'playCircle' as const,
    title: 'Short & Long-Form HD Video',
    description:
      'Swipe through vertical Shorts and watch full-length HD streams powered by Bunny Stream adaptive HLS.',
  },
  {
    icon: 'posts' as const,
    title: 'Posts, Articles & Download Vault',
    description:
      'Browse movies, creator collections, editorial guides, and one-tap cloud resource links from anywhere.',
  },
  {
    icon: 'messages' as const,
    title: 'Real-Time Chat & Alerts',
    description:
      'Stay synced with instant Socket.IO direct messages, community chats, and live notifications.',
  },
  {
    icon: 'shield' as const,
    title: 'Same Xhare Account',
    description:
      'Sign in seamlessly with your existing xhare.cc email & password — your profile and library are ready.',
  },
];

const INSTALL_STEPS = [
  {
    step: '01',
    title: 'Download the APK',
    text: 'Tap "Download Android APK" below on your phone browser to save Xhare-Android.apk directly to your device.',
  },
  {
    step: '02',
    title: 'Open the Downloaded File',
    text: 'Tap the completed download notification (or open your Downloads folder) and select Xhare-Android.apk.',
  },
  {
    step: '03',
    title: 'Allow Browser Installs',
    text: 'If Android asks, toggle "Allow from this source" for your browser, then tap Install.',
  },
  {
    step: '04',
    title: 'Launch & Sign In',
    text: 'Open the XHARE app and sign in with your Xhare account to stream videos, read posts, and chat live.',
  },
];

export default function MobileAppDownloadPage() {
  return (
    <PageShell>
      <div className="mx-auto w-full max-w-4xl px-4 py-8 pb-28 sm:px-6 md:pt-14">
        {/* Hero Card */}
        <section className="relative overflow-hidden rounded-3xl border border-line bg-surface-1 p-6 sm:p-10 shadow-xl">
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-primary/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-16 -left-16 h-64 w-64 rounded-full bg-accent/15 blur-3xl" />

          <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="max-w-xl space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                <Icon name="mobile" size={14} />
                <span>XHARE Mobile · Flutter Release v1.0</span>
              </div>

              <h1 className="text-3xl font-extrabold tracking-tight text-fg sm:text-4xl">
                Get the Xhare App on Your Phone
              </h1>

              <p className="text-sm leading-relaxed text-muted sm:text-base">
                Install the native Flutter Android APK straight from your mobile browser — no Play Store wait — or
                launch the live Flutter mobile experience right inside your browser on any device.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <a
                  href="/downloads/xhare-android.apk"
                  download="Xhare-Android.apk"
                  className="inline-flex items-center gap-2.5 rounded-full bg-primary px-6 py-3 text-sm font-bold text-white shadow-lg shadow-primary/30 transition-transform hover:brightness-110 active:scale-95"
                >
                  <Icon name="download" size={16} />
                  <span>Download Android APK</span>
                </a>

                <a
                  href="/mobile/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full border border-line bg-surface-2 px-5 py-3 text-sm font-bold text-fg transition-colors hover:border-accent/50 hover:bg-surface-3"
                >
                  <Icon name="globe" size={16} className="text-accent" />
                  <span>Open Flutter App in Browser</span>
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="verified" size={14} className="text-emerald-400" />
                  Android 7.0+ (arm64 / armv7)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="wifi" size={14} className="text-accent" />
                  Connected live to a.xhare.cc
                </span>
              </div>
            </div>

            {/* Compact Phone Mockup Card */}
            <div className="mx-auto w-full max-w-[230px] shrink-0 rounded-[28px] border-2 border-line bg-bg p-3 shadow-2xl md:mx-0">
              <div className="mx-auto mb-3 h-1.5 w-14 rounded-full bg-surface-3" />
              <div className="space-y-3 rounded-2xl bg-surface-1 p-4 text-center border border-line/60">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-primary text-white shadow-lg">
                  <Icon name="mobile" size={26} />
                </div>
                <div>
                  <p className="text-base font-extrabold text-fg">XHARE</p>
                  <p className="text-[11px] font-medium text-muted">Flutter Native Client</p>
                </div>
                <div className="rounded-xl bg-surface-2 px-3 py-2 text-[11px] font-semibold text-fg/90">
                  v1.0.0 · Direct APK
                </div>
                <a
                  href="/mobile/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block w-full rounded-full bg-accent/15 py-2 text-xs font-bold text-accent hover:bg-accent/25 transition-colors"
                >
                  Live Preview →
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Highlights Grid */}
        <section className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {FEATURES.map((feat) => (
            <div
              key={feat.title}
              className="flex items-start gap-3.5 rounded-2xl border border-line bg-surface-1 p-5"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon name={feat.icon} size={20} />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-fg">{feat.title}</h2>
                <p className="text-xs leading-relaxed text-muted">{feat.description}</p>
              </div>
            </div>
          ))}
        </section>

        {/* Android Install Guide */}
        <section className="mt-8 rounded-3xl border border-line bg-surface-1 p-6 sm:p-8">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-fg">How to Install on Android</h2>
              <p className="text-xs text-muted">Direct browser installation takes under 30 seconds.</p>
            </div>
            <Link href="/posts">
              <Button size="sm" variant="secondary" className="rounded-full">
                Browse Posts
              </Button>
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {INSTALL_STEPS.map((item) => (
              <div key={item.step} className="rounded-2xl border border-line/70 bg-surface-2/60 p-4">
                <span className="text-xs font-black tracking-wider text-primary">STEP {item.step}</span>
                <h3 className="mt-1 text-sm font-bold text-fg">{item.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">{item.text}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </PageShell>
  );
}
