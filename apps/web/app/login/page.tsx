'use client';

import { Suspense, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import { loginSchema } from '@xhare/config';
import { Button, FormField, PasswordInput, controlClass, useToast } from '@xhare/ui';

import { AuthShell } from '@/components/AuthShell';
import { getApiBase } from '@/lib/api-base';
import { safeNextPath } from '@/lib/safe-next';
import { useAuth } from '@/lib/store';

type FieldErrors = Partial<Record<'email' | 'password', string>>;

function GoogleLogoSvg() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.08.73-2.48 1.16-4.23 1.16-3.26 0-6.02-2.2-7-5.16H1.01v3.14C3.05 21.19 7.22 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5 13.99c-.25-.73-.39-1.52-.39-2.33s.14-1.6.39-2.33V6.19H1.01A11.98 11.98 0 0 0 0 11.66c0 1.93.46 3.76 1.01 5.47L5 13.99Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.22 0 3.05 2.81 1.01 6.86l3.99 3.14c.98-2.96 3.74-5.25 7-5.25Z"
      />
    </svg>
  );
}

const ERROR_MESSAGES: Record<string, string> = {
  google_secret_missing:
    'Google Client Secret is not set yet in .env (GOOGLE_CLIENT_SECRET). Add it from Google Cloud Console -> Clients.',
  google_client_missing: 'Google Client ID is not configured in .env.',
  google_cancelled: 'Google Sign-In was cancelled.',
  google_state_mismatch: 'Security verification expired. Please try signing in again.',
  google_exchange_failed: 'Could not verify authorization code with Google. Check Authorized redirect URIs.',
  api_unreachable: 'Authentication server is starting up. Please try again in a moment.',
};

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const login = useAuth((state) => state.login);
  const loginWithOAuth = useAuth((state) => state.loginWithOAuth);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [twoFaChallenge, setTwoFaChallenge] = useState<{
    challengeToken: string;
    method: string;
    maskedPhone?: string;
  } | null>(null);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaError, setTwoFaError] = useState<string | undefined>();

  const oauthError = searchParams.get('error');
  const safeNext = safeNextPath(searchParams.get('next'));

  useEffect(() => {
    if (oauthError && ERROR_MESSAGES[oauthError]) {
      toast.error(ERROR_MESSAGES[oauthError]!);
    }
  }, [oauthError, toast]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const clean = identifier.trim();
    const parsed = loginSchema.safeParse({ email: clean, password });
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors;
      setErrors({
        email: fieldErrors.email?.[0],
        password: fieldErrors.password?.[0],
      });
      return;
    }
    setErrors({});
    setSubmitting(true);

    try {
      const res = await fetch(`${getApiBase()}/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: clean, password }),
      });

      const json = await res.json().catch(() => ({}));
      const data = json?.data ?? json;

      if (res.ok && data?.requires2fa && data?.challengeToken) {
        setSubmitting(false);
        setTwoFaChallenge({
          challengeToken: String(data.challengeToken),
          method: String(data.method || 'totp'),
          maskedPhone: data.maskedPhone ? String(data.maskedPhone) : undefined,
        });
        setTwoFaCode('');
        setTwoFaError(undefined);
        toast.info(
          data.method === 'sms'
            ? `Enter the 6-digit SMS code sent to ${data.maskedPhone || 'your phone'}.`
            : 'Enter the 6-digit code from your authenticator app.',
        );
        return;
      }

      if (res.ok && data?.user) {
        const user = loginWithOAuth(
          {
            ...data.user,
            verified: Boolean(data.user.isVerified ?? data.user.verified),
            avatarUrl: data.user.avatarUrl || '/icon.png',
            bannerUrl: data.user.bannerUrl || '/images/og-image.jpg',
            bio: data.user.bio || 'Creator on Xhare.',
          },
          data.accessToken,
        );
        setSubmitting(false);
        toast.success(`Welcome back, ${user.displayName}!`);
        router.replace(safeNext);
        return;
      }

      const apiMessage =
        json?.detail ||
        json?.error?.detail ||
        (Array.isArray(json?.message) ? json.message[0] : json?.message) ||
        (res.status === 401
          ? 'Invalid email/username or password. Please check your credentials.'
          : `Login failed (HTTP ${res.status}).`);
      setSubmitting(false);
      setErrors({ email: apiMessage });
      toast.error(apiMessage);
      return;
    } catch {
      if (process.env.NEXT_PUBLIC_DATA_LAYER === 'api') {
        const msg = 'Cannot reach authentication server. Please verify the API is running and try again.';
        setSubmitting(false);
        setErrors({ email: msg });
        toast.error(msg);
        return;
      }
      const user = login({
        email: clean.includes('@') ? clean : `${clean.toLowerCase()}@xhare.cc`,
        username: clean.toLowerCase(),
        password,
      });
      setSubmitting(false);
      toast.success(`Welcome back, ${user.displayName || user.username}!`);
      router.replace(safeNext);
    }
  };

  const handleVerify2fa = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!twoFaChallenge) return;
    const cleanCode = twoFaCode.trim();
    if (cleanCode.length < 6) {
      setTwoFaError('Enter your 6-digit code or 8-character recovery code.');
      return;
    }
    setTwoFaError(undefined);
    setSubmitting(true);
    try {
      const res = await fetch(`${getApiBase()}/auth/login/2fa`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeToken: twoFaChallenge.challengeToken, code: cleanCode }),
      });
      const json = await res.json().catch(() => ({}));
      const data = json?.data ?? json;
      if (res.ok && data?.user) {
        const user = loginWithOAuth(
          {
            ...data.user,
            verified: Boolean(data.user.isVerified ?? data.user.verified),
            avatarUrl: data.user.avatarUrl || '/icon.png',
            bannerUrl: data.user.bannerUrl || '/images/og-image.jpg',
            bio: data.user.bio || 'Creator on Xhare.',
          },
          data.accessToken,
        );
        toast.success(`Welcome back, ${user.displayName}!`);
        router.replace(safeNext);
        return;
      }
      const msg = json?.detail || json?.error?.detail || json?.message || 'Invalid verification code.';
      setTwoFaError(msg);
      toast.error(msg);
    } catch {
      setTwoFaError('Unable to reach server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (twoFaChallenge) {
    return (
      <AuthShell
        title="Two-factor verification"
        subtitle={
          twoFaChallenge.method === 'sms'
            ? `Enter the 6-digit SMS code sent to ${twoFaChallenge.maskedPhone || 'your verified phone'}.`
            : 'Enter the 6-digit code from your authenticator app, or a backup recovery code.'
        }
        narrow
      >
        <form onSubmit={handleVerify2fa} className="space-y-4" noValidate>
          <FormField label="Verification or recovery code" htmlFor="login-2fa-code" required error={twoFaError}>
            <input
              id="login-2fa-code"
              type="text"
              autoComplete="one-time-code"
              autoFocus
              value={twoFaCode}
              onChange={(e) => setTwoFaCode(e.target.value)}
              placeholder="123456 or backup code"
              className={controlClass}
            />
          </FormField>
          <Button type="submit" fullWidth loading={submitting}>
            Verify &amp; Log in
          </Button>
          <button
            type="button"
            onClick={() => {
              setTwoFaChallenge(null);
              setTwoFaCode('');
              setTwoFaError(undefined);
            }}
            className="w-full text-center text-xs font-semibold text-muted hover:text-fg"
          >
            &larr; Back to password login
          </button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Log in to Xhare"
      subtitle="Watch, create, and share with the Xhare community."
      footer={
        <>
          Don&apos;t have an account?{' '}
          <Link href="/signup" className="font-semibold text-accent hover:underline">
            Sign up
          </Link>
        </>
      }
    >
      {oauthError && ERROR_MESSAGES[oauthError] && (
        <div className="mb-4 rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-fg">
          {ERROR_MESSAGES[oauthError]}
        </div>
      )}

      <a
        href={`/api/auth/google?next=${encodeURIComponent(safeNext)}`}
        className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-surface-2 px-4 text-sm font-semibold text-fg transition-colors hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <GoogleLogoSvg />
        <span>Continue with Google</span>
      </a>

      <div className="my-5 flex items-center gap-3">
        <span className="h-px flex-1 bg-line" />
        <span className="text-xs font-medium uppercase tracking-wider text-muted">or</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <FormField label="Username or Email" htmlFor="login-identifier" required error={errors.email}>
          <input
            id="login-identifier"
            type="text"
            autoComplete="username"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            placeholder="Username or email"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'login-identifier-error' : undefined}
            className={controlClass}
          />
        </FormField>

        <FormField label="Password" htmlFor="login-password" required error={errors.password}>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your password"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? 'login-password-error' : undefined}
          />
        </FormField>

        <div className="flex items-center justify-end text-xs">
          <Link href="/forgot-password" className="font-semibold text-accent hover:underline">
            Forgot password?
          </Link>
        </div>

        <Button type="submit" fullWidth loading={submitting}>
          Log in
        </Button>
      </form>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginFormContent />
    </Suspense>
  );
}
