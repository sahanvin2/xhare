import type { Metadata } from 'next';
import Link from 'next/link';

import { PageShell } from '@/components/PageShell';

export const metadata: Metadata = { title: 'Page not found' };

/**
 * Standalone 404 error page (also reachable at `/404`).
 */
export default function NotFoundErrorPage() {
  return (
    <PageShell>
      <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
        <p className="text-7xl font-black text-primary">404</p>
        <h1 className="mt-4 text-2xl font-bold text-fg">Page not found</h1>
        <p className="mt-2 max-w-sm text-sm text-muted">
          The page you are looking for does not exist or has been moved.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-white transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Back to For You
        </Link>
      </div>
    </PageShell>
  );
}