'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

import { Avatar, Badge, Button, EmptyState, HashtagChip, Icon, SoundChip, Tabs, UserRow } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { VideoGridCard } from '@/components/VideoGridCard';
import { useLiveStreams, useSearch } from '@/lib/hooks';
import { getUserById } from '@/lib/mock/db';
import { hashtags as mockHashtags } from '@/lib/mock/data';
import type { HashtagView, LiveStreamView, SoundView, UserView, VideoView } from '@/lib/mock/types';
import { cn, formatCount } from '@/lib/utils';

const TABS = [
  { id: 'top', label: 'Top' },
  { id: 'videos', label: 'Videos' },
  { id: 'users', label: 'People' },
  { id: 'communities', label: 'Community' },
  { id: 'posts', label: 'Posts' },
  { id: 'hashtags', label: 'Hashtags' },
  { id: 'live', label: 'LIVE' },
];

function VideoGrid({ videos }: { videos: VideoView[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {videos.map((video) => (
        <VideoGridCard key={video.id} video={video} authorName={getUserById(video.authorId)?.username} />
      ))}
    </div>
  );
}

function UserList({ users }: { users: UserView[] }) {
  const router = useRouter();
  return (
    <div className="divide-y divide-line">
      {users.map((user) => (
        <UserRow
          key={user.id}
          name={user.displayName}
          username={user.username}
          avatar={user.avatarUrl}
          verified={user.verified}
          subtitle={`${formatCount(user.followerCount)} followers`}
          action={<Icon name="chevronRight" size="sm" className="text-muted" />}
          onClick={() => router.push(`/@${user.username}`)}
        />
      ))}
    </div>
  );
}

function SoundList({ sounds }: { sounds: SoundView[] }) {
  const router = useRouter();
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {sounds.map((sound) => (
        <SoundChip key={sound.id} title={sound.title} artist={sound.artist} onClick={() => router.push(`/sound/${sound.id}`)} />
      ))}
    </div>
  );
}

function HashtagList({ hashtags }: { hashtags: HashtagView[] }) {
  const router = useRouter();
  return (
    <div className="flex flex-wrap gap-2">
      {hashtags.map((tag) => (
        <HashtagChip key={tag.id} tag={tag.name} count={tag.videoCount} onClick={() => router.push(`/tag/${tag.slug}`)} />
      ))}
    </div>
  );
}

function LiveList({ streams }: { streams: LiveStreamView[] }) {
  const router = useRouter();
  return (
    <div className="divide-y divide-line">
      {streams.map((stream) => {
        const user = getUserById(stream.userId);
        return (
          <div key={stream.id} className="flex items-center gap-3 py-3">
            <Avatar src={user?.avatarUrl} name={user?.displayName} live={stream.status === 'LIVE'} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-fg">{stream.title}</p>
              <p className="truncate text-xs text-muted">
                {user ? `@${user.username}` : 'Unknown'}
                {stream.status === 'LIVE' && ` · ${formatCount(stream.viewerCount)} watching`}
              </p>
            </div>
            {stream.status === 'LIVE' ? (
              <Badge variant="live" />
            ) : (
              <button
                type="button"
                onClick={() => router.push(`/@${user?.username ?? 'you'}`)}
                className="text-xs font-semibold text-muted hover:text-fg"
              >
                View profile
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function SearchView() {
  const params = useSearchParams();
  const router = useRouter();
  const q = params.get('q') ?? '';
  const [tab, setTab] = useState('top');
  const [queryInput, setQueryInput] = useState(q);

  useEffect(() => {
    setQueryInput(q);
  }, [q]);

  const { data: results } = useSearch(q);
  const { data: liveStreams } = useLiveStreams();

  const trimmed = q.trim();

  const searchBar = (
    <div className="mb-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const term = queryInput.trim();
          if (term) router.push(`/search?q=${encodeURIComponent(term)}`);
        }}
        className="flex items-center gap-2.5 rounded-full border border-line bg-surface-1 px-4 py-2 shadow-sm transition-all focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20"
      >
        <Icon name="search" size="sm" className="shrink-0 text-muted" />
        <input
          type="search"
          value={queryInput}
          onChange={(e) => setQueryInput(e.target.value)}
          placeholder="Search accounts, videos, sounds, hashtags..."
          className="w-full bg-transparent text-sm text-fg placeholder:text-muted focus:outline-none"
        />
        {queryInput.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setQueryInput('');
              router.push('/search');
            }}
            className="text-muted hover:text-fg"
          >
            <Icon name="close" size="sm" />
          </button>
        )}
        <Button size="sm" variant="primary" type="submit" className="rounded-full px-4 text-xs font-semibold">
          Search
        </Button>
      </form>
    </div>
  );

  if (!trimmed) {
    return (
      <PageShell>
        {searchBar}
        <div className="space-y-6">
          <div>
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted">Trending Topics</h2>
            <div className="flex flex-wrap gap-2">
              {mockHashtags.slice(0, 10).map((tag) => (
                <HashtagChip
                  key={tag.id}
                  tag={tag.name}
                  count={tag.videoCount}
                  onClick={() => router.push(`/search?q=${encodeURIComponent(tag.name)}`)}
                />
              ))}
            </div>
          </div>
          <div>
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted">Explore Categories</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {['Cinema & Films', 'Music & Sounds', 'Creative Arts', 'Comedy & Skits'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => router.push(`/search?q=${encodeURIComponent(cat)}`)}
                  className="flex items-center justify-between p-3.5 rounded-2xl border border-line bg-surface-1 text-left text-xs font-semibold text-fg hover:border-primary/50 hover:bg-surface-2 transition-all shadow-sm"
                >
                  <span>{cat}</span>
                  <Icon name="chevronRight" size="sm" className="text-muted" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </PageShell>
    );
  }

  const videos = results?.videos ?? [];
  const users = results?.users ?? [];
  const communities = results?.communities ?? [];
  const posts = results?.posts ?? [];
  const hashtags = results?.hashtags ?? [];
  const live = (liveStreams ?? []).filter((stream) =>
    stream.title.toLowerCase().includes(trimmed.toLowerCase()),
  );

  const isEmpty =
    videos.length === 0 &&
    users.length === 0 &&
    communities.length === 0 &&
    posts.length === 0 &&
    hashtags.length === 0;

  return (
    <PageShell>
      {searchBar}
      <h1 className="text-xl font-bold text-fg">Results for “{trimmed}”</h1>

      <div className="mt-4 overflow-x-auto no-scrollbar [&_button]:whitespace-nowrap">
        <Tabs tabs={TABS} activeId={tab} onChange={setTab} />
      </div>

      <div className="mt-5">
        {tab === 'top' && (
          <div className="space-y-8">
            {isEmpty && <EmptyState icon="search" title="No results" description="Try a different search term." />}
            {users.length > 0 && (
              <div>
                <h2 className="mb-2 text-base font-semibold text-fg">People</h2>
                <UserList users={users.slice(0, 5)} />
              </div>
            )}
            {communities.length > 0 && (
              <div>
                <h2 className="mb-2 text-base font-semibold text-fg">Communities</h2>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {communities.slice(0, 6).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => router.push(`/communities?group=${encodeURIComponent(c.slug)}`)}
                      className="flex items-center gap-3 rounded-2xl border border-line bg-surface-1 p-3 text-left hover:bg-surface-2 transition-colors"
                    >
                      <Avatar src={c.avatarUrl} name={c.name} size="md" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-fg">{c.name}</p>
                        <p className="truncate text-xs text-muted">r/{c.slug} · {formatCount(c.memberCount)} members</p>
                      </div>
                      <Icon name="chevronRight" size="sm" className="text-muted" />
                    </button>
                  ))}
                </div>
              </div>
            )}
            {videos.length > 0 && (
              <div>
                <h2 className="mb-2 text-base font-semibold text-fg">Videos</h2>
                <VideoGrid videos={videos} />
              </div>
            )}
            {posts.length > 0 && (
              <div>
                <h2 className="mb-2 text-base font-semibold text-fg">Posts &amp; Articles</h2>
                <div className="space-y-2.5">
                  {posts.slice(0, 6).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => router.push(`/posts/${encodeURIComponent(p.id)}`)}
                      className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface-1 p-3 text-left hover:bg-surface-2 transition-colors"
                    >
                      {p.coverUrl && (
                        <img src={p.coverUrl} alt="" className="h-14 w-20 shrink-0 rounded-xl object-cover bg-surface-2" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-fg">{p.title}</p>
                        <p className="truncate text-xs text-muted">{p.authorName} · {p.category}</p>
                      </div>
                      <span className="shrink-0 text-xs font-bold text-primary">Read</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {hashtags.length > 0 && (
              <div>
                <h2 className="mb-2 text-base font-semibold text-fg">Hashtags</h2>
                <HashtagList hashtags={hashtags.slice(0, 8)} />
              </div>
            )}
          </div>
        )}

        {tab === 'videos' &&
          (videos.length > 0 ? (
            <VideoGrid videos={videos} />
          ) : (
            <EmptyState icon="playCircle" title="No videos found" />
          ))}

        {tab === 'users' &&
          (users.length > 0 ? (
            <UserList users={users} />
          ) : (
            <EmptyState icon="profile" title="No accounts found" />
          ))}

        {tab === 'communities' &&
          (communities.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {communities.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => router.push(`/communities?group=${encodeURIComponent(c.slug)}`)}
                  className="flex items-center gap-3 rounded-2xl border border-line bg-surface-1 p-3.5 text-left hover:bg-surface-2 transition-colors"
                >
                  <Avatar src={c.avatarUrl} name={c.name} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-fg">{c.name}</p>
                    <p className="truncate text-xs text-muted">r/{c.slug} · {formatCount(c.memberCount)} members</p>
                  </div>
                  <Icon name="chevronRight" size="sm" className="text-muted" />
                </button>
              ))}
            </div>
          ) : (
            <EmptyState icon="communities" title="No communities found" />
          ))}

        {tab === 'posts' &&
          (posts.length > 0 ? (
            <div className="space-y-3">
              {posts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => router.push(`/posts/${encodeURIComponent(p.id)}`)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface-1 p-3.5 text-left hover:bg-surface-2 transition-colors"
                >
                  {p.coverUrl && (
                    <img src={p.coverUrl} alt="" className="h-14 w-20 shrink-0 rounded-xl object-cover bg-surface-2" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-fg">{p.title}</p>
                    <p className="truncate text-xs text-muted">{p.authorName} · {p.category}</p>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-primary">Read</span>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState icon="posts" title="No posts found" />
          ))}

        {tab === 'hashtags' &&
          (hashtags.length > 0 ? (
            <HashtagList hashtags={hashtags} />
          ) : (
            <EmptyState icon="link" title="No hashtags found" />
          ))}

        {tab === 'live' &&
          (live.length > 0 ? (
            <LiveList streams={live} />
          ) : (
            <EmptyState icon="live" title="No live streams" description="Check back later for live creators." />
          ))}
      </div>

      {tab === 'top' && (
        <button
          type="button"
          onClick={() => router.push('/explore')}
          className={cn('mt-6 text-sm font-semibold text-primary hover:underline')}
        >
          Browse explore →
        </button>
      )}
    </PageShell>
  );
}