'use client';

import { useMemo, useState } from 'react';

import { Button, Icon } from '@xhare/ui';

import { cn } from '@/lib/utils';

interface SchedulePickerProps {
  id?: string;
  value: string;
  onChange: (isoString: string) => void;
  compact?: boolean;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
const MONTHS = [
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
] as const;

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const QUICK_MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] as const;

function parseOrDefaultDate(value: string): Date {
  if (value) {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const fallback = new Date(Date.now() + 60 * 60 * 1000);
  fallback.setSeconds(0, 0);
  const rem = fallback.getMinutes() % 5;
  if (rem !== 0) fallback.setMinutes(fallback.getMinutes() + (5 - rem));
  return fallback;
}

/**
 * Modern custom Calendar + interactive 12-hour Analog & Grid Clock Scheduler.
 * Guarantees crisp Black & White contrast in both themes and stays safely visible
 * without OS popup clipping.
 */
export function SchedulePicker({ id, value, onChange, compact = false }: SchedulePickerProps) {
  const initialDate = useMemo(() => parseOrDefaultDate(value), [value]);
  const [open, setOpen] = useState(false);
  const [compactTab, setCompactTab] = useState<'date' | 'time'>('date');

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [selectedDay, setSelectedDay] = useState(
    new Date(initialDate.getFullYear(), initialDate.getMonth(), initialDate.getDate()),
  );

  const initHours24 = initialDate.getHours();
  const [hour12, setHour12] = useState<number>(() => {
    const h = initHours24 % 12;
    return h === 0 ? 12 : h;
  });
  const [minute, setMinute] = useState<number>(initialDate.getMinutes());
  const [ampm, setAmpm] = useState<'AM' | 'PM'>(initHours24 >= 12 ? 'PM' : 'AM');

  const combinedDate = useMemo(() => {
    let h24 = hour12 % 12;
    if (ampm === 'PM') h24 += 12;
    return new Date(
      selectedDay.getFullYear(),
      selectedDay.getMonth(),
      selectedDay.getDate(),
      h24,
      minute,
      0,
      0,
    );
  }, [selectedDay, hour12, minute, ampm]);

  const isInPast = combinedDate.getTime() <= Date.now() + 60_000;

  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startOffset = firstOfMonth.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ date: Date; inMonth: boolean }> = [];

    for (let i = startOffset - 1; i >= 0; i--) {
      cells.push({ date: new Date(viewYear, viewMonth, -i), inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ date: new Date(viewYear, viewMonth, d), inMonth: true });
    }
    while (cells.length < 42) {
      const nextDay = cells.length - (startOffset + daysInMonth) + 1;
      cells.push({ date: new Date(viewYear, viewMonth + 1, nextDay), inMonth: false });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const todayFloor = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  }, []);

  const syncFromDate = (target: Date) => {
    setViewYear(target.getFullYear());
    setViewMonth(target.getMonth());
    setSelectedDay(new Date(target.getFullYear(), target.getMonth(), target.getDate()));
    const h24 = target.getHours();
    setHour12(h24 % 12 === 0 ? 12 : h24 % 12);
    setMinute(target.getMinutes());
    setAmpm(h24 >= 12 ? 'PM' : 'AM');
    onChange(target.toISOString());
  };

  const applyPreset = (type: '1h' | 'tonight' | 'tomorrow' | '3d') => {
    const d = new Date();
    d.setSeconds(0, 0);
    if (type === '1h') {
      d.setTime(d.getTime() + 60 * 60 * 1000);
    } else if (type === 'tonight') {
      d.setHours(20, 0, 0, 0);
      if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
    } else if (type === 'tomorrow') {
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
    } else {
      d.setDate(d.getDate() + 3);
      d.setHours(18, 0, 0, 0);
    }
    syncFromDate(d);
  };

  const formattedSummary = useMemo(() => {
    if (!value) return 'Pick date & time for publish';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return 'Pick date & time for publish';
    return d.toLocaleString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }, [value]);

  const handAngleDeg = ((hour12 % 12) * 30) - 90;

  return (
    <div className="space-y-3">
      <button
        id={id}
        type="button"
        onClick={() => setOpen((p) => !p)}
        className={cn(
          'flex h-12 w-full items-center justify-between rounded-2xl border px-4 text-left text-sm transition-all',
          open
            ? 'border-primary ring-2 ring-primary/25'
            : 'border-line hover:border-primary/60',
          'bg-surface-2 text-fg',
        )}
      >
        <span className="flex items-center gap-2.5 truncate">
          <Icon name="clock" size="sm" className="shrink-0 text-primary" />
          <span className={cn('truncate font-semibold', !value && 'text-muted')}>
            {formattedSummary}
          </span>
        </span>
        <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-primary">
          {open ? 'Hide' : value ? 'Change' : 'Choose'}
        </span>
      </button>

      {open && (
        <div
          style={{
            backgroundColor: 'var(--menu-bg)',
            color: 'var(--menu-text)',
            borderColor: 'var(--menu-border)',
          }}
          className="rounded-3xl border p-4 sm:p-5 shadow-2xl space-y-4"
        >
          {/* Quick Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted mr-1">
              Quick pick:
            </span>
            {[
              { id: '1h' as const, label: 'In 1 hour' },
              { id: 'tonight' as const, label: 'Tonight 8 PM' },
              { id: 'tomorrow' as const, label: 'Tomorrow 9 AM' },
              { id: '3d' as const, label: 'In 3 days' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className="rounded-full border border-line bg-surface-2 px-3 py-1 text-xs font-semibold text-fg hover:border-primary hover:text-primary transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>

          {compact && (
            <div className="flex rounded-xl border border-line bg-surface-2 p-1 sm:hidden">
              <button
                type="button"
                onClick={() => setCompactTab('date')}
                className={cn(
                  'flex-1 rounded-lg py-1.5 text-xs font-bold transition-colors',
                  compactTab === 'date' ? 'bg-primary text-white shadow' : 'text-muted hover:text-fg',
                )}
              >
                Pick Date
              </button>
              <button
                type="button"
                onClick={() => setCompactTab('time')}
                className={cn(
                  'flex-1 rounded-lg py-1.5 text-xs font-bold transition-colors',
                  compactTab === 'time' ? 'bg-primary text-white shadow' : 'text-muted hover:text-fg',
                )}
              >
                Pick Time
              </button>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {/* Monthly Calendar */}
            <div className={cn('rounded-2xl border border-line bg-surface-1 p-3', compact && compactTab !== 'date' && 'hidden sm:block')}>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="whitespace-nowrap text-sm font-bold text-fg">
                  {MONTHS[viewMonth]} {viewYear}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Previous month"
                    onClick={() => {
                      if (viewMonth === 0) {
                        setViewMonth(11);
                        setViewYear((y) => y - 1);
                      } else {
                        setViewMonth((m) => m - 1);
                      }
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-line text-fg hover:bg-surface-2"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    aria-label="Next month"
                    onClick={() => {
                      if (viewMonth === 11) {
                        setViewMonth(0);
                        setViewYear((y) => y + 1);
                      } else {
                        setViewMonth((m) => m + 1);
                      }
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-line text-fg hover:bg-surface-2"
                  >
                    ›
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
                {WEEKDAYS.map((wd) => (
                  <span key={wd} className="text-[11px] font-bold text-muted py-1">
                    {wd}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {calendarDays.map(({ date, inMonth }, idx) => {
                  const isPastDay = date.getTime() < todayFloor;
                  const isSelected =
                    date.getFullYear() === selectedDay.getFullYear() &&
                    date.getMonth() === selectedDay.getMonth() &&
                    date.getDate() === selectedDay.getDate();

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={isPastDay}
                      onClick={() => {
                        setSelectedDay(date);
                        setViewYear(date.getFullYear());
                        setViewMonth(date.getMonth());
                      }}
                      className={cn(
                        'flex h-8 w-full items-center justify-center rounded-lg text-xs font-semibold transition-all',
                        isPastDay && 'opacity-25 cursor-not-allowed',
                        !isPastDay && !isSelected && inMonth && 'text-fg hover:bg-surface-2',
                        !isPastDay && !isSelected && !inMonth && 'text-muted hover:bg-surface-2',
                        isSelected && 'bg-primary text-white font-bold shadow-md shadow-primary/30',
                      )}
                    >
                      {date.getDate()}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Interactive Clock Dial & Digital Minute Stepper */}
            <div className={cn('flex flex-col justify-between rounded-2xl border border-line bg-surface-1 p-3 space-y-2.5', compact && compactTab !== 'time' && 'hidden sm:flex')}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted">Time</p>
                  <p className="whitespace-nowrap text-xl sm:text-2xl font-black tabular-nums text-fg tracking-tight">
                    {String(hour12).padStart(2, '0')}:{String(minute).padStart(2, '0')}
                  </p>
                </div>

                {/* AM / PM Segmented Switch */}
                <div className="flex shrink-0 rounded-full border border-line bg-surface-2 p-0.5">
                  {(['AM', 'PM'] as const).map((period) => (
                    <button
                      key={period}
                      type="button"
                      onClick={() => setAmpm(period)}
                      className={cn(
                        'rounded-full px-2.5 py-1 text-xs font-bold transition-colors',
                        ampm === period ? 'bg-primary text-white shadow' : 'text-muted hover:text-fg',
                      )}
                    >
                      {period}
                    </button>
                  ))}
                </div>
              </div>

              {/* Circular Analog Hour Dial */}
              <div className="mx-auto relative h-36 w-36 sm:h-40 sm:w-40 rounded-full border border-line bg-surface-2 flex items-center justify-center">
                {/* Clock Center Dot */}
                <div className="h-2.5 w-2.5 rounded-full bg-primary z-20" />
                {/* Analog Hour Hand */}
                <div
                  style={{
                    transform: `rotate(${handAngleDeg}deg)`,
                    transformOrigin: 'left center',
                    left: '50%',
                    top: 'calc(50% - 1px)',
                    width: '44px',
                  }}
                  className="pointer-events-none absolute h-0.5 rounded-full bg-primary z-10 transition-transform duration-200"
                />
                {HOURS_12.map((h, i) => {
                  const angle = (i * 30 - 90) * (Math.PI / 180);
                  const r = 60;
                  const x = Math.cos(angle) * r;
                  const y = Math.sin(angle) * r;
                  const active = hour12 === h;
                  return (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setHour12(h)}
                      style={{
                        transform: `translate(${x}px, ${y}px)`,
                      }}
                      className={cn(
                        'absolute h-7 w-7 rounded-full text-xs font-bold flex items-center justify-center transition-all z-20',
                        active
                          ? 'bg-primary text-white shadow-md scale-110'
                          : 'text-fg hover:bg-surface-3',
                      )}
                    >
                      {h}
                    </button>
                  );
                })}
              </div>

              {/* Minute Selection Grid + Fine Stepper */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted">
                  <span>Minutes</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setMinute((m) => (m === 0 ? 59 : m - 1))}
                      className="rounded border border-line bg-surface-2 px-1.5 py-0.5 text-fg hover:border-primary"
                    >
                      -1m
                    </button>
                    <button
                      type="button"
                      onClick={() => setMinute((m) => (m === 59 ? 0 : m + 1))}
                      className="rounded border border-line bg-surface-2 px-1.5 py-0.5 text-fg hover:border-primary"
                    >
                      +1m
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {QUICK_MINUTES.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMinute(m)}
                      className={cn(
                        'rounded-lg py-1 text-[11px] font-bold tabular-nums transition-colors',
                        minute === m
                          ? 'bg-primary text-white'
                          : 'bg-surface-2 text-fg hover:bg-surface-3',
                      )}
                    >
                      :{String(m).padStart(2, '0')}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {isInPast && (
            <p className="text-xs font-semibold text-danger">
              Selected schedule time must be at least 1 minute in the future.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <span className="text-xs text-muted">
              Will publish: <strong className="text-fg">{combinedDate.toLocaleString()}</strong>
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
              >
                Clear
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isInPast}
                onClick={() => {
                  onChange(combinedDate.toISOString());
                  setOpen(false);
                }}
              >
                Apply Schedule
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
