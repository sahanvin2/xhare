'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/store';

export default function MyProfileRedirectPage() {
  const router = useRouter();
  const me = useAuth((state) => state.me);

  useEffect(() => {
    const targetUsername = me?.username || 'sahan';
    router.replace(`/profile/${targetUsername}`);
  }, [me, router]);

  return (
    <div className="flex h-[60vh] w-full items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <p className="text-sm text-muted">Loading profile...</p>
      </div>
    </div>
  );
}
