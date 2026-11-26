'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';

import { counterNoticeSchema, takedownNoticeSchema } from '@xhare/config';
import { Button, FormField, controlClass, useToast } from '@xhare/ui';

import { cn } from '@/lib/utils';

/**
 * DMCA takedown notice form. Collects every statutory field required under 17
 * U.S.C. § 512(c)(3) and validates the submission against `takedownNoticeSchema`.
 */
export function TakedownNoticeForm() {
  const toast = useToast();
  const [form, setForm] = useState({
    workIdentification: '',
    infringingUrls: '',
    contactName: '',
    contactEmail: '',
    contactAddress: '',
    goodFaith: false,
    accuracy: false,
    signature: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const set = (key: keyof typeof form, value: string | boolean) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = takedownNoticeSchema.safeParse({
      workIdentification: form.workIdentification,
      infringingUrls: form.infringingUrls
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      contactName: form.contactName,
      contactEmail: form.contactEmail,
      contactAddress: form.contactAddress,
      goodFaithStatement: form.goodFaith,
      accuracyStatement: form.accuracy,
      signature: form.signature,
    });
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors;
      setErrors(
        Object.fromEntries(
          Object.entries(fieldErrors)
            .filter((entry): entry is [string, string[]] => Array.isArray(entry[1]))
            .map(([key, value]) => [key, value[0] ?? 'Invalid field']),
        ),
      );
      return;
    }
    setErrors({});
    setSubmitting(true);
    toast.success('Takedown notice submitted');
    setSubmitting(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <FormField label="Identification of the copyrighted work" htmlFor="dmca-work" required error={errors.workIdentification}>
        <textarea
          id="dmca-work"
          value={form.workIdentification}
          onChange={(event) => set('workIdentification', event.target.value)}
          rows={2}
          placeholder="Describe the work and, if available, a URL to an authorized copy."
          className={cn(controlClass, 'resize-none')}
        />
      </FormField>

      <FormField label="Infringing URLs" htmlFor="dmca-urls" required error={errors.infringingUrls} helper="One URL per line.">
        <textarea
          id="dmca-urls"
          value={form.infringingUrls}
          onChange={(event) => set('infringingUrls', event.target.value)}
          rows={3}
          placeholder="https://xhare.cc/video/..."
          className={cn(controlClass, 'resize-none')}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Contact name" htmlFor="dmca-name" required error={errors.contactName}>
          <input id="dmca-name" value={form.contactName} onChange={(event) => set('contactName', event.target.value)} className={controlClass} />
        </FormField>
        <FormField label="Contact email" htmlFor="dmca-email" required error={errors.contactEmail}>
          <input id="dmca-email" type="email" value={form.contactEmail} onChange={(event) => set('contactEmail', event.target.value)} className={controlClass} />
        </FormField>
      </div>

      <FormField label="Contact address" htmlFor="dmca-address" required error={errors.contactAddress}>
        <input id="dmca-address" value={form.contactAddress} onChange={(event) => set('contactAddress', event.target.value)} className={controlClass} />
      </FormField>

      <div className="space-y-2">
        <label className="flex items-start gap-2 text-sm text-fg">
          <input
            type="checkbox"
            checked={form.goodFaith}
            onChange={(event) => set('goodFaith', event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-primary"
          />
          I have a good-faith belief that the use is not authorized by the copyright owner, its agent, or the law.
        </label>
        {errors.goodFaithStatement && <p className="text-xs text-danger">{errors.goodFaithStatement}</p>}
        <label className="flex items-start gap-2 text-sm text-fg">
          <input
            type="checkbox"
            checked={form.accuracy}
            onChange={(event) => set('accuracy', event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-primary"
          />
          I declare, under penalty of perjury, that the information in this notice is accurate and that I am authorized to act on behalf of the owner.
        </label>
        {errors.accuracyStatement && <p className="text-xs text-danger">{errors.accuracyStatement}</p>}
      </div>

      <FormField label="Signature" htmlFor="dmca-signature" required error={errors.signature} helper="Your full legal name or an electronic signature.">
        <input id="dmca-signature" value={form.signature} onChange={(event) => set('signature', event.target.value)} className={controlClass} />
      </FormField>

      <Button type="submit" loading={submitting}>
        Submit notice
      </Button>
    </form>
  );
}

/**
 * DMCA counter-notice form. Collects the statutory fields under 17 U.S.C.
 * § 512(g)(3) and validates against `counterNoticeSchema`.
 */
export function CounterNoticeForm() {
  const toast = useToast();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    address: '',
    phone: '',
    consent: false,
    goodFaith: false,
    signature: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = (key: keyof typeof form, value: string | boolean) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = counterNoticeSchema.safeParse({
      fullName: form.fullName,
      email: form.email,
      address: form.address,
      phone: form.phone,
      consentJurisdiction: form.consent,
      goodFaithCounterStatement: form.goodFaith,
      signature: form.signature,
    });
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors;
      setErrors(
        Object.fromEntries(
          Object.entries(fieldErrors)
            .filter((entry): entry is [string, string[]] => Array.isArray(entry[1]))
            .map(([key, value]) => [key, value[0] ?? 'Invalid field']),
        ),
      );
      return;
    }
    setErrors({});
    toast.success('Counter-notice submitted');
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Full name" htmlFor="cn-name" required error={errors.fullName}>
          <input id="cn-name" value={form.fullName} onChange={(event) => set('fullName', event.target.value)} className={controlClass} />
        </FormField>
        <FormField label="Email" htmlFor="cn-email" required error={errors.email}>
          <input id="cn-email" type="email" value={form.email} onChange={(event) => set('email', event.target.value)} className={controlClass} />
        </FormField>
      </div>

      <FormField label="Address" htmlFor="cn-address" required error={errors.address}>
        <input id="cn-address" value={form.address} onChange={(event) => set('address', event.target.value)} className={controlClass} />
      </FormField>

      <FormField label="Phone" htmlFor="cn-phone" required error={errors.phone}>
        <input id="cn-phone" value={form.phone} onChange={(event) => set('phone', event.target.value)} className={controlClass} />
      </FormField>

      <div className="space-y-2">
        <label className="flex items-start gap-2 text-sm text-fg">
          <input
            type="checkbox"
            checked={form.consent}
            onChange={(event) => set('consent', event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-primary"
          />
          I consent to the jurisdiction of the federal district court for my judicial district (or, if outside the US, any judicial district in which Xhare may be found) and accept service of process from the original complainant.
        </label>
        {errors.consentJurisdiction && <p className="text-xs text-danger">{errors.consentJurisdiction}</p>}
        <label className="flex items-start gap-2 text-sm text-fg">
          <input
            type="checkbox"
            checked={form.goodFaith}
            onChange={(event) => set('goodFaith', event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-primary"
          />
          I have a good-faith belief that the material was removed or disabled as a result of mistake or misidentification.
        </label>
        {errors.goodFaithCounterStatement && <p className="text-xs text-danger">{errors.goodFaithCounterStatement}</p>}
      </div>

      <FormField label="Signature" htmlFor="cn-signature" required error={errors.signature}>
        <input id="cn-signature" value={form.signature} onChange={(event) => set('signature', event.target.value)} className={controlClass} />
      </FormField>

      <Button type="submit">Submit counter-notice</Button>
    </form>
  );
}