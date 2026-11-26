'use client';

import { useId } from 'react';
import type { KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '../cn';
import { Icon } from '../icons';
import type { IconName } from '../icons';

export interface TabItem {
  id: string;
  label: string;
  icon?: IconName;
}

export interface TabsProps {
  tabs: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  /** `underline` draws a sliding underline; `segmented` draws a sliding pill. */
  variant?: 'underline' | 'segmented';
  className?: string;
}

/**
 * Tab bar with a Framer Motion sliding indicator for the active tab.
 * Keyboard-accessible (arrow-key navigation) and reduced-motion aware.
 */
export function Tabs({ tabs, activeId, onChange, variant = 'underline', className }: TabsProps) {
  const indicatorId = useId();
  const reduced = useReducedMotion();

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const next = (index + delta + tabs.length) % tabs.length;
    onChange((tabs[next] as TabItem).id);
  };

  if (variant === 'segmented') {
    return (
      <div
        role="tablist"
        className={cn('inline-flex items-center gap-1 rounded-full bg-surface-2 p-1 overflow-x-auto no-scrollbar max-w-full', className)}
      >
        {tabs.map((tab, index) => {
          const active = tab.id === activeId;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                'relative flex items-center shrink-0 whitespace-nowrap gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                active ? 'text-fg' : 'text-muted hover:text-fg',
              )}
            >
              {active && (
                <motion.span
                  layoutId={indicatorId}
                  className="absolute inset-0 rounded-full bg-surface-1 shadow"
                  transition={reduced ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
                />
              )}
              {tab.icon && <Icon name={tab.icon} size="sm" />}
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div role="tablist" className={cn('flex items-center gap-4 border-b border-line overflow-x-auto no-scrollbar max-w-full', className)}>
      {tabs.map((tab, index) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              'relative flex items-center shrink-0 whitespace-nowrap gap-1.5 px-1 pb-2 text-sm font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
              active ? 'text-fg' : 'text-muted hover:text-fg',
            )}
          >
            {tab.icon && <Icon name={tab.icon} size="sm" />}
            {tab.label}
            {active && (
              <motion.span
                layoutId={indicatorId}
                className="absolute inset-x-0 -bottom-px h-0.5 bg-primary"
                transition={reduced ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
