import type { ReactNode } from 'react';

import { Logo } from './Logo';

interface AuthShellProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Narrows the card further (e.g. OTP screens). */
  narrow?: boolean;
}

/**
 * Centered authentication card shared by the login, signup, password reset,
 * email verification, and 2FA screens. Renders the Xhare logo above a surface
 * card and an optional footer under it.
 */
export function AuthShell({ title, subtitle, children, footer, narrow }: AuthShellProps) {
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-60px)] w-full flex-col justify-center px-4 py-8">
      <div className="mb-6 flex justify-center">
        <Logo size={40} showIcon={true} />
      </div>
      <div
        className={`mx-auto w-full rounded-3xl border border-line bg-surface-1 p-6 sm:p-8 shadow-xl ${
          narrow ? 'max-w-[380px]' : 'max-w-[440px]'
        }`}
      >
        <h1 className="text-2xl font-bold text-fg">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>
      {footer && <div className="mx-auto mt-5 max-w-[440px] text-center text-sm text-muted">{footer}</div>}
    </div>
  );
}