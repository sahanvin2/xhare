'use client';

import { useEffect, useState } from 'react';

import { timeAgo } from '@/lib/utils';

interface TimeAgoProps {
  iso: string;
  className?: string;
}

/**
 * Hydration-safe relative time label: renders a deterministic ISO date during SSR
 * and computes relative `"5h ago"` only after client mount (avoids React #425).
 */
export function TimeAgo({ iso, className }: TimeAgoProps) {
  const [label, setLabel] = useState(() => iso.slice(0, 10));

  useEffect(() => {
    setLabel(timeAgo(iso));
  }, [iso]);

  return (
    <span className={className} suppressHydrationWarning title={iso}>
      {label}
    </span>
  );
}
