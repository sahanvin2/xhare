'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { Button, Icon, useToast } from '@xhare/ui';

import { useLanguage } from '@/lib/i18n';
import type { HelpArticle } from '@/lib/mock/help';
import { cn } from '@/lib/utils';

export function HelpArticleClient({
  article,
  prevArticle,
  nextArticle,
  relatedArticles,
}: {
  article: HelpArticle;
  prevArticle?: HelpArticle;
  nextArticle?: HelpArticle;
  relatedArticles: HelpArticle[];
}) {
  const toast = useToast();
  const { t } = useLanguage();
  const [helpfulVote, setHelpfulVote] = useState<'yes' | 'no' | null>(null);

  const scrollToSection = (heading: string) => {
    const id = heading.toLowerCase().replace(/\s+/g, '-');
    const target = document.getElementById(id) || document.getElementById(id.replace(/-/g, '_'));
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.history.replaceState(null, '', `#${id}`);
    }
  };

  useEffect(() => {
    const rawHash = typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '';
    if (!rawHash) return;
    const normalized = rawHash.toLowerCase().replace(/_/g, '-');
    const target = document.getElementById(normalized) || document.getElementById(rawHash);
    if (target) {
      window.setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
    }
  }, [article.slug]);

  return (
    <div className="space-y-8">
      {/* Quick Direct Actions for This Guide */}
      {article.actions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface-1 p-4">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-muted">
            {t('help.quick-actions', 'Quick actions')}:
          </span>
          {article.actions.map((act) => (
            <Link key={act.href + act.label} href={act.href}>
              <Button size="sm" variant={act.primary ? 'primary' : 'secondary'} rightIcon="chevronRight">
                {act.label}
              </Button>
            </Link>
          ))}
        </div>
      )}

      {/* Interactive Table of Contents */}
      <nav aria-label="Article sections" className="rounded-2xl border border-line bg-surface-1 p-4">
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">In this guide</p>
        <ol className="list-inside list-decimal space-y-1.5 text-sm">
          {article.body.map((section) => (
            <li key={section.heading}>
              <button
                type="button"
                onClick={() => scrollToSection(section.heading)}
                className="text-left font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
              >
                {section.heading}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {/* Body Sections — anchor both hyphen & underscore IDs directly on heading section */}
      <div className="space-y-8">
        {article.body.map((section) => {
          const slugId = section.heading.toLowerCase().replace(/\s+/g, '-');
          return (
            <section key={section.heading} id={slugId} className="scroll-mt-28">
              <span id={slugId.replace(/-/g, '_')} className="sr-only" aria-hidden="true" />
              <h2 className="text-xl font-bold text-fg">{section.heading}</h2>
              {section.paragraphs.map((paragraph, index) => (
                <p key={index} className="mt-3 text-sm leading-7 text-fg/90">
                  {paragraph}
                </p>
              ))}
            </section>
          );
        })}
      </div>

      {/* Interactive Feedback Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface-1 p-5">
        <div>
          <p className="text-sm font-bold text-fg">Was this guide helpful?</p>
          <p className="text-xs text-muted">
            {helpfulVote === 'yes'
              ? 'Thanks! Glad this answered your question.'
              : helpfulVote === 'no'
                ? 'Thanks for the feedback — reach out below if you need direct support.'
                : 'Let us know so we can keep Xhare Help accurate.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={helpfulVote === 'yes' ? 'primary' : 'secondary'}
            leftIcon="check"
            onClick={() => {
              setHelpfulVote('yes');
              toast.success('Thanks for your feedback!');
            }}
          >
            Yes, helpful
          </Button>
          <Button
            size="sm"
            variant={helpfulVote === 'no' ? 'danger' : 'secondary'}
            leftIcon="flag"
            onClick={() => {
              setHelpfulVote('no');
              toast.info('Got it — feel free to contact Xhare Support below.');
            }}
          >
            Needs more detail
          </Button>
          <Link href="/contact">
            <Button size="sm" variant="ghost">
              Contact Support →
            </Button>
          </Link>
        </div>
      </div>

      {/* Related Articles */}
      {relatedArticles.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-muted">Related guides</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {relatedArticles.map((rel) => (
              <Link
                key={rel.slug}
                href={`/help/${rel.slug}`}
                className="rounded-xl border border-line bg-surface-1 p-4 transition-colors hover:border-primary/40 hover:bg-surface-2"
              >
                <p className="text-sm font-semibold text-fg">{rel.title}</p>
                <p className="mt-1 text-xs text-muted">{rel.summary}</p>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Prev / Next Navigation */}
      <div className="grid gap-3 pt-4 border-t border-line sm:grid-cols-2">
        {prevArticle ? (
          <Link
            href={`/help/${prevArticle.slug}`}
            className="flex items-center gap-2 rounded-xl border border-line bg-surface-1 p-3.5 text-left transition-colors hover:bg-surface-2"
          >
            <Icon name="back" size="sm" className="text-muted shrink-0" />
            <div className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Previous</span>
              <span className="block truncate text-xs font-semibold text-fg">{prevArticle.title}</span>
            </div>
          </Link>
        ) : (
          <div />
        )}
        {nextArticle && (
          <Link
            href={`/help/${nextArticle.slug}`}
            className={cn(
              'flex items-center justify-end gap-2 rounded-xl border border-line bg-surface-1 p-3.5 text-right transition-colors hover:bg-surface-2',
            )}
          >
            <div className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Next</span>
              <span className="block truncate text-xs font-semibold text-fg">{nextArticle.title}</span>
            </div>
            <Icon name="chevronRight" size="sm" className="text-muted shrink-0" />
          </Link>
        )}
      </div>
    </div>
  );
}
