'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';

import { forgotPasswordSchema } from '@xhare/config';
import { Button, EmptyState, FormField, Icon, controlClass } from '@xhare/ui';

import { AuthShell } from '@/components/AuthShell';

/**
 * Password reset request. On success (mock) the form is replaced with a
 * confirmation state instructing the user to check their email.
 */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.flatten().fieldErrors.email?.[0]);
      return;
    }
    setError(undefined);
    setSubmitted(true);
  };

  if (submitted) {
    return (
      <AuthShell title="Check your email">
        <EmptyState
          icon="inbox"
          title="Reset link sent"
          description={`We emailed a password reset link to ${email}. It expires in 30 minutes.`}
          action={
            <Link
              href="/login"
              className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-white transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Back to login
            </Link>
          }
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email and we will send you a reset link."
      footer={
        <>
          Remembered it?{' '}
          <Link href="/login" className="font-semibold text-accent hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <FormField label="Email" htmlFor="forgot-email" required error={error}>
          <input
            id="forgot-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'forgot-email-error' : undefined}
            className={controlClass}
          />
        </FormField>
        <Button type="submit" fullWidth>
          Send reset link
        </Button>
      </form>
      <p className="mt-4 flex items-start gap-2 text-xs text-muted">
        <Icon name="info" size="sm" className="mt-0.5 shrink-0" />
        For your protection, we only send reset links to the verified email on file.
      </p>
    </AuthShell>
  );
}