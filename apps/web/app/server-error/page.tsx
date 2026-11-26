import type { Metadata } from 'next';
import Link from 'next/link';

import { PageShell } from '@/components/PageShell';

export const metadata: Metadata = { title: 'Server error' };

/**
 * Standalone 500 error page. Served at `/500` via a rewrite in `next.config.mjs`
 * (a literal `app/500` route collides with Next.js's built-in status page).
 */
export default function ServerErrorPage() {
  return (
    <PageShell>
      <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
        <p className="text-7xl font-black text-danger">500</p>
        <h1 className="mt-4 text-2xl font-bold text-fg">Something went wrong</h1>
        <p className="mt-2 max-w-sm text-sm text-muted">
          An unexpected error occurred. Please try again in a moment.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-white transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Return home
        </Link>
      </div>
    </PageShell>
  );
}