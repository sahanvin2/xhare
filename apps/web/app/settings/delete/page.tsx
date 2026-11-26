'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { Button, ConfirmDialog, FormField, Select, type SelectOption, useToast } from '@xhare/ui';

import { SettingsCard } from '@/components/SettingsCard';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';

const DELETION_REASONS: SelectOption[] = [
  { value: 'break', label: 'Taking a temporary break', description: 'Just need some time off' },
  { value: 'privacy', label: 'Privacy concerns', description: 'Worried about data and privacy' },
  { value: 'distracting', label: 'Too distracting', description: 'Spending too much time on the app' },
  { value: 'second_account', label: 'Created a second account', description: 'Consolidating to another username' },
  { value: 'content', label: 'Not finding content I enjoy', description: 'Recommendations are not relevant' },
  { value: 'other', label: 'Another reason', description: 'Prefer not to say' },
];

/**
 * Delete account: reason survey, 30-day grace-period explanation, and confirmation flow.
 */
export default function DeleteAccountPage() {
  const router = useRouter();
  const toast = useToast();
  const logout = useAuth((state) => state.logout);
  const accessToken = useAuth((state) => state.accessToken);
  const ensureAccessToken = useAuth((state) => state.ensureAccessToken);
  const [reason, setReason] = useState('break');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const confirmDelete = async () => {
    setConfirmOpen(false);
    const token = accessToken || (await ensureAccessToken());
    if (token) {
      await fetch(`${getApiBase()}/users/me/delete-account`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason }),
      }).catch(() => {});
    }
    logout();
    toast.success('Your account has been deactivated and scheduled for deletion (30-day recovery window).');
    router.push('/');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-danger">Delete account</h1>
        <p className="text-sm text-muted">Permanently delete your profile, videos, and platform data.</p>
      </div>

      <SettingsCard
        title="Reason for leaving"
        description="Your feedback helps us make Xhare better for everyone."
      >
        <FormField label="Why are you deleting your account?" htmlFor="delete-reason">
          <Select
            id="delete-reason"
            value={reason}
            options={DELETION_REASONS}
            onChange={setReason}
            aria-label="Account deletion reason"
          />
        </FormField>
      </SettingsCard>

      <SettingsCard
        title="What happens when you delete your account"
        description="Please read these terms carefully before proceeding."
      >
        <div className="rounded-2xl border border-danger/30 bg-danger/5 p-4 mb-4">
          <p className="text-sm font-semibold text-danger">30-Day Cancellation Window</p>
          <p className="mt-1 text-xs text-muted leading-relaxed">
            Your account is hidden immediately. If you change your mind, simply log back in with your username and password within 30 days to instantly restore your content and followers.
          </p>
        </div>

        <ul className="list-inside list-disc space-y-2 text-sm text-muted">
          <li>Your profile, public videos, and comments will become invisible right away.</li>
          <li>Unspent coin balances and wallet funds will be forfeited upon final deletion.</li>
          <li>After 30 days, all account data is permanently erased and cannot be recovered.</li>
        </ul>

        <div className="mt-6 pt-2 border-t border-line/60">
          <Button variant="danger" size="md" onClick={() => setConfirmOpen(true)}>
            Delete my account
          </Button>
        </div>
      </SettingsCard>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={confirmDelete}
        title="Are you absolutely sure?"
        description="Your profile and videos will be hidden immediately and scheduled for permanent deletion in 30 days."
        confirmText="Yes, delete my account"
        danger
      />
    </div>
  );
}
