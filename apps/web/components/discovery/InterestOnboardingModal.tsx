'use client';

import { useState } from 'react';
import { Button, Icon, Modal, useToast } from '@xhare/ui';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';
import { cn } from '@/lib/utils';

const STARTER_TOPICS = [
  { slug: 'science', label: 'Science', sub: 'Physics, Biology & Research' },
  { slug: 'astronomy', label: 'Astronomy & Space', sub: 'Stars, Galaxies & Missions' },
  { slug: 'technology', label: 'Technology', sub: 'AI, Hardware & Gadgets' },
  { slug: 'coding', label: 'Coding & Dev', sub: 'Python, Web & Apps' },
  { slug: 'movies', label: 'Movies & Cinema', sub: 'Films, Reviews & Sinhala Cinema' },
  { slug: 'photography', label: 'Photography', sub: 'Astrophotography, Travel & Portraits' },
  { slug: 'crafts', label: 'Crafts & DIY', sub: 'Woodworking, Crochet & Handmade' },
  { slug: 'travel', label: 'Travel & Nature', sub: 'Sri Lanka, Hiking & Wildlife' },
  { slug: 'education', label: 'Education', sub: 'Courses, Languages & Skills' },
  { slug: 'business', label: 'Business', sub: 'Startups, E-Commerce & Finance' },
  { slug: 'lifestyle', label: 'Music & Lifestyle', sub: 'Food, Books, Music & Hobbies' },
  { slug: 'gaming', label: 'Gaming', sub: 'PC, Console, Esports & Game Dev' },
  { slug: 'sports-wellness', label: 'Sports & Wellness', sub: 'Cricket, Fitness & Yoga' },
  { slug: 'society-culture', label: 'History & Culture', sub: 'Archaeology, Philosophy & World' },
];

interface InterestOnboardingModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (selected: string[]) => void;
  initialSelected?: string[];
}

/**
 * Optional, skippable visual interest picker for cold-start personalization.
 */
export function InterestOnboardingModal({
  open,
  onClose,
  onSaved,
  initialSelected = [],
}: InterestOnboardingModalProps) {
  const toast = useToast();
  const accessToken = useAuth((s) => s.accessToken);
  const ensureAccessToken = useAuth((s) => s.ensureAccessToken);

  const [selected, setSelected] = useState<string[]>(initialSelected);
  const [saving, setSaving] = useState(false);

  const toggle = (slug: string) => {
    setSelected((prev) => (prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]));
  };

  const handleSave = async (skipped = false) => {
    setSaving(true);
    try {
      const token = accessToken || (await ensureAccessToken());
      if (token) {
        await fetch(`${getApiBase()}/recommendations/preferences`, {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(
            skipped
              ? { onboardingSkipped: true }
              : { selectedTopicSlugs: selected, onboardingCompleted: true },
          ),
        });
      }
      if (!skipped) {
        toast.success('Your XHARE discovery feed is personalized!');
        onSaved?.(selected);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => void handleSave(true)}
      title="Personalize your XHARE feed"
      description="Pick a few topics you enjoy — optional, changeable anytime, and you can skip straight to exploring."
      size="lg"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => void handleSave(true)}>
            Skip for now
          </Button>
          <Button
            variant="primary"
            loading={saving}
            disabled={selected.length === 0}
            onClick={() => void handleSave(false)}
          >
            Save {selected.length > 0 ? `(${selected.length})` : ''} interests
          </Button>
        </div>
      }
    >
      <div className="grid gap-2.5 sm:grid-cols-2">
        {STARTER_TOPICS.map((t) => {
          const active = selected.includes(t.slug);
          return (
            <button
              key={t.slug}
              type="button"
              onClick={() => toggle(t.slug)}
              className={cn(
                'flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all',
                active
                  ? 'border-primary bg-primary/12 text-fg shadow-sm'
                  : 'border-line bg-surface-2/50 text-fg hover:border-fg/30',
              )}
            >
              <div className="min-w-0">
                <p className="text-sm font-bold">{t.label}</p>
                <p className="truncate text-xs text-muted">{t.sub}</p>
              </div>
              <span
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs',
                  active
                    ? 'border-primary bg-primary text-white'
                    : 'border-line bg-surface-1 text-transparent',
                )}
              >
                <Icon name="check" size={12} />
              </span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
