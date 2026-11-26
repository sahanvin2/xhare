import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import Script from 'next/script';

import { AppShell } from '@/components/AppShell';
import { Providers } from './providers';

import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
  preload: true,
  fallback: ['system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
});

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL && !process.env.NEXT_PUBLIC_SITE_URL.includes('localhost')
    ? process.env.NEXT_PUBLIC_SITE_URL
    : 'https://xhare.cc';

const THEME_INIT = `(function(){try{var t=localStorage.getItem('xhare-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;}catch(e){}})();`;

const SEO_KEYWORDS = [
  'xhare',
  'xhare.cc',
  'short videos',
  'video sharing',
  'creative community',
  'live streaming',
  'creator studio',
];

const JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: SITE_URL,
      name: 'Xhare',
      description: 'Share short videos, stories, and creative moments on Xhare.',
      publisher: {
        '@type': 'Organization',
        name: 'Xhare',
        url: SITE_URL,
        logo: {
          '@type': 'ImageObject',
          url: `${SITE_URL}/icon.png`,
          width: 512,
          height: 512,
        },
      },
      potentialAction: [
        {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${SITE_URL}/search?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      ],
    },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Xhare — Share Short Videos, Stories & Creative Moments',
    template: '%s · Xhare',
  },
  description:
    'Discover, create, and share short videos and creative stories on Xhare (xhare.cc).',
  applicationName: 'Xhare',
  keywords: SEO_KEYWORDS,
  authors: [{ name: 'Xhare' }],
  creator: 'Xhare',
  publisher: 'Xhare',
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    type: 'website',
    url: SITE_URL,
    siteName: 'Xhare',
    title: 'Xhare — Share Short Videos & Stories',
    description: 'Discover, create, and share short videos and creative stories on Xhare.',
    images: [
      {
        url: '/images/og-image.jpg',
        width: 1200,
        height: 630,
        alt: 'Xhare — Share Short Videos & Stories',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Xhare — Share Short Videos & Stories',
    description: 'Discover, create, and share short videos and creative stories on Xhare.',
    images: ['/images/og-image.jpg'],
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-32x32.png', type: 'image/png', sizes: '32x32' },
      { url: '/favicon-16x16.png', type: 'image/png', sizes: '16x16' },
      { url: '/icon.png', type: 'image/png', sizes: '512x512' },
    ],
    shortcut: '/favicon.ico',
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  manifest: '/site.webmanifest',
};

export const viewport: Viewport = {
  themeColor: '#000000',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning className={inter.variable}>
      <head>
        <link rel="preconnect" href="https://vz-06af7a96-1ff.b-cdn.net" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://vz-06af7a96-1ff.b-cdn.net" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
        />
      </head>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
        <Script
          src="https://www.payhere.lk/lib/payhere.js"
          strategy="afterInteractive"
        />
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
