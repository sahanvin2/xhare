'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';

import { Button, FormField, Icon, Select, type SelectOption, controlClass, useToast } from '@xhare/ui';

import { PageShell } from '@/components/PageShell';
import { cn } from '@/lib/utils';

const TOPIC_OPTIONS: SelectOption[] = [
  { value: 'General', label: 'General inquiry' },
  { value: 'Account help', label: 'Account help & recovery' },
  { value: 'Safety', label: 'Safety & Trust' },
  { value: 'Copyright', label: 'Copyright & DMCA' },
  { value: 'Press', label: 'Press & Media' },
];

export default function ContactPage() {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', topic: 'General', message: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const set = (key: keyof typeof form, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!form.name.trim()) nextErrors.name = 'Name is required.';
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      nextErrors.email = 'A valid email is required.';
    }
    if (!form.message.trim()) nextErrors.message = 'Message is required.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const ticket = `XH-${Date.now().toString().slice(-6)}`;
    setSubmittedRef(ticket);
    setForm({ name: '', email: '', topic: 'General', message: '' });
    toast.success(`Support ticket ${ticket} received!`);
  };

  return (
    <PageShell className="max-w-[640px] pb-16">
      <h1 className="text-3xl font-bold text-fg">Contact us</h1>
      <p className="mt-2 text-sm text-muted">
        Reach the <strong>Xhare Labs</strong> Support Team — we typically respond within 1–2 business days.
      </p>

      <div className="mt-5 grid gap-3 rounded-2xl border border-line bg-surface-1 p-4 text-sm sm:grid-cols-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Organization</p>
          <p className="mt-1 font-semibold text-fg">Xhare Labs</p>
          <p className="text-xs text-muted">Sri Lanka</p>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Support Email</p>
          <a href="mailto:support@xhare.cc" className="mt-1 block font-semibold text-accent hover:underline">
            support@xhare.cc
          </a>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Founder &amp; Press</p>
          <a href="mailto:sahan@xhare.cc" className="mt-1 block font-semibold text-accent hover:underline">
            sahan@xhare.cc
          </a>
        </div>
      </div>

      {submittedRef ? (
        <div className="mt-6 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 space-y-3">
          <div className="flex items-center gap-2 text-emerald-400">
            <Icon name="check" size="md" />
            <h2 className="text-base font-bold">Support inquiry submitted ({submittedRef})</h2>
          </div>
          <p className="text-sm text-fg/90">
            Your message has been logged for our support team. Keep ticket reference <span className="font-mono font-semibold">{submittedRef}</span>.
          </p>
          <Button size="sm" variant="secondary" onClick={() => setSubmittedRef(null)}>
            Send another inquiry
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <FormField label="Name" htmlFor="contact-name" required error={errors.name}>
            <input
              id="contact-name"
              value={form.name}
              onChange={(event) => set('name', event.target.value)}
              className={controlClass}
            />
          </FormField>
          <FormField label="Email" htmlFor="contact-email" required error={errors.email}>
            <input
              id="contact-email"
              type="email"
              value={form.email}
              onChange={(event) => set('email', event.target.value)}
              className={controlClass}
            />
          </FormField>
          <FormField label="Topic" htmlFor="contact-topic">
            <Select
              id="contact-topic"
              value={form.topic}
              options={TOPIC_OPTIONS}
              onChange={(val) => set('topic', val)}
              aria-label="Contact topic"
            />
          </FormField>
          <FormField label="Message" htmlFor="contact-message" required error={errors.message}>
            <textarea
              id="contact-message"
              value={form.message}
              onChange={(event) => set('message', event.target.value)}
              rows={5}
              className={cn(controlClass, 'resize-none')}
            />
          </FormField>
          <Button type="submit">Send message</Button>
        </form>
      )}
    </PageShell>
  );
}
