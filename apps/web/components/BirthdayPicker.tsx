'use client';

import { useId, useMemo } from 'react';
import { Select } from '@xhare/ui';
import type { SelectOption } from '@xhare/ui';
import { cn } from '@/lib/utils';

export interface BirthdayPickerProps {
  value?: string; // Format: YYYY-MM-DD
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  id?: string;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTH_OPTIONS: SelectOption[] = MONTH_NAMES.map((name, idx) => {
  const num = String(idx + 1).padStart(2, '0');
  return { value: num, label: name };
});

const CURRENT_YEAR = new Date().getFullYear();
const MIN_AGE = 13;
const MAX_YEAR = CURRENT_YEAR - MIN_AGE;
const MIN_YEAR = 1920;

const YEAR_OPTIONS: SelectOption[] = Array.from(
  { length: MAX_YEAR - MIN_YEAR + 1 },
  (_, i) => {
    const y = String(MAX_YEAR - i);
    return { value: y, label: y };
  },
);

function getDaysInMonth(yearStr?: string, monthStr?: string): number {
  const y = yearStr ? parseInt(yearStr, 10) : 2000;
  const m = monthStr ? parseInt(monthStr, 10) : 1;
  if (isNaN(y) || isNaN(m)) return 31;
  return new Date(y, m, 0).getDate();
}

/**
 * Reusable curved dark theme Birthday Picker with 3 custom Select dropdowns:
 * Month, Day, and Year. Replaces ugly native browser OS calendar popups with
 * sleek, consistent XHARE UI dropdowns.
 */
export function BirthdayPicker({
  value = '',
  onChange,
  disabled = false,
  className,
  id,
}: BirthdayPickerProps) {
  const generatedId = useId();
  const baseId = id || generatedId;

  // Parse YYYY-MM-DD
  const [yearVal, monthVal, dayVal] = useMemo(() => {
    if (!value || typeof value !== 'string') return ['', '', ''];
    const parts = value.split('T')[0]?.split('-') ?? [];
    if (parts.length === 3) {
      return [parts[0] || '', parts[1] || '', parts[2] || ''];
    }
    return ['', '', ''];
  }, [value]);

  const maxDays = useMemo(() => getDaysInMonth(yearVal, monthVal), [yearVal, monthVal]);

  const dayOptions: SelectOption[] = useMemo(() => {
    return Array.from({ length: maxDays }, (_, i) => {
      const d = String(i + 1).padStart(2, '0');
      return { value: d, label: String(i + 1) };
    });
  }, [maxDays]);

  const emitChange = (newYear: string, newMonth: string, newDay: string) => {
    if (!newYear && !newMonth && !newDay) {
      onChange('');
      return;
    }
    // Auto-adjust day if it exceeds the new month's days
    let validDay = newDay;
    if (validDay && newMonth) {
      const days = getDaysInMonth(newYear || '2000', newMonth);
      if (parseInt(validDay, 10) > days) {
        validDay = String(days).padStart(2, '0');
      }
    }
    if (newYear && newMonth && validDay) {
      onChange(`${newYear}-${newMonth}-${validDay}`);
    } else if (newYear || newMonth || validDay) {
      // Partial selection formatted with fallbacks or standard partial
      const y = newYear || '2000';
      const m = newMonth || '01';
      const d = validDay || '01';
      onChange(`${y}-${m}-${d}`);
    }
  };

  const handleMonthChange = (m: string) => {
    emitChange(yearVal, m, dayVal);
  };

  const handleDayChange = (d: string) => {
    emitChange(yearVal, monthVal, d);
  };

  const handleYearChange = (y: string) => {
    emitChange(y, monthVal, dayVal);
  };

  return (
    <div
      id={baseId}
      className={cn('grid grid-cols-3 gap-2 sm:gap-3 w-full', className)}
    >
      <div>
        <Select
          id={`${baseId}-month`}
          value={monthVal}
          onChange={handleMonthChange}
          options={MONTH_OPTIONS}
          placeholder="Month"
          disabled={disabled}
          aria-label="Birth month"
        />
      </div>

      <div>
        <Select
          id={`${baseId}-day`}
          value={dayVal}
          onChange={handleDayChange}
          options={dayOptions}
          placeholder="Day"
          disabled={disabled}
          aria-label="Birth day"
        />
      </div>

      <div>
        <Select
          id={`${baseId}-year`}
          value={yearVal}
          onChange={handleYearChange}
          options={YEAR_OPTIONS}
          placeholder="Year"
          disabled={disabled}
          aria-label="Birth year"
        />
      </div>
    </div>
  );
}
