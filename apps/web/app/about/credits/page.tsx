import type { Metadata } from 'next';

import { PageShell } from '@/components/PageShell';

export const metadata: Metadata = { title: 'Credits' };

/**
 * Credits and attributions page. Includes the required Flaticon icon
 * attribution and placeholder-media attribution.
 */
export default function CreditsPage() {
  return (
    <PageShell className="max-w-[720px]">
      <h1 className="text-3xl font-bold text-fg">Credits</h1>
      <p className="mt-2 text-sm text-muted">
        Xhare is built on the work of many creators and open-source contributors.
      </p>

      <div className="mt-6 space-y-4">
        <section className="rounded-lg border border-line bg-surface-1 p-4">
          <h2 className="text-sm font-semibold text-fg">Icons</h2>
          <p className="mt-2 text-sm leading-6 text-fg">
            Icons by{' '}
            <a className="text-accent underline" href="https://www.flaticon.com" target="_blank" rel="noreferrer">
              Flaticon
            </a>{' '}
            (flaticon.com), used under the Flaticon UIcons license.
          </p>
        </section>

        <section className="rounded-lg border border-line bg-surface-1 p-4">
          <h2 className="text-sm font-semibold text-fg">Placeholder media</h2>
          <p className="mt-2 text-sm leading-6 text-fg">
            Demo imagery is provided by{' '}
            <a className="text-accent underline" href="https://picsum.photos" target="_blank" rel="noreferrer">
              Lorem Picsum
            </a>{' '}
            and avatars by{' '}
            <a className="text-accent underline" href="https://pravatar.cc" target="_blank" rel="noreferrer">
              Pravatar
            </a>
            . Sample video clips are from the Google sample media bucket. These are placeholders used for
            development and are replaced with licensed media in production.
          </p>
        </section>

        <section className="rounded-lg border border-line bg-surface-1 p-4">
          <h2 className="text-sm font-semibold text-fg">Fonts</h2>
          <p className="mt-2 text-sm leading-6 text-fg">
            UI text is set in Inter, distributed under the SIL Open Font License.
          </p>
        </section>
      </div>
    </PageShell>
  );
}