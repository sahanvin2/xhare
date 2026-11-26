'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

import { Button, EmptyState, Icon, controlClass, type IconName } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { useLanguage } from '@/lib/i18n';
import { HELP_CATEGORIES, helpArticles } from '@/lib/mock/help';
import { cn } from '@/lib/utils';

const QUICK_LINKS: Array<{ title: string; subtitle: string; href: string; icon: IconName }> = [
  { title: 'Edit & Manage Videos', subtitle: 'Edit hashtags, covers, or remove', href: '/help/edit-videos', icon: 'edit' },
  { title: 'Security & SMS 2FA', subtitle: 'Verify phone OTP & passkeys', href: '/settings/security', icon: 'shield' },
  { title: 'Go LIVE & Gifts', subtitle: 'WebRTC camera, OBS & creator gifts', href: '/live', icon: 'live' },
  { title: 'Contact Support', subtitle: 'Send a direct support request', href: '/contact', icon: 'messages' },
];

/**
 * Interactive Help Center with live search, category pills, quick feature
 * shortcuts, and deep-linked guides.
 */
export default function HelpPage() {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    return helpArticles.filter((article) => {
      if (selectedCategory !== 'ALL' && article.category !== selectedCategory) return false;
      if (!term) return true;
      return (
        article.title.toLowerCase().includes(term) ||
        article.summary.toLowerCase().includes(term) ||
        article.category.toLowerCase().includes(term) ||
        article.body.some(
          (s) =>
            s.heading.toLowerCase().includes(term) ||
            s.paragraphs.some((p) => p.toLowerCase().includes(term)),
        )
      );
    });
  }, [query, selectedCategory]);

  const categoriesToRender =
    selectedCategory === 'ALL'
      ? HELP_CATEGORIES
      : HELP_CATEGORIES.filter((c) => c === selectedCategory);

  return (
    <PageShell className="max-w-[960px] pb-16">
      <div className="text-center">
        <h1 className="text-3xl font-bold text-fg">{t('help.title', 'How can we help?')}</h1>
        <p className="mt-1.5 text-sm text-muted">
          Search Xhare guides or jump straight to account, security, LIVE streaming, and creator tools.
        </p>
        <div className="mx-auto mt-4 max-w-md">
          <div className="relative">
            <Icon name="search" size="md" className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('help.search', 'Search help articles...')}
              aria-label="Search help articles"
              className={`${controlClass} pl-10 pr-10`}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted hover:text-fg"
              >
                <Icon name="close" size="sm" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Quick Interactive Shortcuts */}
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {QUICK_LINKS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="flex items-center gap-3 rounded-2xl border border-line bg-surface-1 p-3.5 transition-all hover:border-primary/40 hover:bg-surface-2"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Icon name={item.icon} size="md" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-fg">{item.title}</p>
              <p className="truncate text-xs text-muted">{item.subtitle}</p>
            </div>
          </Link>
        ))}
      </div>

      {/* Category Filter Pills */}
      <div className="mt-6 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedCategory('ALL')}
          className={cn(
            'rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all',
            selectedCategory === 'ALL'
              ? 'border-primary bg-primary text-white shadow-sm'
              : 'border-line bg-surface-1 text-muted hover:text-fg hover:bg-surface-2',
          )}
        >
          All ({helpArticles.length})
        </button>
        {HELP_CATEGORIES.map((cat) => {
          const count = helpArticles.filter((a) => a.category === cat).length;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all',
                selectedCategory === cat
                  ? 'border-primary bg-primary text-white shadow-sm'
                  : 'border-line bg-surface-1 text-muted hover:text-fg hover:bg-surface-2',
              )}
            >
              {cat} ({count})
            </button>
          );
        })}
      </div>

      {results.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon="search"
            title="No results"
            description={`No articles match “${query}”. Try clearing the filter or searching another topic.`}
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery('');
                  setSelectedCategory('ALL');
                }}
              >
                Reset search &amp; filters
              </Button>
            }
          />
        </div>
      ) : (
        <div className="mt-8 space-y-8">
          {categoriesToRender.map((category) => {
            const articles = results.filter((article) => article.category === category);
            if (articles.length === 0) return null;
            return (
              <section key={category}>
                <h2 className="mb-3 text-lg font-bold text-fg">{category}</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {articles.map((article) => (
                    <Link
                      key={article.slug}
                      href={`/help/${article.slug}`}
                      className="group rounded-xl border border-line bg-surface-1 p-4 transition-all hover:border-primary/40 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-fg group-hover:text-primary transition-colors">
                          {article.title}
                        </p>
                        <Icon name="chevronRight" size="sm" className="text-muted shrink-0 mt-0.5" />
                      </div>
                      <p className="mt-1 text-xs text-muted">{article.summary}</p>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </PageShell>
  );
}
