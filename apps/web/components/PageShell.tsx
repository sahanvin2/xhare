import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface PageShellProps {
  children: ReactNode;
  className?: string;
}

/**
 * Consistent content wrapper for non-feed pages: a max-width column with
 * padding that clears the fixed top bar and (on mobile) the bottom bar.
 */
export function PageShell({ children, className }: PageShellProps) {
  return (
    <div className={cn('mx-auto w-full max-w-[1320px] px-4 pb-24 pt-5 md:px-8 md:pt-5 md:pb-12', className)}>
      {children}
    </div>
  );
}