'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';

import { forgotPasswordSchema } from '@xhare/config';
import { Button, EmptyState, FormField, Icon, controlClass, useToast } from '@xhare/ui';

import { AuthShell } from '@/components/AuthShell';
import { getApiBase } from '@/lib/api-base';

/**
 * Real password reset request wired to `POST /api/v1/auth/forgot-password`.
 */
export default function ForgotPasswordPage() {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const clean = email.trim().toLowerCase();
    const parsed = forgotPasswordSchema.safeParse({ email: clean });
    if (!parsed.success) {
      setError(parsed.error.flatten().fieldErrors.email?.[0] || 'Enter a valid email address.');
      return;
    }
    setError(undefined);
    setSubmitting(true);
    try {
      const res = await fetch(`${getApiBase()}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: clean }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = json?.detail || json?.error?.detail || json?.message || 'Unable to send reset link. Please try again.';
        setError(msg);
        toast.error(msg);
        return;
      }
      setEmail(clean);
      setSubmitted(true);
    } catch {
      const msg = 'Network error reaching the server. Please try again.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <AuthShell title="Check your email">
        <EmptyState
          icon="inbox"
          title="Reset link sent"
          description={`If an account matches ${email}, we sent a password reset link. It expires in 1 hour.`}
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
      subtitle="Enter your email and we will send you a secure reset link."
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
        <Button type="submit" fullWidth loading={submitting}>
          Send reset link
        </Button>
      </form>
      <p className="mt-4 flex items-start gap-2 text-xs text-muted">
        <Icon name="info" size="sm" className="mt-0.5 shrink-0" />
        Reset links are single-use and valid for 1 hour. Check your spam folder if you don&apos;t see it.
      </p>
    </AuthShell>
  );
}
