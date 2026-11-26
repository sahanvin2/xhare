'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '../cn';
import { useEscapeKey } from '../hooks';
import { Icon } from '../icons';
import type { IconName } from '../icons';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  icon?: IconName;
  description?: string;
  disabled?: boolean;
}

export interface SelectProps<T extends string = string> {
  options: SelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
  id?: string;
  name?: string;
  'aria-label'?: string;
}

/**
 * Curved custom Select dropdown component with smooth animations, checkmark indicator,
 * and high-contrast dark theme styling matching the Xhare aesthetic.
 */
export function Select<T extends string = string>({
  options,
  value,
  onChange,
  placeholder = 'Select an option',
  disabled = false,
  className,
  triggerClassName,
  menuClassName,
  id,
  name,
  'aria-label': ariaLabel,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number; openAbove: boolean }>({
    top: 0,
    left: 0,
    width: 240,
    openAbove: false,
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const reduced = useReducedMotion();

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openAbove = spaceBelow < 220 && rect.top > spaceBelow;
    setCoords({
      top: openAbove ? Math.max(8, rect.top - 8) : Math.min(window.innerHeight - 8, rect.bottom + 8),
      left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 180) - 8)),
      width: rect.width,
      openAbove,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onPointerDown = (ev: PointerEvent) => {
      const target = ev.target as Node | null;
      if (!target) return;
      if (containerRef.current?.contains(target) || portalRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [open, updatePosition]);

  useEscapeKey(() => setOpen(false), open);

  const selectedOption = options.find((opt) => opt.value === value);

  const handleSelect = (option: SelectOption<T>) => {
    if (option.disabled) return;
    onChange(option.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }

      const currentIndex = options.findIndex((opt) => opt.value === value);
      const delta = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      if (delta !== 0) {
        const nextIndex = Math.max(0, Math.min(options.length - 1, currentIndex + delta));
        const nextOption = options[nextIndex];
        if (nextOption && !nextOption.disabled) {
          onChange(nextOption.value);
        }
      }
    }
  };

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      {/* Hidden native select for accessibility & form support */}
      {name && (
        <select
          name={name}
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}
        </select>
      )}

      {/* Curved trigger button */}
      <button
        ref={triggerRef}
        id={selectId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel ?? selectedOption?.label ?? placeholder}
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={cn(
          'flex h-11 w-full items-center justify-between rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-left text-sm text-fg shadow-sm transition-all',
          'hover:border-white/20 hover:bg-surface-3',
          'focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/60',
          open && 'border-primary/50 ring-2 ring-primary/20',
          disabled && 'cursor-not-allowed opacity-50',
          triggerClassName,
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5 truncate">
          {selectedOption?.icon && (
            <Icon name={selectedOption.icon} size="sm" className="text-muted shrink-0" />
          )}
          <span className={cn('truncate font-medium', !selectedOption && 'text-muted')}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>

        <span
          className={cn(
            'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted transition-transform duration-200',
            open && 'rotate-180 text-primary',
          )}
        >
          <Icon name="chevronDown" size="sm" />
        </span>
      </button>

      {/* Portaled floating curved menu (never clipped by modal scroll containers) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={portalRef}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: coords.openAbove ? 6 : -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: coords.openAbove ? 6 : -6, scale: 0.98 }}
                transition={{ duration: 0.15, ease: 'easeOut' }}
                style={{
                  position: 'fixed',
                  left: coords.left,
                  width: coords.width,
                  ...(coords.openAbove
                    ? { bottom: window.innerHeight - coords.top }
                    : { top: coords.top }),
                  zIndex: 9999,
                  backgroundColor: 'var(--menu-bg, #0a0a0a)',
                  color: 'var(--menu-text, #ffffff)',
                  borderColor: 'var(--menu-border, rgba(255,255,255,0.2))',
                }}
                className={cn(
                  'max-h-64 overflow-y-auto overscroll-contain rounded-2xl border p-1.5 shadow-[0_20px_60px_rgba(0,0,0,0.55)]',
                  menuClassName,
                )}
              >
                <ul ref={listRef} role="listbox" aria-labelledby={selectId} className="space-y-0.5">
                  {options.map((option) => {
                    const isSelected = option.value === value;
                    return (
                      <li
                        key={option.value}
                        role="option"
                        aria-selected={isSelected}
                        aria-disabled={option.disabled}
                        onClick={() => handleSelect(option)}
                        className={cn(
                          'group flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors cursor-pointer select-none',
                          option.disabled && 'cursor-not-allowed opacity-40',
                          !option.disabled &&
                            (isSelected
                              ? 'bg-primary text-white font-bold'
                              : 'hover:bg-surface-2'),
                        )}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          {option.icon && (
                            <Icon
                              name={option.icon}
                              size="sm"
                              className={isSelected ? 'text-white' : 'text-muted'}
                            />
                          )}
                          <span className="truncate">{option.label}</span>
                          {option.description && (
                            <span className={cn('text-xs font-normal ml-1', isSelected ? 'text-white/85' : 'text-muted')}>
                              ({option.description})
                            </span>
                          )}
                        </span>

                        {isSelected && (
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white">
                            <Icon name="check" size="sm" />
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
