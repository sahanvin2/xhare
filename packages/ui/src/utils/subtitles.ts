export interface SubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

function parseTimestampToSeconds(raw: string): number {
  const clean = raw.trim().replace(',', '.').split(/\s+/)[0] ?? '';
  const parts = clean.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) {
    return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  }
  if (parts.length === 2) {
    return parts[0]! * 60 + parts[1]!;
  }
  return parts[0] ?? 0;
}

/**
 * Parses standard `.srt` (SubRip) or `.vtt` (WebVTT) text content into sorted
 * subtitle cues for synchronized rendering in Xhare video players.
 */
export function parseSubtitleText(content: string): SubtitleCue[] {
  const normalized = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const blocks = normalized.split(/\n\s*\n/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0);
    if (lines.length === 0) continue;
    if (lines[0]!.startsWith('WEBVTT') || lines[0]!.startsWith('NOTE') || lines[0]!.startsWith('STYLE')) {
      continue;
    }

    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;

    const timingLine = lines[arrowIdx]!;
    const [startRaw, endRaw] = timingLine.split('-->');
    if (!startRaw || !endRaw) continue;

    const startSec = parseTimestampToSeconds(startRaw);
    const endSec = parseTimestampToSeconds(endRaw);
    if (endSec <= startSec) continue;

    const text = lines
      .slice(arrowIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();

    if (text) {
      cues.push({ startSec, endSec, text });
    }
  }

  return cues.sort((a, b) => a.startSec - b.startSec);
}

/** Returns the active subtitle text for `currentTimeSec`, if any cue covers it. */
export function findActiveSubtitleCue(cues: SubtitleCue[], currentTimeSec: number): string | null {
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i]!;
    if (currentTimeSec >= cue.startSec && currentTimeSec <= cue.endSec) {
      return cue.text;
    }
  }
  return null;
}
