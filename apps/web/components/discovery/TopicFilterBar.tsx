'use client';

import { useEffect, useMemo, useState } from 'react';
import { Icon, Modal } from '@xhare/ui';
import { getApiBase } from '@/lib/api-base';
import { trackDiscoveryEvent } from '@/lib/discovery-tracker';
import type { DiscoveryTopicItem } from '@/lib/post-types';
import { useAuth } from '@/lib/store';
import { cn } from '@/lib/utils';

interface TopicFilterBarProps {
  selectedSlug: string;
  onSelect: (slug: string, label?: string) => void;
  surface?: string;
  className?: string;
}

const FALLBACK_QUICK_TOPICS: DiscoveryTopicItem[] = [
  { id: 't_sci', slug: 'science', name: 'Science' },
  { id: 't_tech', slug: 'technology', name: 'Technology' },
  { id: 't_mov', slug: 'movies', name: 'Movies' },
  { id: 't_spc', slug: 'space', name: 'Space' },
  { id: 't_pho', slug: 'photography', name: 'Photography' },
  { id: 't_trv', slug: 'travel', name: 'Travel' },
  { id: 't_crf', slug: 'crafts', name: 'Crafts' },
  { id: 't_edu', slug: 'education', name: 'Education' },
  { id: 't_cod', slug: 'coding', name: 'Coding' },
  { id: 't_biz', slug: 'business', name: 'Business' },
  { id: 't_lif', slug: 'lifestyle', name: 'Lifestyle' },
  { id: 't_gam', slug: 'gaming', name: 'Gaming' },
];

/**
 * Dynamic taxonomy-driven topic filter strip backed by `/api/v1/topics`.
 * Adapts visible chip order to user interests while always preserving `All`
 * and a searchable `More Topics` modal covering all 12+ domains & subcategories.
 */
export function TopicFilterBar({
  selectedSlug,
  onSelect,
  surface = 'posts',
  className,
}: TopicFilterBarProps) {
  const accessToken = useAuth((s) => s.accessToken);
  const [quickTopics, setQuickTopics] = useState<DiscoveryTopicItem[]>(FALLBACK_QUICK_TOPICS);
  const [domains, setDomains] = useState<DiscoveryTopicItem[]>([]);
  const [moreOpen, setMoreOpen] = useState(false);
  const [topicSearch, setTopicSearch] = useState('');

  useEffect(() => {
    let alive = true;
    fetch(`${getApiBase()}/topics`, {
      credentials: 'include',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => {
        if (!alive || !raw) return;
        const data = raw?.data ?? raw;
        if (Array.isArray(data?.quickFilters) && data.quickFilters.length > 0) {
          setQuickTopics(data.quickFilters);
        }
        if (Array.isArray(data?.domains)) {
          setDomains(data.domains);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [accessToken]);

  const activeInQuick = selectedSlug === 'all' || quickTopics.some((t) => t.slug === selectedSlug);
  const activeExtraTopic = useMemo(() => {
    if (activeInQuick) return null;
    for (const d of domains) {
      if (d.slug === selectedSlug) return d;
      const child = d.children?.find((c) => c.slug === selectedSlug);
      if (child) return child;
    }
    return {
      id: selectedSlug,
      slug: selectedSlug,
      name: selectedSlug
        .split('-')
        .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : ''))
        .join(' '),
    };
  }, [activeInQuick, domains, selectedSlug]);

  const filteredDomains = useMemo(() => {
    const q = topicSearch.trim().toLowerCase();
    if (!q) return domains;
    return domains
      .map((d) => {
        const domainMatches = d.name.toLowerCase().includes(q) || d.slug.includes(q);
        const matchingChildren = (d.children || []).filter(
          (c) => c.name.toLowerCase().includes(q) || c.slug.includes(q),
        );
        if (domainMatches) return d;
        if (matchingChildren.length > 0) return { ...d, children: matchingChildren };
        return null;
      })
      .filter((x): x is DiscoveryTopicItem => Boolean(x));
  }, [domains, topicSearch]);

  const handleChoose = (slug: string, name?: string) => {
    onSelect(slug, name);
    if (slug !== 'all') {
      trackDiscoveryEvent({
        eventType: 'TOPIC_SELECTED',
        surface,
        metadata: { topicSlug: slug },
      });
    }
  };

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => handleChoose('all', 'All')}
          className={cn(
            'shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors',
            selectedSlug === 'all'
              ? 'border-fg bg-fg text-bg'
              : 'border-line bg-surface-1 text-muted hover:border-fg/30 hover:text-fg',
          )}
        >
          All
        </button>

        {activeExtraTopic && (
          <button
            type="button"
            onClick={() => handleChoose('all', 'All')}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-primary bg-primary px-3.5 py-1.5 text-xs font-bold text-white"
          >
            <span>{activeExtraTopic.name}</span>
            <Icon name="close" size={11} />
          </button>
        )}

        {quickTopics.map((topic) => {
          const active = selectedSlug === topic.slug;
          return (
            <button
              key={topic.slug}
              type="button"
              onClick={() => handleChoose(topic.slug, topic.name)}
              className={cn(
                'shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors',
                active
                  ? 'border-fg bg-fg text-bg font-bold'
                  : 'border-line bg-surface-1 text-muted hover:border-fg/30 hover:text-fg',
              )}
            >
              {topic.name}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => setMoreOpen(true)}
        className="mb-1 inline-flex shrink-0 items-center gap-1.5 rounded-full border border-accent/35 bg-accent/10 px-3.5 py-1.5 text-xs font-bold text-accent transition-colors hover:bg-accent hover:text-black"
      >
        <Icon name="grid" size={12} />
        More Topics
      </button>

      {/* Full Hierarchical Taxonomy Explorer Modal */}
      <Modal
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="Explore All XHARE Topics"
        description="Browse science, technology, cinema, photography, crafts, travel, education, business, and more."
        size="lg"
      >
        <div className="space-y-4">
          <div className="relative">
            <Icon
              name="search"
              size="sm"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="text"
              value={topicSearch}
              onChange={(e) => setTopicSearch(e.target.value)}
              placeholder="Filter topics (e.g. Astronomy, Astrophotography, Crochet, Python, Cricket)..."
              className="h-11 w-full rounded-2xl border border-line bg-surface-2 pl-10 pr-4 text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </div>

          <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-1">
            {filteredDomains.map((domain) => (
              <div key={domain.slug} className="rounded-2xl border border-line bg-surface-2/40 p-4">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleChoose(domain.slug, domain.name);
                      setMoreOpen(false);
                    }}
                    className={cn(
                      'text-sm font-extrabold transition-colors hover:text-primary',
                      selectedSlug === domain.slug ? 'text-primary' : 'text-fg',
                    )}
                  >
                    {domain.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleChoose(domain.slug, domain.name);
                      setMoreOpen(false);
                    }}
                    className="text-[11px] font-semibold text-accent hover:underline"
                  >
                    View all →
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(domain.children || []).map((child) => {
                    const active = selectedSlug === child.slug;
                    return (
                      <button
                        key={child.slug}
                        type="button"
                        onClick={() => {
                          handleChoose(child.slug, child.name);
                          setMoreOpen(false);
                        }}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                          active
                            ? 'border-primary bg-primary text-white'
                            : 'border-line bg-surface-1 text-muted hover:border-fg/35 hover:text-fg',
                        )}
                      >
                        {child.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {filteredDomains.length === 0 && (
              <p className="py-6 text-center text-sm text-muted">
                No topics matched &ldquo;{topicSearch}&rdquo;.
              </p>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
