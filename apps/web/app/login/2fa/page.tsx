'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { otpSchema } from '@xhare/config';
import { Button, OTPInput } from '@xhare/ui';

import { AuthShell } from '@/components/AuthShell';
import { useAuth } from '@/lib/store';

/**
 * Login-time 2FA challenge (variant of `/2fa` scoped to the login flow). Accepts
 * a 6-digit code and completes sign-in.
 */
export default function LoginTwoFactorPage() {
  const router = useRouter();
  const login = useAuth((state) => state.login);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>();

  const submit = (value: string) => {
    const parsed = otpSchema.safeParse({ code: value });
    if (!parsed.success) {
      setError(parsed.error.flatten().fieldErrors.code?.[0]);
      return;
    }
    setError(undefined);
    login();
    router.push('/');
  };

  return (
    <AuthShell
      title="Two-step verification"
      subtitle="Enter the code sent to your device to finish logging in."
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
        <Button fullWidth disabled={code.length !== 6} onClick={() => submit(code)}>
          Verify and continue
        </Button>
      </div>
    </AuthShell>
  );
}