'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';

import { Button, FormField, controlClass, useToast } from '@xhare/ui';

import { cn } from '@/lib/utils';

/**
 * Trademark / IP infringement report form. Collects the owner's mark, the
 * infringing content, and contact details. Mock submission.
 */
export function TrademarkReportForm() {
  const toast = useToast();
  const [form, setForm] = useState({
    ownerName: '',
    mark: '',
    registration: '',
    infringingUrl: '',
    description: '',
    contactEmail: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = (key: keyof typeof form, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!form.ownerName.trim()) nextErrors.ownerName = 'Owner name is required.';
    if (!form.mark.trim()) nextErrors.mark = 'Mark description is required.';
    if (!form.infringingUrl.trim()) nextErrors.infringingUrl = 'Infringing URL is required.';
    if (!form.contactEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail)) {
      nextErrors.contactEmail = 'A valid email is required.';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    toast.success('IP report submitted');
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <FormField label="Your name or organization" htmlFor="ip-owner" required error={errors.ownerName}>
        <input id="ip-owner" value={form.ownerName} onChange={(event) => set('ownerName', event.target.value)} className={controlClass} />
      </FormField>

      <FormField label="Description of the mark" htmlFor="ip-mark" required error={errors.mark}>
        <input id="ip-mark" value={form.mark} onChange={(event) => set('mark', event.target.value)} placeholder="e.g. word mark, logo, slogan" className={controlClass} />
      </FormField>

      <FormField label="Registration number (optional)" htmlFor="ip-registration">
        <input id="ip-registration" value={form.registration} onChange={(event) => set('registration', event.target.value)} className={controlClass} />
      </FormField>

      <FormField label="Infringing content URL" htmlFor="ip-url" required error={errors.infringingUrl}>
        <input id="ip-url" value={form.infringingUrl} onChange={(event) => set('infringingUrl', event.target.value)} placeholder="https://xhare.cc/..." className={controlClass} />
      </FormField>

      <FormField label="Describe the infringement" htmlFor="ip-description">
        <textarea id="ip-description" value={form.description} onChange={(event) => set('description', event.target.value)} rows={3} className={cn(controlClass, 'resize-none')} />
      </FormField>

      <FormField label="Contact email" htmlFor="ip-email" required error={errors.contactEmail}>
        <input id="ip-email" type="email" value={form.contactEmail} onChange={(event) => set('contactEmail', event.target.value)} className={controlClass} />
      </FormField>

      <Button type="submit">Submit report</Button>
    </form>
  );
}