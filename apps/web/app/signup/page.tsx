'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { signupSchema } from '@xhare/config';
import { Button, FormField, Icon, PasswordInput, Stepper, controlClass, useToast } from '@xhare/ui';

import { AuthShell } from '@/components/AuthShell';
import { InterestOnboardingModal } from '@/components/discovery/InterestOnboardingModal';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';

const STEPS = [
  { id: 'credentials', label: 'Account', description: 'Email & password' },
  { id: 'profile', label: 'Profile', description: 'Age & gender' },
  { id: 'terms', label: 'Agree', description: 'Review & finish' },
];

type GenderValue = 'MALE' | 'FEMALE' | 'NON_BINARY' | 'PREFER_NOT_TO_SAY';
type FieldErrors = Partial<
  Record<'email' | 'password' | 'username' | 'dob' | 'gender' | 'agreeTerms', string>
>;

const CURRENT_YEAR = new Date().getUTCFullYear();
const BIRTH_YEARS = Array.from({ length: 86 }, (_, idx) => CURRENT_YEAR - 10 - idx); // e.g., 2016 down to 1931
const MONTHS = [
  { value: 1, label: 'Jan' },
  { value: 2, label: 'Feb' },
  { value: 3, label: 'Mar' },
  { value: 4, label: 'Apr' },
  { value: 5, label: 'May' },
  { value: 6, label: 'Jun' },
  { value: 7, label: 'Jul' },
  { value: 8, label: 'Aug' },
  { value: 9, label: 'Sep' },
  { value: 10, label: 'Oct' },
  { value: 11, label: 'Nov' },
  { value: 12, label: 'Dec' },
];

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function calculateExactAge(year: number, month: number, day: number): number {
  const now = new Date();
  let years = now.getUTCFullYear() - year;
  const currentMonth = now.getUTCMonth() + 1;
  const currentDay = now.getUTCDate();
  if (currentMonth < month || (currentMonth === month && currentDay < day)) {
    years -= 1;
  }
  return years;
}

const DECADE_JUMPS = [
  { label: '2000s', year: 2004 },
  { label: '1990s', year: 1996 },
  { label: '1980s', year: 1986 },
  { label: '1970s', year: 1976 },
];

const GENDER_OPTIONS: ReadonlyArray<{
  value: GenderValue;
  label: string;
  sub: string;
}> = [
  { value: 'MALE', label: 'Male', sub: 'He / Him' },
  { value: 'FEMALE', label: 'Female', sub: 'She / Her' },
  { value: 'NON_BINARY', label: 'Non-binary', sub: 'They / Them' },
  { value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say', sub: 'Private' },
];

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

export default function SignupPage() {
  const router = useRouter();
  const toast = useToast();
  const signup = useAuth((state) => state.signup);
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [birthYear, setBirthYear] = useState<number>(2001);
  const [birthMonth, setBirthMonth] = useState<number>(1);
  const [birthDay, setBirthDay] = useState<number>(1);
  const [gender, setGender] = useState<GenderValue | ''>('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const yearListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (step !== 1 || !yearListRef.current) return;
    const activeEl = yearListRef.current.querySelector<HTMLElement>(`[data-year="${birthYear}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
    }
  }, [step, birthYear]);

  const maxDayForMonth = useMemo(() => daysInMonth(birthYear, birthMonth), [birthYear, birthMonth]);
  const safeBirthDay = Math.min(birthDay, maxDayForMonth);
  const dob = useMemo(
    () =>
      `${birthYear}-${String(birthMonth).padStart(2, '0')}-${String(safeBirthDay).padStart(2, '0')}`,
    [birthYear, birthMonth, safeBirthDay],
  );
  const age = useMemo(
    () => calculateExactAge(birthYear, birthMonth, safeBirthDay),
    [birthYear, birthMonth, safeBirthDay],
  );
  const under13 = age < 13;
  const isTeen = age >= 13 && age < 18;
  const ageBracket =
    age < 18
      ? '13–17'
      : age <= 24
        ? '18–24'
        : age <= 34
          ? '25–34'
          : age <= 44
            ? '35–44'
            : '45+';

  const validateStep = (): boolean => {
    setSubmitError(null);
    if (step === 0) {
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail !== email) setEmail(cleanEmail);
      const parsed = signupSchema.pick({ email: true, password: true }).safeParse({ email: cleanEmail, password });
      if (!parsed.success) {
        const fieldErrors = parsed.error.flatten().fieldErrors;
        setErrors({ email: fieldErrors.email?.[0], password: fieldErrors.password?.[0] });
        return false;
      }
      setErrors({});
      return true;
    }
    if (step === 1) {
      const cleanUsername = username.trim().toLowerCase();
      if (cleanUsername !== username) setUsername(cleanUsername);
      const parsed = signupSchema.pick({ username: true, dob: true }).safeParse({ username: cleanUsername, dob });
      if (!parsed.success) {
        const fieldErrors = parsed.error.flatten().fieldErrors;
        setErrors({ username: fieldErrors.username?.[0], dob: fieldErrors.dob?.[0] });
        return false;
      }
      if (under13) {
        setErrors({ dob: 'You must be at least 13 years old to use Xhare.' });
        return false;
      }
      if (!gender) {
        setErrors({ gender: 'Please select a gender option to personalize your niches.' });
        return false;
      }
      setErrors({});
      return true;
    }
    return true;
  };

  const next = () => {
    if (validateStep()) setStep((current) => Math.min(current + 1, STEPS.length - 1));
  };

  const back = () => setStep((current) => Math.max(current - 1, 0));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = username.trim().toLowerCase();
    const parsed = signupSchema.safeParse({ email: cleanEmail, password, username: cleanUsername, dob, agreeTerms });
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors;
      const firstMsg =
        fieldErrors.email?.[0] ||
        fieldErrors.password?.[0] ||
        fieldErrors.username?.[0] ||
        fieldErrors.dob?.[0] ||
        fieldErrors.agreeTerms?.[0] ||
        'Please check all account fields.';
      setErrors({
        email: fieldErrors.email?.[0],
        password: fieldErrors.password?.[0],
        username: fieldErrors.username?.[0],
        dob: fieldErrors.dob?.[0],
        agreeTerms: fieldErrors.agreeTerms?.[0],
      });
      setSubmitError(firstMsg);
      return;
    }
    if (!agreeTerms) {
      setErrors({ agreeTerms: 'You must agree to the Terms and Privacy Policy.' });
      return;
    }
    setSubmitting(true);
    const loginWithOAuth = useAuth.getState().loginWithOAuth;

    try {
      const apiBase = getApiBase();
      const signupRes = await fetch(`${apiBase}/auth/signup`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          username: cleanUsername,
          password,
          dob,
          birthYear,
          gender: gender || 'PREFER_NOT_TO_SAY',
          agreeTerms,
        }),
      });
      const signupJson = await signupRes.json().catch(() => ({}));
      if (!signupRes.ok) {
        const msg =
          signupJson?.detail ||
          signupJson?.error?.detail ||
          (Array.isArray(signupJson?.message) ? signupJson.message[0] : signupJson?.message) ||
          'Could not create account.';
        setSubmitting(false);
        setErrors({ email: msg });
        setSubmitError(msg);
        toast.error(msg);
        return;
      }

      // Immediately exchange new credentials for a live JWT & httpOnly cookies
      const loginRes = await fetch(`${apiBase}/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      if (loginRes.ok) {
        const loginJson = await loginRes.json().catch(() => ({}));
        const data = loginJson?.data ?? loginJson;
        if (data?.user) {
          const logged = loginWithOAuth(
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
          toast.success(`Account created! Welcome to Xhare, @${logged.username}!`);
          setShowOnboarding(true);
          return;
        }
      }
    } catch {
      if (process.env.NEXT_PUBLIC_DATA_LAYER === 'api') {
        const msg = 'Cannot reach registration server. Please try again in a moment.';
        setSubmitting(false);
        setErrors({ email: msg });
        toast.error(msg);
        return;
      }
    }

    if (process.env.NEXT_PUBLIC_DATA_LAYER === 'api') {
      const msg = 'Account was created, but sign-in could not complete. Please log in.';
      setSubmitting(false);
      toast.error(msg);
      return;
    }

    const user = signup({ email, username, password, dob });
    setSubmitting(false);
    toast.success(`Account created! Welcome to Xhare, @${user.username}!`);
    setShowOnboarding(true);
  };

  return (
    <>
      <AuthShell
      title="Create your account"
      subtitle="Join Xhare to watch, create, and share."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-accent hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <a
        href="/api/auth/google"
        className="mb-5 flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-line bg-surface-2 px-4 text-sm font-semibold text-fg transition-colors hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <GoogleLogoSvg />
        <span>Sign up with Google</span>
      </a>

      <div className="mb-5 flex items-center gap-3">
        <span className="h-px flex-1 bg-line" />
        <span className="text-xs font-medium uppercase tracking-wider text-muted">or</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <Stepper steps={STEPS} current={step} onStepClick={(index) => index < step && setStep(index)} />

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        {step === 0 && (
          <>
            <FormField label="Email" htmlFor="signup-email" required error={errors.email}>
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'signup-email-error' : undefined}
                className={controlClass}
              />
            </FormField>
            <FormField
              label="Password"
              htmlFor="signup-password"
              required
              error={errors.password}
              helper="At least 10 characters."
            >
              <PasswordInput
                id="signup-password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Create a password"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'signup-password-error' : undefined}
              />
            </FormField>
          </>
        )}

        {step === 1 && (
          <>
            <FormField
              label="Username"
              htmlFor="signup-username"
              required
              error={errors.username}
              helper="3-24 lowercase letters, digits, dots, or underscores."
            >
              <input
                id="signup-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value.toLowerCase())}
                placeholder="your_username"
                aria-invalid={Boolean(errors.username)}
                aria-describedby={errors.username ? 'signup-username-error' : undefined}
                className={controlClass}
              />
            </FormField>
            <FormField
              label="Date of Birth"
              htmlFor="signup-birth-year"
              required
              error={errors.dob}
              helper="Pick your exact birth date — keeps safety defaults accurate and verifies 13+ eligibility."
            >
              <div className="space-y-2.5 rounded-2xl border border-line bg-surface-2/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-xl bg-primary/15 px-2.5 py-1 text-sm font-extrabold tabular-nums text-primary">
                      {MONTHS[birthMonth - 1]?.label} {safeBirthDay}, {birthYear}
                    </span>
                    <span className="text-xs font-semibold text-fg">
                      Age {age} <span className="text-muted">({under13 ? 'Under 13' : ageBracket})</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {DECADE_JUMPS.map((d) => (
                      <button
                        key={d.label}
                        type="button"
                        onClick={() => setBirthYear(d.year)}
                        className="rounded-full border border-line bg-surface-1 px-2 py-0.5 text-[10px] font-bold text-muted transition-colors hover:border-accent hover:text-accent"
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Exact Month & Day selectors */}
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Birth month"
                    value={birthMonth}
                    onChange={(e) => setBirthMonth(Number(e.target.value))}
                    className={`${controlClass} !py-1.5 text-xs font-semibold`}
                  >
                    {MONTHS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Birth day"
                    value={safeBirthDay}
                    onChange={(e) => setBirthDay(Number(e.target.value))}
                    className={`${controlClass} !py-1.5 text-xs font-semibold tabular-nums`}
                  >
                    {Array.from({ length: maxDayForMonth }, (_, idx) => idx + 1).map((day) => (
                      <option key={day} value={day}>
                        Day {day}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Smooth Scrollable Birth Year Picker Wheel */}
                <div
                  ref={yearListRef}
                  id="signup-birth-year"
                  role="listbox"
                  aria-label="Select birth year"
                  className="grid max-h-36 grid-cols-4 gap-1.5 overflow-y-auto pr-1 snap-y"
                >
                  {BIRTH_YEARS.map((yr) => {
                    const selected = yr === birthYear;
                    const yrUnder13 = calculateExactAge(yr, birthMonth, Math.min(safeBirthDay, daysInMonth(yr, birthMonth))) < 13;
                    return (
                      <button
                        key={yr}
                        type="button"
                        role="option"
                        data-year={yr}
                        aria-selected={selected}
                        onClick={() => setBirthYear(yr)}
                        className={`snap-center rounded-xl border py-2 text-xs font-bold tabular-nums transition-all ${
                          selected
                            ? 'border-primary bg-primary text-white shadow-md shadow-primary/25'
                            : yrUnder13
                              ? 'border-line/50 bg-surface-1/40 text-muted/60 hover:border-danger/40'
                              : 'border-line bg-surface-1 text-fg hover:border-fg/35 hover:bg-surface-2'
                        }`}
                      >
                        {yr}
                      </button>
                    );
                  })}
                </div>
              </div>
            </FormField>

            <FormField
              label="Gender"
              htmlFor="signup-gender"
              required
              error={errors.gender}
              helper="Used privately to personalize your For You & Posts niches (district is detected automatically)."
            >
              <div id="signup-gender" className="grid grid-cols-2 gap-2">
                {GENDER_OPTIONS.map((opt) => {
                  const selected = gender === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setGender(opt.value);
                        if (errors.gender) setErrors((prev) => ({ ...prev, gender: undefined }));
                      }}
                      className={`flex flex-col items-start rounded-2xl border px-3.5 py-2.5 text-left transition-all ${
                        selected
                          ? 'border-accent bg-accent/15 text-fg shadow-sm'
                          : 'border-line bg-surface-2/60 text-muted hover:border-fg/30 hover:text-fg'
                      }`}
                    >
                      <span className="text-xs font-extrabold text-fg">{opt.label}</span>
                      <span className="text-[10px] text-muted">{opt.sub}</span>
                    </button>
                  );
                })}
              </div>
            </FormField>
            {under13 && (
              <div className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-fg">
                <Icon name="warning" size="md" className="mt-0.5 shrink-0 text-danger" />
                <p>
                  We&apos;re sorry, but Xhare is not available to anyone under 13. Please ask a parent or
                  guardian to review our <Link href="/legal/minor-safety" className="underline">Minor Safety</Link> policy.
                </p>
              </div>
            )}
            {isTeen && (
              <div className="flex items-start gap-2 rounded-lg border border-accent/40 bg-accent/10 p-3 text-sm text-fg">
                <Icon name="info" size="md" className="mt-0.5 shrink-0 text-accent" />
                <p>
                  Teen accounts get stricter privacy defaults: your videos are set to Followers-only and direct
                  messages are limited.
                </p>
              </div>
            )}
          </>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-surface-2 p-3">
              <input
                type="checkbox"
                checked={agreeTerms}
                onChange={(event) => setAgreeTerms(event.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <span className="text-sm text-fg">
                I agree to the{' '}
                <Link href="/legal/terms" className="font-semibold text-accent hover:underline">
                  Terms of Service
                </Link>{' '}
                and{' '}
                <Link href="/legal/privacy" className="font-semibold text-accent hover:underline">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
            {errors.agreeTerms && (
              <p role="alert" className="text-xs text-danger">
                {errors.agreeTerms}
              </p>
            )}
            {submitError && (
              <div role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-xs text-fg">
                <p className="font-semibold text-danger">{submitError}</p>
                {submitError.toLowerCase().includes('already') && (
                  <p className="mt-1.5 text-muted">
                    Already created this account (or signed up with Google)?{' '}
                    <Link href="/login" className="font-bold text-accent underline">
                      Log in here →
                    </Link>
                  </p>
                )}
              </div>
            )}
            <p className="text-xs text-muted">
              By creating an account you confirm you are at least 13 years old.
            </p>
          </div>
        )}

        <div className="flex items-center gap-2 pt-2">
          {step > 0 && (
            <Button type="button" variant="secondary" onClick={back}>
              Back
            </Button>
          )}
          {step < STEPS.length - 1 ? (
            <Button type="button" fullWidth onClick={next} disabled={step === 1 && under13}>
              Continue
            </Button>
          ) : (
            <Button type="submit" fullWidth loading={submitting}>
              Create account
            </Button>
          )}
        </div>
      </form>
    </AuthShell>

    <InterestOnboardingModal
      open={showOnboarding}
      onClose={() => router.push('/')}
      onSaved={() => router.push('/')}
    />
  </>
  );
}
