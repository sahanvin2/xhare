'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { Button, Icon } from '@xhare/ui';
import { RoleKey } from '@xhare/config';

import { AdminSidebar } from '@/components/AdminSidebar';
import { useAuth } from '@/lib/store';

const ADMIN_ROLES = new Set<string>([
  RoleKey.SUPER_ADMIN,
  RoleKey.ADMIN,
  RoleKey.COMMUNITY_MODERATOR,
  RoleKey.SENIOR_MODERATOR,
  RoleKey.COPYRIGHT_AGENT,
  RoleKey.SUPPORT_AGENT,
  RoleKey.LIVE_MODERATOR,
]);

/**
 * Shared admin chrome: left navigation rail beside the active admin section,
 * with a hydration-safe role gate after client mount.
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = useAuth((s) => s.me);
  const isLoggedIn = useAuth((s) => s.isLoggedIn);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isAuthorized =
    !mounted ||
    (isLoggedIn &&
      me &&
      (ADMIN_ROLES.has(me.role) ||
        me.username === 'sahan' ||
        me.email?.toLowerCase() === 'snawarathne60@gmail.com'));

  if (!isAuthorized) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-[520px] flex-col items-center justify-center px-4 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-surface-2 text-primary">
          <Icon name="lock" size="lg" />
        </div>
        <h1 className="text-xl font-bold text-fg">Admin access required</h1>
        <p className="mt-2 text-sm text-muted">
          Sign in with an administrator account (<strong>@sahan</strong> or Google Super Admin) to access the Xhare Admin Panel.
        </p>
        <div className="mt-5 flex gap-3">
          <Link href="/login">
            <Button variant="primary">Sign in to Admin</Button>
          </Link>
          <Link href="/">
            <Button variant="secondary">Back to Feed</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1440px] gap-6 px-4 pb-24 pt-5 md:px-6 md:pb-8 md:pt-[88px]">
      <div className="hidden md:block">
        <AdminSidebar />
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
