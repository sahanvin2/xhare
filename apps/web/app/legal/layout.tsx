import type { ReactNode } from 'react';

import { LegalSidebar } from '@/components/LegalSidebar';

/**
 * Shared legal chrome: a left document navigation beside the active document.
 * Each legal page renders a `LegalPage` for its own document chrome.
 */
export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-[1200px] gap-6 px-4 pb-24 pt-5 md:px-6 md:pt-[88px] md:pb-12">
      <div className="hidden lg:block">
        <LegalSidebar />
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}