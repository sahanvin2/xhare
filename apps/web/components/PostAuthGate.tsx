'use client';

import Link from 'next/link';
import { Icon } from '@xhare/ui';

import { RichArticleContent } from '@/components/discovery/RichArticleContent';
import { cn } from '@/lib/utils';

interface PostAuthGateProps {
  postId: string;
  teaser?: string | null;
  from?: string | null;
  className?: string;
}

export function PostAuthGate({ postId, teaser, from, className }: PostAuthGateProps) {
  const nextHref = `/posts/${encodeURIComponent(postId)}${
    from ? `?from=${encodeURIComponent(from)}` : ''
  }`;
  const loginHref = `/login?next=${encodeURIComponent(nextHref)}`;

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border border-line bg-gradient-to-b from-surface-1 via-surface-1 to-surface-2/80 p-5 sm:p-6',
        className,
      )}
    >
      {teaser ? (
        <div className="relative max-h-56 overflow-hidden">
          <RichArticleContent
            body={teaser}
            targetType="POST"
            targetId={postId}
            surface="auth_gate"
            className="text-[16px] leading-[1.8] text-fg/80"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-surface-1 to-transparent" />
        </div>
      ) : null}

      <div className="relative mt-4 flex flex-col items-start gap-3 border-t border-line/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
            <Icon name="lock" size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-fg">Sign in to read the full article</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">
              This is a long-form article. Log in to read the entire post and access its attachments.
            </p>
          </div>
        </div>

        <Link
          href={loginHref}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-primary/20 transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Icon name="lock" size={14} />
          Sign in to continue
        </Link>
      </div>
    </div>
  );
}
