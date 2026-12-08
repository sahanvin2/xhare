'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@xhare/ui';
import { trackAdRecall, type AdRecallResponse, type ServedAd } from '@/lib/ads';

interface BrandRecallPromptProps {
  ad: ServedAd;
  onDismiss: () => void;
  className?: string;
}

/**
 * Unobtrusive 1-tap blind aided Brand Recall micro-survey displayed immediately after an ad ends.
 * Presents the real advertiser shuffled among two neutral distractors plus "Not sure", strictly tied
 * 1:1 to the verified server impression token. Auto-dismisses after 20 seconds if ignored.
 */
export function BrandRecallPrompt({ ad, onDismiss, className = '' }: BrandRecallPromptProps) {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<AdRecallResponse | null>(null);

  useEffect(() => {
    const ms = submitted ? 2800 : 20000;
    const timer = window.setTimeout(onDismiss, ms);
    return () => window.clearTimeout(timer);
  }, [submitted, onDismiss]);

  const options = ad.recallOptions?.length ? ad.recallOptions : [];
  if (!ad.recallEnabled || !options.length) return null;

  const choose = async (value: AdRecallResponse) => {
    if (submitting || submitted) return;
    setSubmitting(true);
    await trackAdRecall(ad.impressionId, value);
    setSubmitted(value);
    setSubmitting(false);
  };

  return (
    <div
      role="region"
      aria-label="Quick brand recall check"
      className={`mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface-1/95 px-4 py-3 shadow-sm ${className}`}
    >
      {submitted ? (
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-500">
          <Icon name="check" size={14} />
          <span>
            Thanks! Brand recall response recorded
            {ad.preview ? ' (preview mode — not billed)' : ' · Helps keep XHARE free'}.
          </span>
        </div>
      ) : (
        <>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent">
                Brand Recall
              </span>
              {ad.preview && (
                <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-500">
                  Preview
                </span>
              )}
            </div>
            <p className="mt-1 text-xs font-semibold text-fg">
              Quick check: Which brand appeared in the ad you just saw?
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {options.map((opt) => (
              <button
                key={opt.label}
                type="button"
                disabled={submitting}
                onClick={() => void choose(opt.value)}
                className="rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg transition hover:border-primary hover:bg-primary/10 hover:text-primary disabled:opacity-50"
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              disabled={submitting}
              onClick={() => void choose('UNSURE')}
              className="rounded-full border border-line/70 px-3 py-1.5 text-xs font-medium text-muted transition hover:text-fg disabled:opacity-50"
            >
              Not sure
            </button>
            <button
              type="button"
              aria-label="Dismiss survey"
              onClick={onDismiss}
              className="ml-1 flex h-7 w-7 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-fg"
            >
              <Icon name="close" size={12} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
