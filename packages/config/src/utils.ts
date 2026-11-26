/**
 * Pure formatting helpers shared by web and API surfaces.
 */

const COUNT_STEPS: readonly { value: number; suffix: string }[] = [
  { value: 1_000_000_000, suffix: "B" },
  { value: 1_000_000, suffix: "M" },
  { value: 1_000, suffix: "K" },
];

/**
 * Format a raw count into a compact, human-readable string.
 *
 * @example formatCount(980) -> "980"
 * @example formatCount(34500) -> "34.5K"
 * @example formatCount(1200000) -> "1.2M"
 */
export function formatCount(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const n = Math.trunc(value);
  if (n < 1000) return String(n);
  for (const step of COUNT_STEPS) {
    if (n >= step.value) {
      const scaled = n / step.value;
      const text =
        scaled >= 100 ? String(Math.round(scaled)) : scaled.toFixed(1).replace(/\.0$/, "");
      return `${text}${step.suffix}`;
    }
  }
  return String(n);
}

/**
 * Format a duration in milliseconds as `M:SS`, or `H:MM:SS` once it reaches an
 * hour.
 *
 * @example formatDuration(45000) -> "0:45"
 * @example formatDuration(3723000) -> "1:02:03"
 */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number): string => String(value).padStart(2, "0");
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${minutes}:${pad(seconds)}`;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

/**
 * Render an ISO timestamp as a compact relative label such as "just now",
 * "5m ago", or "2h ago".
 *
 * @param iso An ISO-8601 timestamp string.
 * @param now Optional reference time (defaults to the current time).
 */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const diffSeconds = Math.max(0, Math.floor((now.getTime() - then) / 1000));
  if (diffSeconds < MINUTE) return "just now";
  if (diffSeconds < HOUR) return `${Math.floor(diffSeconds / MINUTE)}m ago`;
  if (diffSeconds < DAY) return `${Math.floor(diffSeconds / HOUR)}h ago`;
  if (diffSeconds < WEEK) return `${Math.floor(diffSeconds / DAY)}d ago`;
  if (diffSeconds < MONTH) return `${Math.floor(diffSeconds / WEEK)}w ago`;
  if (diffSeconds < YEAR) return `${Math.floor(diffSeconds / MONTH)}mo ago`;
  return `${Math.floor(diffSeconds / YEAR)}y ago`;
}