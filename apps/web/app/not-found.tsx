import Link from 'next/link';

import { EmptyState } from '@xhare/ui';

export default function NotFound() {
  return (
    <div className="flex min-h-[80vh] items-center justify-center">
      <EmptyState
        icon="search"
        title="Page not found"
        description="This page has wandered off into the void. Let's get you back to the good stuff."
        action={
          <Link
            href="/"
            className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-white transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Back to For You
          </Link>
        }
      />
    </div>
  );
}