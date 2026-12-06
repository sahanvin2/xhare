'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { Button, EmptyState, FormField, controlClass, useToast } from '@xhare/ui';

import { AuthShell } from '@/components/AuthShell';
import { getApiBase } from '@/lib/api-base';

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const toast = useToast();
  const urlToken = (searchParams.get('token') || '').trim();

  const [token, setToken] = useState(urlToken);
  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const [verified, setVerified] = useState(false);

  const verify = useCallback(
    async (candidate: string) => {
      const clean = candidate.trim();
      if (!clean) {
        setError('Please enter your verification token.');
        return;
      }
      setError(undefined);
      setSubmitting(true);
      try {
        const res = await fetch(`${getApiBase()}/auth/verify-email`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: clean }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = json?.detail || json?.error?.detail || json?.message || 'Verification link is invalid or expired.';
          setError(msg);
          return;
        }
        setVerified(true);
        toast.success('Email verified successfully!');
      } catch {
        setError('Unable to reach the server. Please try again.');
      } finally {
        setSubmitting(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    if (urlToken) {
      void verify(urlToken);
    }
  }, [urlToken, verify]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void verify(token);
  };

  if (verified) {
    return (
      <AuthShell title="Email verified" narrow>
        <EmptyState
          icon="check"
          title="You're all set!"
          description="Your XHARE email address has been verified. You can now log in and start creating."
          action={
            <Link
              href="/login"
              className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-5 text-sm font-semibold text-white transition-colors hover:brightness-110"
            >
              Continue to XHARE
            </Link>
          }
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Verify your email"
      subtitle="Open the verification link from your inbox or paste the token below."
      narrow
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <FormField label="Verification token" htmlFor="verify-token" required error={error}>
          <input
            id="verify-token"
            type="text"
            autoComplete="one-time-code"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="Paste verification token"
            aria-invalid={Boolean(error)}
            className={controlClass}
          />
        </FormField>
        <Button type="submit" fullWidth loading={submitting}>
          {submitting ? 'Verifying...' : 'Verify email'}
        </Button>
      </form>
      <div className="mt-4 text-center text-sm text-muted">
        <Link href="/login" className="font-semibold text-accent hover:underline">
          Back to log in
        </Link>
      </div>
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailContent />
    </Suspense>
  );
}
