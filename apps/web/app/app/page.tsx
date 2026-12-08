import type { Metadata } from 'next';
import Link from 'next/link';
import { Button, Icon } from '@xhare/ui';
import { PageShell } from '@/components/PageShell';
import { EarlyAccessCard } from '@/components/EarlyAccessCard';

export const metadata: Metadata = {
  title: 'Download XHARE App v1.0.12 (Google Play Early Access) — XHARE',
  description:
    'Watch 100+ Sinhala AI dubbed HD videos, save 1080p offline free, LIVE streams, real-time chat with voice notes & 9 arcade games. Join XHARE on Google Play (20.5 MB) in 2 taps!',
  openGraph: {
    title: 'Get XHARE Android App v1.0.12 · Google Play Early Access',
    description:
      '100+ සිංහල AI dubbed HD videos, free 1080p offline downloads, LIVE streams, real-time chat & 9 mini-games — only 20.5 MB on Google Play!',
    url: 'https://xhare.cc/app',
    siteName: 'XHARE',
    type: 'website',
    images: [{ url: 'https://xhare.cc/icon.png', width: 512, height: 512, alt: 'XHARE Android App' }],
  },
  twitter: {
    card: 'summary',
    title: 'Get XHARE Android App v1.0.12 · Google Play Early Access',
    description:
      '100+ සිංහල AI dubbed HD videos, free 1080p offline saving, LIVE streams, voice-note chat & 9 games (20.5 MB).',
    images: ['https://xhare.cc/icon.png'],
  },
};

const FEATURES = [
  {
    icon: 'volume' as const,
    title: 'Original (EN) ↔ සිංහල (AI) Audio',
    description:
      'Switch smoothly between English and natural Sinhala AI dubbed narration with stereo background music kept intact across 100+ videos.',
  },
  {
    icon: 'download' as const,
    title: 'Free 1080p Offline Downloads',
    description:
      'Save any XHARE video inside the app in 144p to 1080p Full HD MP4 with your chosen audio track — 100% free and watchable without internet.',
  },
  {
    icon: 'messages' as const,
    title: 'Real-Time Chat (Mobile ↔ Web)',
    description:
      'Send voice notes with waveform playback, photos, double-tap heart reactions, swipe replies, and share videos or 1v1 game invites straight in chat.',
  },
  {
    icon: 'playCircle' as const,
    title: 'LIVE, Music, Communities & 9 Games',
    description:
      'Tune into interactive LIVE streams, stream music playlists, join creator communities, and play 9 built-in arcade mini-games using one xhare.cc account.',
  },
];

const APK_STEPS = [
  {
    step: '01',
    title: 'Download the Signed APK',
    text: 'Tap "Download Direct APK" below on your phone browser to save xhare-android.apk (105.1 MB) to your device.',
  },
  {
    step: '02',
    title: 'Open the Downloaded File',
    text: 'Tap the completed download notification (or open your Downloads folder) and select xhare-android.apk.',
  },
  {
    step: '03',
    title: 'Allow Browser Installs',
    text: 'If Android asks, toggle "Allow from this source" for your browser, then tap Install.',
  },
  {
    step: '04',
    title: 'Launch & Sign In',
    text: 'Open XHARE and sign in with your xhare.cc account to stream, download offline, and chat live.',
  },
];

export default function MobileAppDownloadPage() {
  return (
    <PageShell>
      <div className="mx-auto w-full max-w-4xl px-4 py-7 pb-28 sm:px-6 md:pt-12">
        {/* #1 Primary CTA: Facebook / TikTok-friendly 2-Step Google Play Early Access */}
        <EarlyAccessCard />

        {/* What's Inside / Highlights Grid */}
        <section className="mt-8">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-fg">What&rsquo;s New in v1.0.12</h2>
              <p className="text-xs text-muted">Everything synced live with your xhare.cc account.</p>
            </div>
            <Link href="/feed">
              <Button size="sm" variant="secondary" className="rounded-full">
                Watch on Web
              </Button>
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {FEATURES.map((feat) => (
              <div
                key={feat.title}
                className="flex items-start gap-3.5 rounded-2xl border border-line bg-surface-1 p-5 transition-colors hover:border-primary/35"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <Icon name={feat.icon} size={20} />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-fg">{feat.title}</h3>
                  <p className="text-xs leading-relaxed text-muted">{feat.description}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Secondary Fallback: Direct Signed APK */}
        <section className="mt-8 rounded-3xl border border-line bg-surface-1 p-6 sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-0.5 text-[10.5px] font-bold text-muted">
                <Icon name="shield" size={12} className="text-emerald-400" />
                ALTERNATIVE · NO PLAY STORE REQUIRED
              </div>
              <h2 className="text-lg font-extrabold text-fg">Direct Android APK (v1.0.13)</h2>
              <p className="text-xs leading-relaxed text-muted">
                Prefer Google Play Early Access above for a smaller <strong className="text-fg">20.5 MB</strong> download
                and automatic updates. Need a standalone APK instead? Download the latest verified signed universal APK below
                (includes PiP mini player, screen-off audio, wake lock, upgraded offline player &amp; infinite feed scroll).
              </p>
            </div>
            <a
              href="/downloads/xhare-android.apk"
              download="xhare-android.apk"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border border-primary/40 bg-primary/12 px-5 py-2.5 text-xs font-extrabold text-[#ff4d6d] transition-colors hover:bg-primary hover:text-white"
            >
              <Icon name="download" size={15} />
              <span>v1.0.13 · Direct APK</span>
            </a>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {APK_STEPS.map((item) => (
              <div key={item.step} className="rounded-2xl border border-line/70 bg-surface-2/60 p-4">
                <span className="text-[11px] font-black tracking-wider text-primary">STEP {item.step}</span>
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
