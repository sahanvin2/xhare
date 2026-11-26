import type { Metadata } from 'next';
import Link from 'next/link';

import { Button, EmptyState, Icon } from '@xhare/ui';

import { HelpArticleClient } from '@/components/HelpArticleClient';
import { PageShell } from '@/components/PageShell';
import { findHelpArticle, helpArticles } from '@/lib/mock/help';

interface Props {
  params: { article: string };
}

export function generateMetadata({ params }: Props): Metadata {
  const article = findHelpArticle(params.article);
  return { title: article ? `${article.title} · Xhare Help` : 'Help Center · Xhare' };
}

/**
 * Single interactive help article with working TOC anchor navigation,
 * direct Xhare deep links, helpfulness voting, and related guides.
 */
export default function HelpArticlePage({ params }: Props) {
  const article = findHelpArticle(params.article);
  if (!article) {
    return (
      <PageShell className="max-w-[780px] pb-16">
        <EmptyState
          icon="help"
          title="Help guide not found"
          description="We could not find an exact guide for that URL — browse our complete Help Center or reach out directly to support."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href="/help">
                <Button leftIcon="back">Back to Help Center</Button>
              </Link>
              <Link href="/contact">
                <Button variant="secondary" leftIcon="messages">Contact Support</Button>
              </Link>
            </div>
          }
        />
      </PageShell>
    );
  }

  const idx = helpArticles.findIndex((a) => a.slug === article.slug);
  const prevArticle = idx > 0 ? helpArticles[idx - 1] : undefined;
  const nextArticle = idx >= 0 && idx < helpArticles.length - 1 ? helpArticles[idx + 1] : undefined;
  const relatedArticles = helpArticles
    .filter((a) => a.slug !== article.slug && (a.category === article.category || a.category === 'Getting started'))
    .slice(0, 4);

  return (
    <PageShell className="max-w-[780px] pb-16">
      <Link
        href="/help"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
      >
        <Icon name="back" size="sm" />
        Back to Help Center
      </Link>

      <h1 className="mt-4 text-3xl font-bold text-fg">{article.title}</h1>
      <p className="mt-2 text-sm text-muted">
        {article.category} · Updated {article.updatedAt}
      </p>

      <div className="mt-6">
        <HelpArticleClient
          article={article}
          prevArticle={prevArticle}
          nextArticle={nextArticle}
          relatedArticles={relatedArticles}
        />
      </div>
    </PageShell>
  );
}
