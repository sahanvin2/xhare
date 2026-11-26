'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';

import { verifyEmailSchema } from '@xhare/config';
import { Button, FormField, controlClass } from '@xhare/ui';

import { AuthShell } from '@/components/AuthShell';
import { useAuth } from '@/lib/store';

/**
 * Email verification step. Accepts the token from the verification email (mock
 * accepts any non-empty token) and signs the user in.
 */
export default function VerifyEmailPage() {
  const router = useRouter();
  const login = useAuth((state) => state.login);
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = verifyEmailSchema.safeParse({ token });
    if (!parsed.success) {
      setError(parsed.error.flatten().fieldErrors.token?.[0]);
      return;
    }
    setError(undefined);
    setSubmitting(true);
    login();
    router.push('/');
  };

  return (
    <AuthShell
      title="Verify your email"
      subtitle="Enter the verification token we sent to your inbox."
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
            placeholder="e.g. 8f3a2c1d"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'verify-token-error' : undefined}
            className={controlClass}
          />
        </FormField>
        <Button type="submit" fullWidth loading={submitting}>
          Verify
        </Button>
      </form>
      <div className="mt-4 text-center text-sm text-muted">
        Didn&apos;t receive it?{' '}
        <button type="button" className="font-semibold text-accent hover:underline">
          Resend email
        </button>
      </div>
    </AuthShell>
  );
}