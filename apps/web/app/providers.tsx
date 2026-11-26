'use client';

import { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@xhare/ui';

import { LanguageProvider } from '@/lib/i18n';
import { useTheme } from '@/lib/store';

/**
 * Reconciles the Zustand theme store with the `data-theme` attribute that the
 * inline script in `layout.tsx` applied before first paint (avoids a flash).
 */
function ThemeSync() {
  useEffect(() => {
    const applied = document.documentElement.dataset.theme;
    if (applied !== 'light' && applied !== 'dark') return;
    if (applied !== useTheme.getState().theme) {
      useTheme.getState().setTheme(applied);
    }
  }, []);

  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 60_000, retry: false, refetchOnWindowFocus: false },
        },
      }),
  );

  return (
    <QueryClientProvider client={client}>
      <ToastProvider position="top-center">
        <ThemeSync />
        <LanguageProvider>{children}</LanguageProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}