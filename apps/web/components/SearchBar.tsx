'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { HashtagChip, Icon, SoundChip, UserRow, useOnClickOutside } from '@xhare/ui';

import { hashtags } from '@/lib/mock/data';
import { search } from '@/lib/mock/db';
import { cn } from '@/lib/utils';

const RECENT_KEY = 'xhare-recent-searches';

interface SearchBarProps {
  className?: string;
  compact?: boolean;
}

/**
 * Search input with a suggestions dropdown (trending hashtags when empty;
 * users, sounds, and hashtags when typing). Submitting navigates to `/search?q=`.
 */
export function SearchBar({ className, compact = false }: SearchBarProps) {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useOnClickOutside(ref, () => setOpen(false), open);

  const results = search(value);
  const trending = hashtags.filter((tag) => tag.isTrending);

  const submit = (raw: string) => {
    const term = raw.trim();
    if (!term) return;
    setOpen(false);
    try {
      const previous = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as string[];
      const next = [term, ...previous.filter((item) => item !== term)].slice(0, 6);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failures; search still proceeds.
    }
    router.push(`/search?q=${encodeURIComponent(term)}`);
  };

  const empty = results.videos.length === 0 && results.users.length === 0 &&
    results.sounds.length === 0 && results.hashtags.length === 0;

  return (
    <div ref={ref} className={cn('relative w-full max-w-xl', className)}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(value);
        }}
        className={cn(
          'flex items-center gap-2 rounded-full bg-surface-2',
          compact ? 'h-9 px-3' : 'h-10 px-4',
        )}
      >
        <Icon name="search" size="sm" className="shrink-0 text-muted" />
        <input
          id="global-search"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder={compact ? 'Search' : 'Search accounts, videos, sounds'}
          aria-label="Search"
          className="w-full min-w-0 bg-transparent text-sm text-fg placeholder:text-muted focus:outline-none"
        />
        {value.length > 0 && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setValue('')}
            className="text-muted transition-colors hover:text-fg"
          >
            <Icon name="close" size="sm" />
          </button>
        )}
      </form>

      {open && (
        <div
          className={cn(
            'absolute top-11 z-[70] max-h-[70vh] overflow-y-auto rounded-xl border border-line bg-bg p-2 shadow-2xl',
            compact ? 'left-0 w-[300px]' : 'inset-x-0',
          )}
        >
          {value.trim().length === 0 ? (
            <div>
              {trending.length > 0 && (
                <>
                  <p className="px-2 py-1 text-xs font-semibold text-muted">Trending</p>
                  <div className="flex flex-wrap gap-1.5 p-2">
                    {trending.map((tag) => (
                      <HashtagChip
                        key={tag.id}
                        tag={tag.name}
                        size="sm"
                        onClick={() => {
                          setOpen(false);
                          router.push(`/tag/${tag.slug}`);
                        }}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : empty ? (
            <p className="px-2 py-4 text-center text-sm text-muted">No results for “{value}”</p>
          ) : (
            <div>
              {results.users.length > 0 && (
                <p className="px-2 py-1 text-xs font-semibold text-muted">Accounts</p>
              )}
              {results.users.slice(0, 4).map((user) => (
                <UserRow
                  key={user.id}
                  name={user.displayName}
                  username={user.username}
                  avatar={user.avatarUrl}
                  verified={user.verified}
                  action={<Icon name="chevronRight" size="sm" className="text-muted" />}
                  onClick={() => {
                    setOpen(false);
                    router.push(`/@${user.username}`);
                  }}
                />
              ))}

              {results.sounds.length > 0 && (
                <p className="px-2 py-1 text-xs font-semibold text-muted">Sounds</p>
              )}
              {results.sounds.slice(0, 4).map((sound) => (
                <SoundChip
                  key={sound.id}
                  title={sound.title}
                  artist={sound.artist}
                  onClick={() => {
                    setOpen(false);
                    router.push(`/sound/${sound.id}`);
                  }}
                />
              ))}

              {results.hashtags.length > 0 && (
                <p className="px-2 py-1 text-xs font-semibold text-muted">Hashtags</p>
              )}
              <div className="flex flex-wrap gap-1.5 p-2">
                {results.hashtags.slice(0, 6).map((tag) => (
                  <HashtagChip
                    key={tag.id}
                    tag={tag.name}
                    count={tag.videoCount}
                    size="sm"
                    onClick={() => {
                      setOpen(false);
                      router.push(`/tag/${tag.slug}`);
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}