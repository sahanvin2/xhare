'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Badge, Button, FormField, Modal, Select, controlClass, useToast } from '@xhare/ui';
import { TimeAgo } from '@/components/TimeAgo';
import { adminFetch, useAdminToken } from '@/lib/admin-api';

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  audience: string;
  kind: string;
  isActive: boolean;
  createdAt: string;
}

interface EmailLogRow {
  id: string;
  toEmail: string;
  subject: string;
  template: string;
  status: string;
  provider: string;
  previewText: string | null;
  htmlBody: string | null;
  error: string | null;
  createdAt: string;
}

const AUDIENCE_OPTIONS = [
  { value: 'ALL', label: 'All users' },
  { value: 'CREATORS', label: 'Creators only' },
  { value: 'MODERATORS', label: 'Moderators & Staff' },
];

export default function AdminAnnouncementsAndEmailsPage() {
  const token = useAdminToken();
  const toast = useToast();
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [emails, setEmails] = useState<EmailLogRow[]>([]);
  const [smtpConfigured, setSmtpConfigured] = useState(false);

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState('ALL');

  const [previewEmail, setPreviewEmail] = useState<EmailLogRow | null>(null);
  const [testTo, setTestTo] = useState('');

  const load = async () => {
    try {
      const [ann, em] = await Promise.all([
        adminFetch<AnnouncementRow[]>('/admin/announcements', token),
        adminFetch<{ smtpConfigured: boolean; items: EmailLogRow[] }>('/admin/emails', token),
      ]);
      setAnnouncements(Array.isArray(ann) ? ann : []);
      setSmtpConfigured(Boolean(em?.smtpConfigured));
      setEmails(Array.isArray(em?.items) ? em.items : []);
    } catch {}
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const createAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      toast.error('Title and message are required');
      return;
    }
    try {
      await adminFetch('/admin/announcements', token, {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), body: body.trim(), audience }),
      });
      setTitle('');
      setBody('');
      setOpen(false);
      toast.success('Announcement saved to PostgreSQL');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create announcement');
    }
  };

  const triggerTestEmail = async (template: 'WELCOME' | 'INVOICE') => {
    if (!testTo.trim()) {
      toast.error('Enter recipient email address');
      return;
    }
    try {
      await adminFetch('/admin/emails/test', token, {
        method: 'POST',
        body: JSON.stringify({ toEmail: testTo.trim(), template }),
      });
      toast.success(`Triggered ${template} email (recorded below in Email Logs)`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed sending test email');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-fg">Broadcasts, Welcome Mails &amp; Gift Invoices</h1>
          <p className="text-sm text-muted">
            Platform notices plus live Amazon SES / SMTP logs for signup Welcome emails and Gift/PayHere Invoices.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={smtpConfigured ? 'creator' : 'default'}>
            {smtpConfigured ? 'AWS SES SMTP LIVE' : 'SMTP Preview Log Mode (Awaiting SMTP Password)'}
          </Badge>
          <Button size="sm" leftIcon="plus" onClick={() => setOpen(true)}>
            New Broadcast
          </Button>
        </div>
      </div>

      {/* Announcements list */}
      <section className="rounded-xl border border-line bg-surface-1 p-4">
        <h2 className="mb-3 text-sm font-semibold text-fg">Active Platform Announcements</h2>
        {announcements.length === 0 ? (
          <p className="text-sm text-muted">No announcements found.</p>
        ) : (
          <div className="divide-y divide-line">
            {announcements.map((a) => (
              <div key={a.id} className="py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-fg">{a.title}</span>
                  <Badge variant={a.isActive ? 'live' : 'default'}>{a.audience}</Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted">{a.body}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Email dispatch tester & logs */}
      <section className="space-y-3 rounded-xl border border-line bg-surface-1 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-fg">Transactional Email &amp; Invoice Log ({emails.length})</h2>
            <p className="text-xs text-muted">
              Every user signup triggers a WELCOME/VERIFY_EMAIL; every coin pack or gift sends an itemized INVOICE / GIFT_RECEIPT.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="email"
              value={testTo}
              onChange={(e) => setTestTo(e.target.value)}
              placeholder="test@xhare.cc"
              className={`${controlClass} h-8 max-w-[200px] text-xs`}
            />
            <Button size="sm" variant="secondary" onClick={() => triggerTestEmail('WELCOME')}>
              Test Welcome
            </Button>
            <Button size="sm" variant="secondary" onClick={() => triggerTestEmail('INVOICE')}>
              Test Gift Invoice
            </Button>
          </div>
        </div>

        {emails.length === 0 ? (
          <p className="text-xs text-muted">No outbound emails logged yet.</p>
        ) : (
          <div className="divide-y divide-line rounded-lg border border-line bg-surface-2">
            {emails.map((em) => (
              <div key={em.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={em.status === 'SENT' ? 'creator' : em.status === 'FAILED' ? 'live' : 'default'}>
                      {em.status}
                    </Badge>
                    <Badge variant="default">{em.template}</Badge>
                    <span className="font-semibold text-fg">{em.subject}</span>
                  </div>
                  <p className="mt-0.5 text-muted">
                    To: {em.toEmail} · Provider: {em.provider} · <TimeAgo iso={em.createdAt} />
                  </p>
                </div>
                {em.htmlBody && (
                  <Button size="sm" variant="ghost" onClick={() => setPreviewEmail(em)}>
                    Preview HTML
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal open={open} onClose={() => setOpen(false)} title="Publish Platform Broadcast" size="sm">
        <form onSubmit={createAnnouncement} className="space-y-3">
          <FormField label="Headline" htmlFor="ann-title" required>
            <input id="ann-title" value={title} onChange={(e) => setTitle(e.target.value)} className={controlClass} />
          </FormField>
          <FormField label="Message" htmlFor="ann-body" required>
            <textarea id="ann-body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} className={controlClass} />
          </FormField>
          <div>
            <label htmlFor="ann-audience" className="mb-1 block text-xs font-semibold text-muted">Audience</label>
            <Select id="ann-audience" value={audience} options={AUDIENCE_OPTIONS} onChange={setAudience} />
          </div>
          <Button type="submit" fullWidth>Publish</Button>
        </form>
      </Modal>

      <Modal
        open={Boolean(previewEmail)}
        onClose={() => setPreviewEmail(null)}
        title={previewEmail?.subject ?? 'Email Preview'}
        size="lg"
      >
        {previewEmail?.htmlBody && (
          <iframe
            title="Email HTML preview"
            srcDoc={previewEmail.htmlBody}
            className="h-[420px] w-full rounded-lg border border-line bg-black"
          />
        )}
      </Modal>
    </div>
  );
}
