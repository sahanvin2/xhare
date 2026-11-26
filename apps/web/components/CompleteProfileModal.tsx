'use client';

import { useEffect, useState } from 'react';
import { Button, FormField, Modal, Select, useToast } from '@xhare/ui';
import type { SelectOption } from '@xhare/ui';
import { BirthdayPicker } from './BirthdayPicker';
import { getApiBase } from '@/lib/api-base';
import { useAuth } from '@/lib/store';

const GENDER_OPTIONS: SelectOption[] = [
  { value: 'Male', label: 'Male', description: 'He / Him' },
  { value: 'Female', label: 'Female', description: 'She / Her' },
  { value: 'Non-binary', label: 'Non-binary', description: 'They / Them' },
  { value: 'Prefer not to say', label: 'Prefer not to say', description: 'Private' },
];

const DISMISS_KEY = 'xhare_dismiss_complete_profile';

/**
 * Onboarding dialog prompted after Google sign-in (or any new account)
 * when Date of Birth and Gender have not yet been completed.
 */
export function CompleteProfileModal() {
  const me = useAuth((state) => state.me);
  const isLoggedIn = useAuth((state) => state.isLoggedIn);
  const accessToken = useAuth((state) => state.accessToken);
  const ensureAccessToken = useAuth((state) => state.ensureAccessToken);
  const updateProfile = useAuth((state) => state.updateProfile);
  const toast = useToast();

  const [open, setOpen] = useState(false);
  const [birthday, setBirthday] = useState('');
  const [gender, setGender] = useState('Prefer not to say');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoggedIn || !me?.id) {
      setOpen(false);
      return;
    }

    if (typeof window !== 'undefined' && sessionStorage.getItem(DISMISS_KEY)) {
      return;
    }

    let active = true;
    void (async () => {
      try {
        const token = accessToken || (await ensureAccessToken());
        if (!token || !active) return;

        const res = await fetch(`${getApiBase()}/users/me`, {
          credentials: 'include',
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!res.ok || !active) return;
        const json = await res.json();
        const u = json?.data ?? json;

        const existingBday = u?.profile?.birthday || u?.birthday || me?.birthday;
        const existingGender = u?.profile?.pronoun || u?.gender || me?.gender;

        // If either birthday or gender is completely unset, open the prompt
        if (!existingBday || !existingGender) {
          if (existingBday) {
            setBirthday(String(existingBday).slice(0, 10));
          }
          if (existingGender) {
            setGender(existingGender);
          }
          setOpen(true);
        }
      } catch {
        // Silently ignore network failures
      }
    })();

    return () => {
      active = false;
    };
  }, [isLoggedIn, me?.id, accessToken, ensureAccessToken, me?.birthday, me?.gender]);

  const handleClose = () => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(DISMISS_KEY, 'true');
    }
    setOpen(false);
  };

  const handleSave = async () => {
    if (!birthday) {
      toast.error('Please select your date of birth');
      return;
    }

    setSubmitting(true);
    try {
      const token = accessToken || (await ensureAccessToken());
      if (!token) {
        toast.error('Please sign in to update profile');
        setSubmitting(false);
        return;
      }

      const res = await fetch(`${getApiBase()}/users/me`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          birthday,
          gender,
          pronoun: gender,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        toast.error(errJson?.message || 'Could not save profile details');
        setSubmitting(false);
        return;
      }

      updateProfile({
        birthday,
        gender,
        pronoun: gender,
      });

      toast.success('Profile details saved! Welcome to Xhare.');
      handleClose();
    } catch {
      toast.error('Failed to save profile. Please check your connection.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Complete your profile"
      description="Help us personalize your recommendations and ensure age-appropriate community content."
      size="md"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClose}
            className="text-muted hover:text-fg rounded-full"
          >
            Skip for now
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleSave}
            disabled={submitting}
            className="rounded-full px-5"
          >
            {submitting ? 'Saving...' : 'Save & continue'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 py-2">
        <FormField
          label="Date of birth"
          htmlFor="onboarding-birthday"
          helper="Your age helps keep community discussions safe & age-appropriate."
          required
        >
          <BirthdayPicker
            id="onboarding-birthday"
            value={birthday}
            onChange={setBirthday}
          />
        </FormField>

        <FormField
          label="Gender"
          htmlFor="onboarding-gender"
          helper="Optional — helps creators understand anonymized community demographics."
        >
          <Select
            id="onboarding-gender"
            value={gender}
            onChange={setGender}
            options={GENDER_OPTIONS}
            placeholder="Select gender"
          />
        </FormField>
      </div>
    </Modal>
  );
}
