'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

import { NotificationType } from '@xhare/config';
import { Avatar, EmptyState, Icon, Tabs } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { WelcomeMessageModal } from '@/components/WelcomeMessageModal';
import { getApiBase } from '@/lib/api-base';
import { DATA_LAYER, getNotifications, getUser } from '@/lib/mock/db';
import type { NotificationView } from '@/lib/mock/types';
import { useAuth, useUI } from '@/lib/store';
import { cn, timeAgo } from '@/lib/utils';

type InboxTab = 'all' | 'likes' | 'comments' | 'mentions' | 'followers' | 'system';

const TAB_ITEMS = [
  { id: 'all', label: 'All' },
  { id: 'likes', label: 'Likes' },
  { id: 'comments', label: 'Comments' },
  { id: 'mentions', label: 'Mentions' },
  { id: 'followers', label: 'Followers' },
  { id: 'system', label: 'System' },
];

function typeToTab(type: NotificationType): InboxTab {
  switch (type) {
    case NotificationType.LIKE:
      return 'likes';
    case NotificationType.COMMENT:
    case NotificationType.REPLY:
      return 'comments';
    case NotificationType.MENTION:
      return 'mentions';
    case NotificationType.FOLLOW:
    case NotificationType.FOLLOW_REQUEST:
      return 'followers';
    default:
      return 'system';
  }
}

function iconForType(type: NotificationType): 'like' | 'comment' | 'following' | 'info' | 'inbox' {
  switch (type) {
    case NotificationType.LIKE:
      return 'like';
    case NotificationType.COMMENT:
    case NotificationType.REPLY:
    case NotificationType.MENTION:
      return 'comment';
    case NotificationType.FOLLOW:
    case NotificationType.FOLLOW_REQUEST:
      return 'following';
    case NotificationType.SYSTEM:
      return 'inbox';
    default:
      return 'info';
  }
}

type InboxNotificationItem = NotificationView & {
  actor?: {
    username: string;
    displayName: string;
    avatarUrl?: string;
  };
};

/**
 * Notifications inbox with filter tabs, one-tap mark-read, and dedicated
 * rich Welcome / Video Message modals for official platform announcements.
 */
export default function InboxPage() {
  const router = useRouter();
  const me = useAuth((s) => s.me);
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);
  const markNotificationsAsRead = useUI((state) => state.markNotificationsAsRead);
  const [notifications, setNotifications] = useState<InboxNotificationItem[]>(() =>
    DATA_LAYER === 'api' ? [] : getNotifications(),
  );
  const [activeTab, setActiveTab] = useState<InboxTab>('all');
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set());
  const [activeWelcomeNotif, setActiveWelcomeNotif] = useState<InboxNotificationItem | null>(null);

  useEffect(() => {
    markNotificationsAsRead();
  }, [markNotificationsAsRead]);

  useEffect(() => {
    if (DATA_LAYER !== 'api') return;
    let active = true;
    (async () => {
      if (!me) {
        setNotifications([]);
        return;
      }
      const token = accessToken || (await ensureAccessToken());
      const res = await fetch(`${getApiBase()}/notifications?limit=40`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      }).catch(() => null);
      if (!res?.ok || !active) return;
      const raw = await res.json();
      const rows = (raw?.data?.items || raw?.items || []) as any[];
      const apiOrigin = getApiBase().replace(/\/api\/v1$/, '');
      const mapped: InboxNotificationItem[] = rows.map((n) => ({
        id: n.id,
        type: (n.type as NotificationType) || NotificationType.SYSTEM,
        actorId: n.actorId || n.actor?.id || null,
        title: n.title || undefined,
        body: n.body || n.title || 'New notification on Xhare.',
        read: Boolean(n.read),
        createdAt: n.createdAt || new Date().toISOString(),
        videoUrl: typeof n.data?.videoUrl === 'string' ? n.data.videoUrl : undefined,
        isVideoMessage: Boolean(n.data?.isVideoMessage || n.data?.videoUrl),
        actor: n.actor
          ? {
              username: n.actor.username,
              displayName: n.actor.displayName,
              avatarUrl:
                n.actor.avatarKey &&
                !n.actor.avatarKey.startsWith('http') &&
                !n.actor.avatarKey.startsWith('/')
                  ? `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(n.actor.avatarKey)}`
                  : n.actor.avatarKey || undefined,
            }
          : undefined,
      }));
      if (active) setNotifications(mapped);
    })();
    return () => {
      active = false;
    };
  }, [me, accessToken, ensureAccessToken]);

  const filtered = notifications.filter(
    (notification) => activeTab === 'all' || typeToTab(notification.type) === activeTab,
  );

  const markRead = (id: string) => {
    setReadIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    if (DATA_LAYER === 'api' && me) {
      void (async () => {
        const token = accessToken || (await ensureAccessToken());
        await fetch(`${getApiBase()}/notifications/${encodeURIComponent(id)}/read`, {
          method: 'POST',
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        }).catch(() => {});
      })();
    }
  };

  const markAllRead = () => {
    setReadIds(new Set(notifications.map((notification) => notification.id)));
    if (DATA_LAYER === 'api' && me) {
      void (async () => {
        const token = accessToken || (await ensureAccessToken());
        await fetch(`${getApiBase()}/notifications/read-all`, {
          method: 'POST',
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        }).catch(() => {});
      })();
    }
  };

  const unreadCount = notifications.filter((notification) => !notification.read && !readIds.has(notification.id)).length;

  const handleNotificationClick = (notification: InboxNotificationItem) => {
    markRead(notification.id);
    const isWelcomeOrSystem =
      notification.type === NotificationType.SYSTEM ||
      Boolean(notification.videoUrl) ||
      Boolean(notification.isVideoMessage) ||
      notification.body.toLowerCase().includes('welcome');

    if (isWelcomeOrSystem) {
      setActiveWelcomeNotif(notification);
      return;
    }

    if (notification.actor?.username) {
      router.push(`/@${notification.actor.username}`);
      return;
    }

    if (notification.actorId && DATA_LAYER !== 'api') {
      const actor = getUser(notification.actorId);
      if (actor) {
        router.push(`/@${actor.username}`);
      }
    }
  };

  return (
    <PageShell className="max-w-[720px]">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-fg">Notifications</h1>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="text-sm font-semibold text-accent hover:underline"
          >
            Mark all as read
          </button>
        )}
      </div>

      <div className="mt-4">
        <Tabs tabs={TAB_ITEMS} activeId={activeTab} onChange={(id) => setActiveTab(id as InboxTab)} />
      </div>

      <div className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface-1 overflow-hidden shadow-sm">
        {filtered.length === 0 ? (
          <EmptyState icon="inbox" title="No notifications" description="You are all caught up." />
        ) : (
          filtered.map((notification) => {
            const isWelcomeOrSystem =
              notification.type === NotificationType.SYSTEM ||
              Boolean(notification.videoUrl) ||
              Boolean(notification.isVideoMessage) ||
              notification.body.toLowerCase().includes('welcome');

            const actor =
              notification.actor ||
              (notification.actorId && DATA_LAYER !== 'api' ? getUser(notification.actorId) : null);
            const isRead = notification.read || readIds.has(notification.id);

            return (
              <button
                key={notification.id}
                type="button"
                onClick={() => handleNotificationClick(notification)}
                className={cn(
                  'flex w-full items-start gap-3.5 px-4 py-3.5 text-left transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent',
                  !isRead && 'bg-primary/5',
                )}
              >
                {/* Avatar / Official XHARE Badge */}
                {isWelcomeOrSystem ? (
                  <span className="relative shrink-0">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-tr from-primary via-rose-500 to-amber-500 p-0.5 shadow-md">
                      <div className="flex h-full w-full items-center justify-center rounded-full bg-black">
                        <span className="font-black text-xs text-white">X.</span>
                      </div>
                    </div>
                    <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-surface-1 text-primary">
                      <Icon name={notification.videoUrl ? 'video' : 'verified'} size={12} />
                    </span>
                  </span>
                ) : (
                  <span className="relative shrink-0">
                    <Avatar src={actor?.avatarUrl} name={actor?.displayName} size="md" />
                    <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-surface-1 text-primary">
                      <Icon name={iconForType(notification.type)} size="sm" />
                    </span>
                  </span>
                )}

                <span className="min-w-0 flex-1">
                  {isWelcomeOrSystem && (
                    <div className="mb-1 flex items-center gap-1.5">
                      <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                        {notification.isVideoMessage ? '🎬 Video Welcome' : '✨ Official Welcome'}
                      </span>
                      {notification.title && (
                        <span className="font-bold text-xs text-fg truncate">{notification.title}</span>
                      )}
                    </div>
                  )}
                  <span className={cn('block text-sm leading-snug', isRead ? 'text-muted' : 'text-fg font-medium')}>
                    {notification.body}
                  </span>
                  <span className="mt-1 block text-xs text-muted">{timeAgo(notification.createdAt)}</span>
                </span>
                {!isRead && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
              </button>
            );
          })
        )}
      </div>

      {/* Dedicated Welcome & Video Message Dialog */}
      <WelcomeMessageModal
        open={activeWelcomeNotif !== null}
        onClose={() => setActiveWelcomeNotif(null)}
        title={activeWelcomeNotif?.title || 'Welcome to Xhare! 🎉'}
        body={activeWelcomeNotif?.body}
        videoUrl={activeWelcomeNotif?.videoUrl}
        isVideoMessage={Boolean(activeWelcomeNotif?.isVideoMessage || activeWelcomeNotif?.videoUrl)}
      />
    </PageShell>
  );
}