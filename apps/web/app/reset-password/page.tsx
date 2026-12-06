'use client';

import { Suspense, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { Button, EmptyState, FormField, PasswordInput, controlClass, useToast } from '@xhare/ui';

import { AuthShell } from '@/components/AuthShell';
import { getApiBase } from '@/lib/api-base';

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const toast = useToast();
  const urlToken = (searchParams.get('token') || '').trim();

  const [token, setToken] = useState(urlToken);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanToken = token.trim();
    if (!cleanToken) {
      setError('Reset token is missing. Please open the full link from your email.');
      return;
    }
    if (password.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setError(undefined);
    setSubmitting(true);
    try {
      const res = await fetch(`${getApiBase()}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: cleanToken, password }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          json?.detail ||
          json?.error?.detail ||
          (Array.isArray(json?.errors) ? json.errors[0]?.message : undefined) ||
          json?.message ||
          'This reset link is invalid or has expired.';
        setError(msg);
        toast.error(msg);
        return;
      }
      setDone(true);
      toast.success('Password updated! You can now log in.');
    } catch {
      setError('Cannot reach server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <AuthShell title="Password updated">
        <EmptyState
          icon="check"
          title="Your password has been reset"
          description="For your security, older active sessions have been signed out. Sign in with your new password."
          action={
            <Link
              href="/login"
              className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-5 text-sm font-semibold text-white transition-colors hover:brightness-110"
            >
              Go to login
            </Link>
          }
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Enter a strong new password (at least 8 characters) for your XHARE account."
      footer={
        <>
          Need a fresh link?{' '}
          <Link href="/forgot-password" className="font-semibold text-accent hover:underline">
            Request reset email
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {!urlToken && (
          <FormField label="Reset token" htmlFor="reset-token" required>
            <input
              id="reset-token"
              type="text"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste the token from your reset email"
              className={controlClass}
            />
          </FormField>
        )}
        <FormField label="New password" htmlFor="reset-password" required error={error}>
          <PasswordInput
            id="reset-password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
          />
        </FormField>
        <FormField label="Confirm new password" htmlFor="reset-confirm" required>
          <PasswordInput
            id="reset-confirm"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="Re-enter your new password"
          />
        </FormField>
        <Button type="submit" fullWidth loading={submitting}>
          Update password
        </Button>
      </form>
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordContent />
    </Suspense>
  );
}
