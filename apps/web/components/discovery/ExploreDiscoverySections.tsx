'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Avatar, Icon, Skeleton } from '@xhare/ui';
import { stripFormattingForExcerpt } from './RichArticleContent';
import { TopicFilterBar } from './TopicFilterBar';
import { getApiBase } from '@/lib/api-base';
import type { UnifiedFeedItem } from '@/lib/post-types';
import { useAuth } from '@/lib/store';
import { cn, formatCount, timeAgo } from '@/lib/utils';

/**
 * Multi-format XHARE Discovery sections rendered on the Explore Hub:
 * Dynamic Taxonomy Navigation, Explore Your Interests, Popular Articles,
 * Recommended Public Communities, and Discover Something New.
 */
export function ExploreDiscoverySections() {
  const accessToken = useAuth((s) => s.accessToken);
  const [topic, setTopic] = useState('all');
  const [loading, setLoading] = useState(true);
  const [sections, setSections] = useState<{
    exploreYourInterests: UnifiedFeedItem[];
    popularArticles: UnifiedFeedItem[];
    discoverSomethingNew: UnifiedFeedItem[];
    recommendedCommunities: Array<{
      id: string;
      slug: string;
      name: string;
      tagline: string;
      category: string;
      bannerUrl: string;
      memberCount: number;
    }>;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const qs = new URLSearchParams();
    if (topic !== 'all') qs.set('topic', topic);
    fetch(`${getApiBase()}/feed/explore-unified?${qs.toString()}`, {
      credentials: 'include',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => {
        if (!alive || !raw) return;
        const data = raw?.data ?? raw;
        if (data?.sections) setSections(data.sections);
      })
      .catch((err) => {
        console.warn('Failed to fetch unified explore sections:', err);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [topic, accessToken]);

  const renderArticleTile = (item: UnifiedFeedItem) => {
    if (!item.post) return null;
    const p = item.post;
    const thumb = p.videoPosterUrl || p.coverUrl || null;
    const excerpt = p.subtitle || stripFormattingForExcerpt(p.body || '', 160);
    return (
      <Link
        key={item.contentKey}
        href={`/posts/${encodeURIComponent(p.id)}?from=explore`}
        className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface-1 transition-all hover:-translate-y-0.5 hover:border-fg/30 hover:shadow-lg"
      >
        <div>
          {thumb && (
            <div className="relative h-36 w-full overflow-hidden bg-black">
              <img
                src={thumb}
                alt={p.title}
                loading="eager"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <span className="absolute left-2.5 top-2.5 rounded-full bg-black/75 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
                {p.category}
              </span>
            </div>
          )}
          <div className="p-4">
            <div className="mb-2 flex items-center justify-between gap-2 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <Avatar src={p.author.avatarUrl} name={p.author.displayName} size="xs" />
                <span className="truncate font-bold text-fg">{p.author.displayName}</span>
              </div>
              {!thumb && (
                <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[10px] font-bold text-primary">
                  {p.category}
                </span>
              )}
            </div>
            <h3 className="line-clamp-2 text-base font-extrabold leading-snug text-fg group-hover:text-primary">
              {p.title}
            </h3>
            <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-muted">{excerpt}</p>
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-line/60 px-4 py-3 text-xs text-muted">
          <span className="font-bold text-primary group-hover:underline">Read more</span>
          <span>
            {formatCount(p.likeCount)} likes · {timeAgo(p.createdAt)}
          </span>
        </div>
      </Link>
    );
  };

  return (
    <section className="space-y-6 rounded-3xl border border-line bg-surface-1/50 p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-extrabold text-fg">Discover Across All Interests</h2>
        <p className="text-xs text-muted">
          Explore science, cinema, coding, photography, crafts, travel, education &amp; communities.
        </p>
      </div>

      <TopicFilterBar selectedSlug={topic} onSelect={(slug) => setTopic(slug)} surface="explore" />

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-40 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Popular Articles & Resources */}
          {sections?.popularArticles && sections.popularArticles.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-fg">
                  Popular Articles &amp; Posts
                </h3>
                <Link href="/posts" className="text-xs font-bold text-accent hover:underline">
                  See all posts →
                </Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {sections.popularArticles.slice(0, 6).map(renderArticleTile)}
              </div>
            </div>
          )}

          {/* Recommended Public Communities */}
          {sections?.recommendedCommunities && sections.recommendedCommunities.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-fg">
                  Recommended Public Communities
                </h3>
                <Link href="/communities" className="text-xs font-bold text-accent hover:underline">
                  Browse communities →
                </Link>
              </div>
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                {sections.recommendedCommunities.slice(0, 4).map((c) => (
                  <Link
                    key={c.id}
                    href={`/communities?group=${encodeURIComponent(c.slug)}`}
                    className="group overflow-hidden rounded-2xl border border-line bg-surface-1 transition-all hover:border-accent/50"
                  >
                    <div className="relative h-20 w-full overflow-hidden bg-black">
                      <img
                        src={c.bannerUrl || '/images/og-image.jpg'}
                        alt={c.name}
                        loading="lazy"
                        className="h-full w-full object-cover opacity-80 transition-transform duration-300 group-hover:scale-105"
                      />
                      <span className="absolute bottom-2 left-2 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-bold text-accent">
                        r/{c.slug}
                      </span>
                    </div>
                    <div className="p-3.5">
                      <p className="truncate text-sm font-extrabold text-fg group-hover:text-primary">
                        {c.name}
                      </p>
                      <p className="mt-1 line-clamp-1 text-[11px] text-muted">{c.tagline}</p>
                      <p className="mt-2 text-[11px] font-semibold text-muted">
                        <Icon name="communities" size={11} className="mr-1 inline" />
                        {formatCount(c.memberCount)} members · {c.category}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Discover Something New */}
          {sections?.discoverSomethingNew && sections.discoverSomethingNew.some((x) => x.post) && (
            <div className="space-y-3">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-fg">
                Discover Something New
              </h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {sections.discoverSomethingNew.filter((x) => x.post).slice(0, 6).map(renderArticleTile)}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
