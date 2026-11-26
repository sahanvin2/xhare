'use client';

export interface PayhereCallbacks {
  onCompleted: (orderId: string) => void | Promise<void>;
  onDismissed?: () => void;
  onError?: (error: string) => void;
}

export interface PayhereGlobal {
  onCompleted: (orderId: string) => void;
  onDismissed: () => void;
  onError: (error: string) => void;
  startPayment: (payment: Record<string, unknown>) => void;
}

declare global {
  interface Window {
    payhere?: PayhereGlobal;
  }
}

export const PAYHERE_SANDBOX_CARDS = [
  { brand: 'Visa', number: '4916217501611292', note: 'Any future expiry · any 3-digit CVV' },
  { brand: 'Mastercard', number: '5307732125531191', note: 'Any future expiry · any 3-digit CVV' },
  { brand: 'Amex', number: '346781005510225', note: 'Any future expiry · any 4-digit CVV' },
] as const;

export function getNormalizedApiBase(): string {
  const raw = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001').replace(/\/+$/, '');
  return raw.endsWith('/api/v1') ? raw : `${raw}/api/v1`;
}

/**
 * Ensures `https://www.payhere.lk/lib/payhere.js` is loaded before invoking the popup.
 */
export function ensurePayhereScript(): Promise<PayhereGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('PayHere popup only runs in browser environments.'));
  }
  if (window.payhere && typeof window.payhere.startPayment === 'function') {
    return Promise.resolve(window.payhere);
  }

  return new Promise<PayhereGlobal>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src*="payhere.lk/lib/payhere.js"]');
    if (existing) {
      const waitForGlobal = (attempts = 0) => {
        if (window.payhere && typeof window.payhere.startPayment === 'function') {
          resolve(window.payhere);
        } else if (attempts < 40) {
          window.setTimeout(() => waitForGlobal(attempts + 1), 150);
        } else {
          reject(new Error('PayHere SDK loaded but window.payhere did not initialize.'));
        }
      };
      waitForGlobal();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://www.payhere.lk/lib/payhere.js';
    script.async = true;
    script.onload = () => {
      if (window.payhere && typeof window.payhere.startPayment === 'function') {
        resolve(window.payhere);
      } else {
        reject(new Error('PayHere SDK script loaded without window.payhere.'));
      }
    };
    script.onerror = () => reject(new Error('Failed to load PayHere checkout script.'));
    document.head.appendChild(script);
  });
}

/**
 * Registers `onCompleted`, `onDismissed`, and `onError` handlers and opens the
 * official PayHere popup modal (`payhere.startPayment(payment)`).
 */
export async function launchPayherePopup(
  payment: Record<string, unknown>,
  callbacks: PayhereCallbacks,
): Promise<void> {
  const sdk = await ensurePayhereScript();
  sdk.onCompleted = (orderId: string) => {
    void callbacks.onCompleted(orderId);
  };
  sdk.onDismissed = () => {
    callbacks.onDismissed?.();
  };
  sdk.onError = (error: string) => {
    callbacks.onError?.(error);
  };
  sdk.startPayment(payment);
}
