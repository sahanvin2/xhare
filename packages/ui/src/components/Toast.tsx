'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '../cn';
import { Icon } from '../icons';
import type { IconName } from '../icons';

export type ToastVariant = 'success' | 'error' | 'info' | 'warning';
export type ToastPosition = 'top-center' | 'bottom-center';

export interface ToastOptions {
  title?: string;
  /** Auto-dismiss delay in ms. Pass 0 to keep the toast until dismissed. */
  duration?: number;
}

interface ToastRecord {
  id: number;
  message: ReactNode;
  title?: string;
  variant: ToastVariant;
  duration: number;
}

interface ToastContextValue {
  toast: (message: ReactNode, options?: ToastOptions & { variant?: ToastVariant }) => number;
  success: (message: ReactNode, options?: ToastOptions) => number;
  error: (message: ReactNode, options?: ToastOptions) => number;
  info: (message: ReactNode, options?: ToastOptions) => number;
  warning: (message: ReactNode, options?: ToastOptions) => number;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const variantConfig: Record<ToastVariant, { icon: IconName; className: string }> = {
  success: { icon: 'check', className: 'text-success' },
  error: { icon: 'warning', className: 'text-danger' },
  info: { icon: 'info', className: 'text-accent' },
  warning: { icon: 'warning', className: 'text-warning' },
};

export interface ToastProviderProps {
  children: ReactNode;
  position?: ToastPosition;
}

/**
 * Mounts a toast viewport and exposes `useToast`. Wrap your app once with
 * `<ToastProvider>`; components then call `useToast()` to push notifications.
 */
export function ToastProvider({ children, position = 'top-center' }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const idRef = useRef(0);
  const reduced = useReducedMotion();

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (message: ReactNode, options: ToastOptions & { variant?: ToastVariant } = {}) => {
      const id = ++idRef.current;
      const { variant = 'info', title, duration = 2800 } = options;
      const messageKey = typeof message === 'string' ? message : null;
      setToasts((prev) => {
        const deduped = messageKey
          ? prev.filter((item) => item.message !== messageKey)
          : prev;
        return [...deduped.slice(-1), { id, message, title, variant, duration }];
      });
      if (duration > 0) {
        window.setTimeout(() => dismiss(id), duration);
      }
      return id;
    },
    [dismiss],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      toast: (message, options) => push(message, options),
      success: (message, options) => push(message, { ...options, variant: 'success' }),
      error: (message, options) => push(message, { ...options, variant: 'error' }),
      info: (message, options) => push(message, { ...options, variant: 'info' }),
      warning: (message, options) => push(message, { ...options, variant: 'warning' }),
      dismiss,
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className={cn(
          'pointer-events-none fixed inset-x-0 z-[300] flex flex-col items-center gap-2 px-4',
          position === 'bottom-center'
            ? 'bottom-24 sm:bottom-6 pb-safe'
            : 'bottom-24 md:bottom-auto md:top-20 pb-safe md:pb-0 md:pt-safe',
        )}
      >
        <AnimatePresence>
          {toasts.map((toast) => {
            const config = variantConfig[toast.variant];
            return (
              <motion.div
                key={toast.id}
                layout={!reduced}
                role="status"
                className={cn(
                  'pointer-events-auto flex w-auto max-w-md items-center gap-2.5 rounded-full border border-line bg-surface-1/95 px-4 py-2 text-xs font-medium shadow-2xl backdrop-blur-xl',
                )}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: -16, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.95 }}
                transition={{ duration: reduced ? 0 : 0.2, ease: 'easeOut' }}
              >
                <Icon name={config.icon} size="sm" className={cn('shrink-0', config.className)} />
                <div className="min-w-0">
                  {toast.title && (
                    <span className="font-bold text-fg mr-1">{toast.title}:</span>
                  )}
                  <span className="text-fg">{toast.message}</span>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismiss(toast.id)}
                  className="ml-1 rounded-full p-0.5 text-muted transition-colors hover:text-fg focus-visible:outline-none"
                >
                  <Icon name="close" size={12} />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

/**
 * Hook to push and dismiss toasts. Must be used inside `ToastProvider`.
 */
export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a <ToastProvider>.');
  }
  return context;
}