'use client';

import { useEffect, useState } from 'react';

const SPLASH_KEY = 'xhare_boot_splashed_v2';

/**
 * Clean ultra-fast XHARE boot splash displaying the real black dissolving X
 * mark on a pure white canvas (~480ms, once per tab session, non-blocking).
 */
export function XhareSplash() {
  const [phase, setPhase] = useState<'idle' | 'show' | 'fade' | 'done'>('idle');

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(SPLASH_KEY)) {
        setPhase('done');
        return;
      }
      window.sessionStorage.setItem(SPLASH_KEY, '1');
    } catch {}

    setPhase('show');
    const fadeTimer = window.setTimeout(() => setPhase('fade'), 340);
    const doneTimer = window.setTimeout(() => setPhase('done'), 540);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === 'idle' || phase === 'done') return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[9999] flex items-center justify-center bg-white transition-opacity duration-200 ease-out"
      style={{ opacity: phase === 'fade' ? 0 : 1 }}
    >
      <img
        src="/images/logo.png"
        alt=""
        width={168}
        height={168}
        className="h-[168px] w-[168px] object-contain transition-transform duration-300 ease-out"
        style={{ transform: phase === 'fade' ? 'scale(1.03)' : 'scale(1)' }}
      />
    </div>
  );
}
