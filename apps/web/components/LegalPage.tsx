import type { ReactNode } from 'react';

import { Icon } from '@xhare/ui';

import { cn } from '@/lib/utils';

export interface LegalTocItem {
  id: string;
  label: string;
}

export interface LegalVersionRecord {
  version: string;
  date: string;
  notes: string;
}

interface LegalPageProps {
  title: string;
  /** Plain-language summary rendered in a highlighted callout. */
  summary: string;
  /** Human-readable last-updated date. */
  lastUpdated: string;
  /** Semantic document version. */
  version: string;
  toc: LegalTocItem[];
  versions: LegalVersionRecord[];
  children: ReactNode;
}

/**
 * Shared chrome for every legal document: a sticky "last updated" badge, the
 * [REVIEW WITH COUNSEL] banner, a plain-language summary, a linked table of
 * contents, the document body, a version history, and an effective-date footer.
 */
export function LegalPage({
  title,
  summary,
  lastUpdated,
  version,
  toc,
  versions,
  children,
}: LegalPageProps) {
  return (
    <article className="mx-auto w-full max-w-3xl px-4 py-6 md:px-0">
      <div className="sticky top-[68px] z-10 -mx-4 mb-6 flex flex-wrap items-center gap-2 border-b border-line bg-bg/95 px-4 py-2 backdrop-blur md:-mx-0 md:rounded-lg md:border">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-fg">
          <Icon name="clock" size="sm" />
          Last updated {lastUpdated}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">
          Version {version}
        </span>
      </div>

      <div className="mb-6 flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4">
        <Icon name="warning" size="lg" className="mt-0.5 shrink-0 text-warning" />
        <p className="text-sm text-fg">
          <strong className="font-semibold text-warning">[REVIEW WITH COUNSEL]</strong> This document is a
          first draft provided for internal planning and has not been approved by legal counsel. Do not rely on
          it as final policy.
        </p>
      </div>

      <h1 className="text-3xl font-bold text-fg">{title}</h1>

      <div className="mt-4 rounded-lg border border-line bg-surface-1 p-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-accent">
          <Icon name="info" size="sm" />
          Plain-language summary
        </h2>
        <p className="mt-2 text-sm leading-6 text-fg">{summary}</p>
      </div>

      <nav aria-label="Table of contents" className="mt-6">
        <h2 className="mb-2 text-sm font-semibold text-muted">Contents</h2>
        <ol className="grid gap-1 sm:grid-cols-2">
          {toc.map((item, index) => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                className="flex items-baseline gap-2 rounded px-2 py-1.5 text-sm text-fg transition-colors hover:bg-surface-2 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className="text-xs tabular-nums text-muted">{index + 1}.</span>
                {item.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mt-8 space-y-8">{children}</div>

      <section className="mt-10 border-t border-line pt-6">
        <h2 className="text-lg font-semibold text-fg">Version history</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-muted">
                <th className="py-2 pr-4 font-medium">Version</th>
                <th className="py-2 pr-4 font-medium">Effective date</th>
                <th className="py-2 font-medium">Summary of changes</th>
              </tr>
            </thead>
            <tbody>
              {versions.map((record) => (
                <tr key={record.version} className="border-b border-line align-top">
                  <td className="py-2 pr-4 text-fg">{record.version}</td>
                  <td className="py-2 pr-4 text-fg">{record.date}</td>
                  <td className="py-2 text-muted">{record.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="mt-8 border-t border-line pt-4 text-xs text-muted">
        Effective date: {lastUpdated}. Version {version}.
      </footer>
    </article>
  );
}

interface LegalSectionProps {
  id: string;
  title: string;
  children: ReactNode;
}

/**
 * A numbered section within a legal document. The `id` anchors the table of
 * contents link.
 */
export function LegalSection({ id, title, children }: LegalSectionProps) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-xl font-semibold text-fg">{title}</h2>
      <div className="mt-3 space-y-3 text-sm leading-7 text-fg">{children}</div>
    </section>
  );
}

interface LegalSubSectionProps {
  id: string;
  title: string;
  children: ReactNode;
  className?: string;
}

/**
 * A sub-heading within a {@link LegalSection}.
 */
export function LegalSubSection({ id, title, children, className }: LegalSubSectionProps) {
  return (
    <div id={id} className={cn('scroll-mt-24', className)}>
      <h3 className="text-base font-semibold text-fg">{title}</h3>
      <div className="mt-2 space-y-2 text-sm leading-7 text-muted">{children}</div>
    </div>
  );
}