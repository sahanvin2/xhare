'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

import { useToast } from '@xhare/ui';

import { safeNextPath } from '@/lib/safe-next';
import { useAuth } from '@/lib/store';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match && match[1] ? decodeURIComponent(match[1]) : null;
}

export default function OAuthCallbackPage() {
  const router = useRouter();
  const toast = useToast();
  const loginWithOAuth = useAuth((state) => state.loginWithOAuth);
  const processedRef = useRef(false);

  useEffect(() => {
    if (processedRef.current) return;
    processedRef.current = true;

    const nextParam =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('next')
        : null;
    const safeNext = safeNextPath(nextParam);

    const raw = readCookie('xhare_oauth_bootstrap');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        document.cookie = 'xhare_oauth_bootstrap=; path=/; max-age=0';
        if (parsed?.user) {
          const user = loginWithOAuth(parsed.user, parsed.accessToken);
          toast.success(`Signed in with Google as ${user.displayName}!`);
          router.replace(safeNext);
          return;
        }
      } catch {}
    }
    toast.error('Google authentication session could not be verified.');
    router.replace('/login');
  }, [loginWithOAuth, router, toast]);

  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4">
      <div className="h-10 w-10 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      <p className="text-sm font-medium text-muted">Completing Google Sign-In on Xhare...</p>
    </div>
  );
}
