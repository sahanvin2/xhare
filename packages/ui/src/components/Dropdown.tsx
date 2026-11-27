'use client';

import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '../cn';
import { useEscapeKey, useOnClickOutside } from '../hooks';
import { Icon } from '../icons';
import type { IconName } from '../icons';

export interface DropdownItem {
  /** Stable unique key. */
  key: string;
  label: ReactNode;
  icon?: IconName;
  onSelect?: () => void;
  disabled?: boolean;
  /** Renders the label in the danger color. */
  danger?: boolean;
  /** Draws a separator line above this item. */
  separatorBefore?: boolean;
}

export interface DropdownProps {
  /** Element rendered as the menu trigger. */
  trigger: ReactNode;
  items: DropdownItem[];
  /** Accessible name for the trigger region. */
  label?: string;
  /** Menu alignment relative to the trigger. */
  align?: 'start' | 'end';
  className?: string;
  menuClassName?: string;
  onOpenChange?: (open: boolean) => void;
}

/**
 * Lightweight dropdown menu. Closes on outside click, Escape, or item
 * selection, and focuses the first item when opened.
 */
export function Dropdown({
  trigger,
  items,
  label = 'Menu',
  align = 'end',
  className,
  menuClassName,
  onOpenChange,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useOnClickOutside(containerRef, () => setOpen(false), open);
  useEscapeKey(() => setOpen(false), open);

  const toggle = () => {
    setOpen((prev) => {
      onOpenChange?.(!prev);
      return !prev;
    });
  };

  const handleSelect = (item: DropdownItem) => {
    if (item.disabled) return;
    item.onSelect?.();
    setOpen(false);
    onOpenChange?.(false);
  };

  return (
    <div ref={containerRef} className={cn('relative inline-block', className)}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={toggle}
        className="inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
      >
        {trigger}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={menuRef}
            role="menu"
            aria-label={label}
            style={{
              backgroundColor: 'var(--surface-1, #121218)',
              color: 'var(--fg, #ffffff)',
              borderColor: 'var(--menu-border, rgba(255,255,255,0.18))',
            }}
            className={cn(
              'absolute z-[240] mt-2 min-w-[220px] overflow-hidden rounded-2xl border bg-[#121218] p-1.5 shadow-[0_20px_60px_rgba(0,0,0,0.75)] backdrop-blur-xl',
              align === 'end' ? 'right-0' : 'left-0',
              menuClassName,
            )}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: reduced ? 0 : 0.15, ease: 'easeOut' }}
          >
            {items.map((item) => (
              <div key={item.key}>
                {item.separatorBefore && <div className="my-1 h-px bg-line" />}
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => handleSelect(item)}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition-colors',
                    item.disabled
                      ? 'cursor-not-allowed opacity-50'
                      : item.danger
                        ? 'text-danger hover:bg-danger/10'
                        : 'hover:bg-surface-2',
                  )}
                >
                  {item.icon && <Icon name={item.icon} size="sm" className="shrink-0" />}
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                </button>
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}