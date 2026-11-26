import type { ReactNode } from 'react';

import { SettingsSidebar } from '@/components/SettingsSidebar';

/**
 * Shared settings chrome: a left navigation rail beside the active settings
 * section. Nested inside the root AppShell.
 */
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col md:flex-row gap-4 md:gap-6 px-4 pb-24 pt-5 md:px-6 md:pb-12 md:pt-[80px]">
      <div className="hidden md:block">
        <SettingsSidebar />
      </div>
      <div className="min-w-0 flex-1">
        <SettingsSidebar mobile />
        {children}
      </div>
    </div>
  );
}