'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { otpSchema } from '@xhare/config';
import { Button, OTPInput } from '@xhare/ui';

import { AuthShell } from '@/components/AuthShell';
import { useAuth } from '@/lib/store';

/**
 * Two-factor authentication step. A 6-digit OTP is collected via `OTPInput` and
 * validated against the shared `otpSchema`. Mock mode accepts any 6-digit code.
 */
export default function TwoFactorPage() {
  const router = useRouter();
  const login = useAuth((state) => state.login);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  const submit = (value: string) => {
    const parsed = otpSchema.safeParse({ code: value });
    if (!parsed.success) {
      setError(parsed.error.flatten().fieldErrors.code?.[0]);
      return;
    }
    setError(undefined);
    setSubmitting(true);
    login();
    router.push('/');
  };

  return (
    <AuthShell
      title="Two-factor authentication"
      subtitle="Enter the 6-digit code from your authenticator app."
      narrow
    >
      <div className="flex justify-center">
        <OTPInput value={code} onChange={setCode} onComplete={submit} />
      </div>
      {error && (
        <p role="alert" className="mt-3 text-center text-xs text-danger">
          {error}
        </p>
      )}
      <div className="mt-5">
        <Button fullWidth loading={submitting} disabled={code.length !== 6} onClick={() => submit(code)}>
          Verify
        </Button>
      </div>
      <div className="mt-4 text-center text-sm text-muted">
        Lost access?{' '}
        <button type="button" className="font-semibold text-accent hover:underline">
          Use a recovery code
        </button>
      </div>
    </AuthShell>
  );
}