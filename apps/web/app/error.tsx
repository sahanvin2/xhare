'use client';

import { Button } from '@xhare/ui';

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Route-segment error boundary (App Router's idiomatic 500 surface). Renders a
 * branded error UI with a retry action when a route throws during rendering.
 */
export default function Error({ reset }: ErrorProps) {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center text-center">
      <p className="text-7xl font-black text-danger">500</p>
      <h1 className="mt-4 text-2xl font-bold text-fg">Something went wrong</h1>
      <p className="mt-2 max-w-sm text-sm text-muted">
        An unexpected error occurred while loading this page.
      </p>
      <div className="mt-6">
        <Button onClick={reset}>Try again</Button>
      </div>
    </div>
  );
}