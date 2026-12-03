'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { Avatar, Button, Dropdown, EmptyState, Icon, IconButton, useToast } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { getVideo, getUserById } from '@/lib/mock/db';
import { users } from '@/lib/mock/data';
import { useAuth, useMessagesStore, useUI, type DirectThreadMessage } from '@/lib/store';
import { cn, timeAgo } from '@/lib/utils';

/**
 * Direct Messaging Inbox synced with `useMessagesStore` and Xhare's API:
 * renders text chats as well as shared Xhare videos from the Share sheet,
 * and allows starting direct chats with any community creator.
 */
function parseMessageContent(message: DirectThreadMessage) {
  let videoId = message.videoId;
  let videoTitle = message.videoTitle;
  let videoUrl = message.videoUrl;
  const bodyText = message.body || '';

  // Check if body or videoUrl contains an internal video link
  const internalLinkMatch =
    bodyText.match(/(?:https?:\/\/[^\s/]+)?\/(?:watch|video)\/([a-zA-Z0-9_-]+)/i) ||
    (videoUrl ? videoUrl.match(/(?:https?:\/\/[^\s/]+)?\/(?:watch|video)\/([a-zA-Z0-9_-]+)/i) : null);

  if (!videoId && internalLinkMatch) {
    videoId = internalLinkMatch[1];
  }

  const videoData = videoId ? getVideo(videoId) : null;
  if (videoData) {
    videoTitle = videoTitle || videoData.title || videoData.caption;
    videoUrl = `/video/${videoData.id}`;
  }

  // Strip internal watch URLs and auto-generated share notes from display body
  let cleanedBody = bodyText;
  if (videoId || internalLinkMatch) {
    cleanedBody = cleanedBody
      .replace(/https?:\/\/[^\s/]+\/(?:watch|video)\/[a-zA-Z0-9_-]+/gi, '')
      .replace(/\/(?:watch|video)\/[a-zA-Z0-9_-]+/gi, '')
      .replace(/^Shared\s+["'].*?["']\s+with\s+you(\s+on\s+Xhare)?[:\s]*/i, '')
      .trim();
  }

  const hasVideo = Boolean(videoData || videoId || videoUrl);

  return {
    cleanedBody,
    hasVideo,
    videoId,
    videoTitle: videoTitle || (videoData ? videoData.title || videoData.caption : 'Watch shared video'),
    videoUrl: videoUrl || (videoId ? `/video/${videoId}` : undefined),
    thumbnailUrl: videoData?.thumbUrl || '/images/og-image.jpg',
    creator: videoData ? getUserById(videoData.authorId)?.displayName || 'Creator' : null,
  };
}

function renderBodyWithLinks(text: string, isFromMe: boolean) {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = text.split(urlRegex);
  return parts.map((part, index) => {
    if (urlRegex.test(part)) {
      return (
        <a
          key={index}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            'font-medium underline break-all',
            isFromMe ? 'text-white/95 hover:text-white' : 'text-primary hover:underline',
          )}
        >
          {part}
        </a>
      );
    }
    return part;
  });
}

export default function MessagesPage() {
  const router = useRouter();
  const me = useAuth((state) => state.me);
  const isLoggedIn = useAuth((state) => state.isLoggedIn);
  const accessToken = useAuth((state) => state.accessToken);
  const threads = useMessagesStore((state) => state.threads);
  const contacts = useMessagesStore((state) => state.contacts);
  const loadingThreads = useMessagesStore((state) => state.loadingThreads);
  const syncConversations = useMessagesStore((state) => state.syncConversations);
  const loadContacts = useMessagesStore((state) => state.loadContacts);
  const loadThreadMessages = useMessagesStore((state) => state.loadThreadMessages);
  const openOrCreateThreadAsync = useMessagesStore((state) => state.openOrCreateThreadAsync);
  const markThreadRead = useMessagesStore((state) => state.markThreadRead);
  const sendMessage = useMessagesStore((state) => state.sendMessage);
  const setReportTarget = useUI((state) => state.setReportTarget);
  const toast = useToast();

  const [mounted, setMounted] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(threads[0]?.id ?? null);
  const [draft, setDraft] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [contactFilter, setContactFilter] = useState('');
  const [mobileThreadOpen, setMobileThreadOpen] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted || !isLoggedIn) return;
    void syncConversations({ accessToken, myUserId: me?.id });
    void loadContacts({ accessToken });
    const interval = window.setInterval(() => {
      void syncConversations({ accessToken, myUserId: me?.id });
    }, 6000);
    return () => window.clearInterval(interval);
  }, [mounted, isLoggedIn, accessToken, me?.id, syncConversations, loadContacts]);

  useEffect(() => {
    if (!activeId && threads[0]?.id) {
      setActiveId(threads[0].id);
    }
  }, [activeId, threads]);

  const activeThread = threads.find((t) => t.id === activeId) ?? threads[0] ?? null;
  const other = activeThread
    ? activeThread.otherUser ?? getUserById(activeThread.otherUserId)
    : null;
  const activeMessages = activeThread?.messages ?? [];

  useEffect(() => {
    if (!mounted || !isLoggedIn || !activeThread?.id) return;
    void loadThreadMessages(activeThread.id, { accessToken });
  }, [mounted, isLoggedIn, activeThread?.id, accessToken, loadThreadMessages]);

  useEffect(() => {
    if (activeMessages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeMessages.length, activeId]);

  useEffect(() => {
    if (!mounted || !isLoggedIn || !pickerOpen) return;
    const clean = contactFilter.trim();
    const delay = clean.length >= 2 ? 260 : 0;
    const timer = window.setTimeout(() => {
      if (clean.length === 0 || clean.length >= 2) {
        void loadContacts({ accessToken, query: clean || undefined });
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [mounted, isLoggedIn, pickerOpen, contactFilter, accessToken, loadContacts]);

  const filteredContacts = contacts.filter((u) => {
    if (me && u.id === me.id) return false;
    const q = contactFilter.trim().replace(/^@+/, '').toLowerCase();
    if (!q) return true;
    return (
      u.username.toLowerCase().includes(q) ||
      u.displayName.toLowerCase().includes(q)
    );
  });

  const handleSend = async () => {
    const body = draft.trim();
    if (!body || !activeThread) return;
    setDraft('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    const ok = await sendMessage(activeThread.otherUserId, body, {
      accessToken,
      peerUser: other ?? undefined,
    });
    if (!ok) {
      toast.error('Could not deliver message. Please check your connection and sign in.');
    }
  };

  useEffect(() => {
    if (activeThread?.id && activeThread.unreadCount > 0) {
      markThreadRead(activeThread.id, accessToken);
    }
  }, [activeThread?.id, activeThread?.unreadCount, markThreadRead, accessToken]);

  if (!mounted) {
    return (
      <PageShell className="max-w-[1280px] !pt-3 md:!pt-20 !pb-24 md:!pb-6">
        <div className="h-[calc(100dvh-165px)] md:h-[calc(100dvh-125px)] animate-pulse rounded-2xl border border-line bg-surface-1" />
      </PageShell>
    );
  }

  if (process.env.NEXT_PUBLIC_DATA_LAYER === 'api' && !isLoggedIn) {
    return (
      <PageShell className="max-w-[920px] !pt-4 md:!pt-20 !pb-24 md:!pb-12">
        <div className="rounded-3xl border border-line bg-surface-1 p-8 text-center shadow-xl">
          <EmptyState
            icon="messages"
            title="Log in to use Xhare Messages"
            description="Sign in to message creators, share videos directly into chats, and continue conversations across mobile and desktop."
            action={
              <Link href="/login">
                <Button className="rounded-full px-6 font-bold">Log in</Button>
              </Link>
            }
          />
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell className="max-w-[1280px] !pt-2 md:!pt-20 !pb-24 md:!pb-6">
      <div className="flex h-[calc(100dvh-156px)] md:h-[calc(100dvh-125px)] overflow-hidden rounded-2xl border border-line bg-surface-1 shadow-2xl">
        <aside
          aria-label="Conversations"
          className={cn(
            'flex flex-col border-r border-line md:w-[320px] md:shrink-0',
            mobileThreadOpen ? 'hidden md:flex' : 'flex w-full',
          )}
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h1 className="text-lg font-bold text-fg">Messages</h1>
            <button
              type="button"
              onClick={() => {
                setPickerOpen((v) => !v);
                if (isLoggedIn) void loadContacts({ accessToken });
              }}
              className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs font-semibold text-fg hover:bg-surface-3 transition-colors"
            >
              + New chat
            </button>
          </div>

          {pickerOpen && (
            <div className="border-b border-line bg-surface-2 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Start conversation</p>
                <input
                  type="search"
                  value={contactFilter}
                  onChange={(e) => setContactFilter(e.target.value)}
                  placeholder="Search @username..."
                  className="h-7 w-40 rounded-full border border-line bg-bg px-2.5 text-xs text-fg placeholder:text-muted focus:border-accent focus:outline-none"
                />
              </div>
              <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                {filteredContacts.length === 0 ? (
                  <p className="text-xs text-muted py-1">
                    {contactFilter.trim().length >= 2
                      ? 'No matching creators found.'
                      : 'Follow creators or type an @username (2+ chars) to chat.'}
                  </p>
                ) : (
                  filteredContacts.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      onClick={async () => {
                        const tid = await openOrCreateThreadAsync(person.id, person, accessToken);
                        setActiveId(tid);
                        setPickerOpen(false);
                        setContactFilter('');
                        setMobileThreadOpen(true);
                      }}
                      className="flex items-center gap-1.5 rounded-full border border-line bg-bg px-2.5 py-1 text-xs font-medium text-fg hover:border-primary transition-colors"
                    >
                      <Avatar src={person.avatarUrl} name={person.displayName} size="xs" />
                      <span>@{person.username}</span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto">
            {loadingThreads && threads.length === 0 ? (
              <div className="space-y-3 p-4">
                <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
                <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
              </div>
            ) : threads.length === 0 ? (
              <EmptyState
                icon="messages"
                title="No conversations yet"
                description="Tap + New chat above to start messaging creators."
              />
            ) : (
              threads.map((thread) => {
                const peer = thread.otherUser ?? getUserById(thread.otherUserId);
                const last = thread.messages[thread.messages.length - 1];
                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      setActiveId(thread.id);
                      setMobileThreadOpen(true);
                      markThreadRead(thread.id, accessToken);
                    }}
                    aria-current={thread.id === activeThread?.id ? 'true' : undefined}
                    className={cn(
                      'flex w-full items-center gap-3 border-b border-line/60 px-4 py-3 text-left transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent',
                      thread.id === activeThread?.id && 'bg-surface-2',
                    )}
                  >
                    <Avatar src={peer?.avatarUrl} name={peer?.displayName} verified={peer?.verified} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-fg">
                          {peer?.displayName ?? peer?.username ?? thread.otherUserId}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {thread.unreadCount > 0 && (
                            <span className="h-2 w-2 rounded-full bg-primary" />
                          )}
                          {last && mounted && (
                            <span className="text-xs text-muted">{timeAgo(last.createdAt)}</span>
                          )}
                        </div>
                      </div>
                      <p className="truncate text-xs text-muted">
                        {last ? (last.videoId ? `Shared video: ${last.videoTitle || last.body}` : last.body) : 'Start chatting'}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {mobileThreadOpen && (
          <div
            aria-hidden="true"
            onClick={() => setMobileThreadOpen(false)}
            className="fixed inset-0 z-[115] bg-black/70 backdrop-blur-sm md:hidden"
          />
        )}

        <section
          className={cn(
            'min-w-0 flex-1 flex-col',
            mobileThreadOpen
              ? 'fixed inset-x-2 top-[72px] bottom-2.5 z-[120] flex overflow-hidden rounded-3xl border border-line bg-surface-1 shadow-2xl md:relative md:inset-auto md:z-auto md:flex md:w-auto md:rounded-none md:border-0 md:bg-transparent md:shadow-none'
              : 'hidden md:flex',
          )}
        >
          {activeThread && other ? (
            <>
              <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line bg-surface-1/95 px-3 backdrop-blur-md sm:px-4">
                <button
                  type="button"
                  onClick={() => setMobileThreadOpen(false)}
                  aria-label="Back to conversations"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-fg hover:bg-surface-2 active:scale-95 transition-transform md:hidden"
                >
                  <Icon name="chevronLeft" size="md" />
                </button>
                <Avatar
                  src={other.avatarUrl}
                  name={other.displayName}
                  verified={other.verified}
                  size="sm"
                  onClick={() => router.push(`/profile/${other.username}`)}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-fg leading-tight">{other.displayName}</p>
                  <p className="truncate text-[11px] text-muted leading-tight">@{other.username}</p>
                </div>
                <Dropdown
                  label="Conversation options"
                  trigger={
                    <span className="flex h-8 w-8 items-center justify-center rounded-full text-fg hover:bg-surface-2 cursor-pointer">
                      <Icon name="more" size="sm" />
                    </span>
                  }
                  items={[
                    {
                      key: 'view-profile',
                      label: `View @${other.username}`,
                      icon: 'profile',
                      onSelect: () => router.push(`/profile/${other.username}`),
                    },
                    {
                      key: 'mute-chat',
                      label: 'Mute notifications',
                      icon: 'mute',
                      onSelect: () => toast.info(`Muted notifications for @${other.username}`),
                    },
                    {
                      key: 'privacy-guide',
                      label: 'Messaging & privacy guide',
                      icon: 'help',
                      onSelect: () => router.push('/help/privacy-controls'),
                    },
                    {
                      key: 'report-user',
                      label: 'Report user',
                      icon: 'report',
                      danger: true,
                      separatorBefore: true,
                      onSelect: () =>
                        setReportTarget({
                          type: 'profile',
                          id: other.id,
                          label: `@${other.username}`,
                        }),
                    },
                  ]}
                />
              </header>

              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                {activeMessages.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted">
                    Say hi to {other.displayName} or share a video right into chat.
                  </p>
                ) : (
                  activeMessages.map((message) => {
                    const fromMe = message.senderId === 'me' || message.senderId === me?.id;
                    const parsed = parseMessageContent(message);

                    return (
                      <div key={message.id} className={cn('flex', fromMe ? 'justify-end' : 'justify-start')}>
                        <div className={cn('max-w-[85%] sm:max-w-[75%] space-y-1', fromMe ? 'items-end' : 'items-start')}>
                          <div
                            className={cn(
                              'rounded-2xl px-3.5 py-2 text-sm',
                              fromMe ? 'rounded-br-sm bg-primary text-white shadow-sm' : 'rounded-bl-sm bg-surface-2 text-fg border border-line/60',
                            )}
                          >
                            {parsed.cleanedBody ? (
                              <p className="leading-relaxed whitespace-pre-wrap break-words">
                                {renderBodyWithLinks(parsed.cleanedBody, fromMe)}
                              </p>
                            ) : null}

                            {parsed.hasVideo && (
                              <Link
                                href={parsed.videoUrl || (parsed.videoId ? `/video/${parsed.videoId}` : '#')}
                                className={cn(
                                  'group mt-2 block overflow-hidden rounded-2xl border transition-all duration-200 hover:shadow-lg',
                                  fromMe
                                    ? 'border-white/20 bg-black/25 text-white hover:bg-black/35'
                                    : 'border-line bg-surface-1 text-fg hover:border-primary/40',
                                )}
                              >
                                <div className="relative aspect-video w-full overflow-hidden bg-surface-3">
                                  <img
                                    src={parsed.thumbnailUrl}
                                    alt={parsed.videoTitle}
                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                  />
                                  <div className="absolute inset-0 flex items-center justify-center bg-black/30 transition-colors group-hover:bg-black/40">
                                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/95 text-white shadow-xl backdrop-blur-sm transition-transform group-hover:scale-110">
                                      <Icon name="play" size="sm" className="ml-0.5" />
                                    </div>
                                  </div>
                                </div>
                                <div className="p-3">
                                  <p className="line-clamp-2 text-xs font-bold leading-snug">
                                    {parsed.videoTitle}
                                  </p>
                                  <div className="mt-2 flex items-center justify-between text-[11px] opacity-80">
                                    <span className="flex items-center gap-1 font-semibold text-primary">
                                      <Icon name="playCircle" size={13} />
                                      Tap to play on Xhare
                                    </span>
                                    {parsed.creator && (
                                      <span className="font-medium truncate max-w-[120px]">@{parsed.creator}</span>
                                    )}
                                  </div>
                                </div>
                              </Link>
                            )}
                          </div>
                          {mounted && (
                            <div
                              className={cn(
                                'mt-1 flex items-center gap-1 text-[10px] text-muted',
                                fromMe && 'justify-end',
                              )}
                            >
                              {timeAgo(message.createdAt)}
                              {fromMe && (
                                <span className="inline-flex items-center gap-0.5">
                                  <Icon name="check" size="sm" />
                                  Sent
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              <div className="shrink-0 border-t border-line bg-surface-1/95 p-3 backdrop-blur-md pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <div className="flex items-end gap-2">
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={draft}
                    onChange={(event) => {
                      setDraft(event.target.value);
                      event.target.style.height = 'auto';
                      event.target.style.height = `${Math.min(event.target.scrollHeight, 140)}px`;
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        if (typeof window !== 'undefined' && window.innerWidth >= 768) {
                          event.preventDefault();
                          handleSend();
                        }
                      }
                    }}
                    placeholder={`Message @${other.username}...`}
                    aria-label="Message"
                    className="min-h-[42px] max-h-[140px] flex-1 resize-none rounded-2xl border border-line bg-surface-2 px-4 py-2.5 text-sm text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent leading-relaxed"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={!draft.trim()}
                    aria-label="Send message"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-white transition-all hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <Icon name="send" size="md" />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState icon="messages" title="Select a conversation" description="Choose a thread to start chatting." />
            </div>
          )}
        </section>
      </div>
    </PageShell>
  );
}
