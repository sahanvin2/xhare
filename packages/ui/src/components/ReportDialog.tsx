'use client';

import { useEffect, useState } from 'react';
import { cn } from '../cn';
import { Button } from './Button';
import { Modal } from './Modal';

export interface ReportReason {
  id: string;
  label: string;
  description?: string;
}

export interface ReportDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (reasonId: string, notes: string) => void;
  reasons: ReportReason[];
  /** What is being reported (e.g. "this video"). */
  targetLabel?: string;
  title?: string;
  loading?: boolean;
}

/**
 * Report dialog: a list of reason categories plus an optional notes field,
 * submitted with a reason id and note text.
 */
export function ReportDialog({
  open,
  onClose,
  onSubmit,
  reasons,
  targetLabel = 'this content',
  title = 'Report',
  loading = false,
}: ReportDialogProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (open) {
      setSelected(null);
      setNotes('');
    }
  }, [open]);

  const handleSubmit = () => {
    if (!selected) return;
    onSubmit(selected, notes.trim());
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={`Why are you reporting ${targetLabel}?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleSubmit} disabled={!selected || loading} loading={loading}>
            Submit report
          </Button>
        </>
      }
    >
      <div role="radiogroup" aria-label="Report reasons" className="flex flex-col gap-2">
        {reasons.map((reason) => {
          const checked = selected === reason.id;
          return (
            <label
              key={reason.id}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors',
                checked ? 'border-primary bg-primary/10' : 'border-line bg-surface-2 hover:bg-surface-1',
              )}
            >
              <input
                type="radio"
                name="report-reason"
                value={reason.id}
                checked={checked}
                onChange={() => setSelected(reason.id)}
                className="mt-0.5 accent-primary"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-fg">{reason.label}</span>
                {reason.description && (
                  <span className="block text-xs text-muted">{reason.description}</span>
                )}
              </span>
            </label>
          );
        })}
      </div>

      <div className="mt-4">
        <label htmlFor="report-notes" className="mb-1 block text-sm font-medium text-fg">
          Additional details (optional)
        </label>
        <textarea
          id="report-notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={3}
          placeholder="Describe the issue..."
          className="w-full resize-none rounded-md border border-line bg-surface-2 px-3 py-2 text-sm text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
        />
      </div>
    </Modal>
  );
}