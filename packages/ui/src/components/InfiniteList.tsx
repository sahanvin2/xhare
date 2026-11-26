'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode, UIEvent } from 'react';
import { cn } from '../cn';

export interface InfiniteListProps<T> {
  items: T[];
  renderItem: (item: T, index: number) => ReactNode;
  loadMore: () => void;
  hasMore: boolean;
  loading?: boolean;
  keyExtractor?: (item: T, index: number) => string | number;
  /** Approximate item height in px (used for windowing). */
  estimateSize?: number;
  /** Extra rows rendered above/below the viewport. */
  overscan?: number;
  className?: string;
  itemClassName?: string;
  /** Node rendered at the bottom while loading more. */
  loader?: ReactNode;
}

/**
 * Generic virtualized infinite list. Only renders items near the viewport
 * (windowed by `estimateSize`) and calls `loadMore` when a bottom sentinel
 * scrolls into view via IntersectionObserver.
 */
export function InfiniteList<T>({
  items,
  renderItem,
  loadMore,
  hasMore,
  loading = false,
  keyExtractor,
  estimateSize = 200,
  overscan = 3,
  className,
  itemClassName,
  loader,
}: InfiniteListProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setViewport(el.clientHeight);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = containerRef.current;
    if (!sentinel) return;

    if (typeof IntersectionObserver === 'undefined') {
      if (hasMore && !loading) loadMore();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && !loading) {
          loadMore();
        }
      },
      { root, rootMargin: '600px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading, loadMore]);

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    setScrollTop(event.currentTarget.scrollTop);
  };

  const totalHeight = items.length * estimateSize;
  const start = Math.max(0, Math.floor(scrollTop / estimateSize) - overscan);
  const end = Math.min(items.length, Math.ceil((scrollTop + viewport) / estimateSize) + overscan);
  const visibleItems = items.slice(start, end);

  return (
    <div ref={containerRef} onScroll={handleScroll} className={cn('relative overflow-y-auto', className)}>
      <div style={{ height: totalHeight, position: 'relative' }}>
        <div style={{ position: 'absolute', top: start * estimateSize, left: 0, right: 0 }}>
          {visibleItems.map((item, index) => {
            const absoluteIndex = start + index;
            return (
              <div key={keyExtractor?.(item, absoluteIndex) ?? absoluteIndex} className={itemClassName}>
                {renderItem(item, absoluteIndex)}
              </div>
            );
          })}
        </div>
      </div>
      <div ref={sentinelRef} aria-hidden="true">
        {loading && (loader ?? <DefaultLoader />)}
      </div>
    </div>
  );
}

function DefaultLoader() {
  return (
    <div className="flex items-center justify-center py-4 text-sm text-muted">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-primary" />
    </div>
  );
}