export interface StreamLevel { width: number; height: number }
export interface AdaptiveHls {
  levels?: StreamLevel[];
  startLevel?: number;
  nextAutoLevel?: number;
  nextLevel?: number;
  autoLevelCapping?: number;
  on?(event: string, callback: (...args: any[]) => void): void;
  off?(event: string, callback: (...args: any[]) => void): void;
  recoverMediaError?(): void;
  startLoad?(): void;
}

interface ConnectionHints {
  saveData?: boolean;
  effectiveType?: string;
  downlink?: number;
}

export function connectionTarget(hints?: ConnectionHints): number {
  if (hints?.saveData || /(^|-)2g$/.test(hints?.effectiveType || '') ||
      (typeof hints?.downlink === 'number' && hints.downlink < 0.7)) return 240;
  if (hints?.effectiveType === '3g' ||
      (typeof hints?.downlink === 'number' && hints.downlink < 1.8)) return 360;
  return 480;
}

export function shortSide(level: StreamLevel): number {
  return Math.min(level.width || level.height, level.height || level.width);
}

export function levelAtOrBelow(levels: StreamLevel[], target: number): number {
  const sorted = levels.map((level, index) => ({ index, size: shortSide(level) }))
    .filter((level) => level.size > 0).sort((a, b) => a.size - b.size);
  return [...sorted].reverse().find((level) => level.size <= target)?.index ?? sorted[0]?.index ?? -1;
}

function currentHints(): ConnectionHints | undefined {
  return typeof navigator === 'undefined' ? undefined :
    (navigator as Navigator & { connection?: ConnectionHints }).connection;
}

export interface AdaptiveHlsConfigOptions {
  /** Allow up to 720p Auto with deeper ABR buffer for long-form & Watch videos. */
  highBitrate?: boolean;
}

export function adaptiveHlsConfig(opts?: AdaptiveHlsConfigOptions): Record<string, unknown> {
  const target = connectionTarget(currentHints());
  const high = Boolean(opts?.highBitrate);
  return {
    enableWorker: true,
    startLevel: -1,
    testBandwidth: false,
    abrEwmaDefaultEstimate:
      target === 240 ? (high ? 450_000 : 400_000) : target === 360 ? (high ? 1_000_000 : 850_000) : (high ? 2_600_000 : 1_800_000),
    abrBandWidthFactor: 0.8,
    abrBandWidthUpFactor: high ? 0.72 : 0.65,
    maxStarvationDelay: 2,
    maxLoadingDelay: 2,
    maxBufferLength: high ? 24 : 20,
    maxMaxBufferLength: high ? 48 : 40,
    backBufferLength: high ? 20 : 15,
  };
}

/** Auto caps at maxAutoResolution (720p on long/Watch, 480p on feed Shorts); explicit picks uncap. */
export function attachAdaptiveHls(
  hls: AdaptiveHls,
  onLevels?: (levels: StreamLevel[]) => void,
  maxAutoResolution = 480,
): () => void {
  let recoveries = 0;
  const onManifest = () => {
    const levels = hls.levels || [];
    const hintTarget = connectionTarget(currentHints());
    const startTarget = hintTarget >= 480 ? maxAutoResolution : Math.min(hintTarget, maxAutoResolution);
    hls.autoLevelCapping = levelAtOrBelow(levels, maxAutoResolution);
    hls.startLevel = levelAtOrBelow(levels, startTarget);
    hls.nextAutoLevel = hls.startLevel;
    onLevels?.(levels);
  };
  const onError = (_event: string, data: { fatal?: boolean; type?: string }) => {
    if (!data.fatal || recoveries++ >= 2) return;
    if (data.type === 'mediaError') hls.recoverMediaError?.();
    else if (data.type === 'networkError') hls.startLoad?.();
  };
  hls.on?.('hlsManifestParsed', onManifest);
  hls.on?.('hlsError', onError);
  return () => {
    hls.off?.('hlsManifestParsed', onManifest);
    hls.off?.('hlsError', onError);
  };
}

export interface NativeVariant extends StreamLevel { src: string }

export function parseMasterPlaylist(text: string, masterUrl: string): NativeVariant[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const variants: NativeVariant[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i]!.startsWith('#EXT-X-STREAM-INF:')) continue;
    const match = /RESOLUTION=(\d+)x(\d+)/i.exec(lines[i]!);
    const relative = lines.slice(i + 1).find((line) => line && !line.startsWith('#'));
    if (!match || !relative) continue;
    const url = new URL(relative, masterUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
    variants.push({ width: Number(match[1]), height: Number(match[2]), src: url.href });
  }
  return variants;
}

/** Native HLS fallback (Safari): use actual variants and step down on sustained waiting. */
export function attachNativeAdaptive(
  video: HTMLVideoElement, masterUrl: string, onVariants?: (variants: NativeVariant[]) => void,
): () => void {
  const abort = new AbortController();
  let variants: NativeVariant[] = [];
  let current = -1;
  let waitTimer: ReturnType<typeof setTimeout> | undefined;
  let restore: (() => void) | undefined;
  const switchTo = (index: number) => {
    const variant = variants[index];
    if (!variant || index === current) return;
    const time = video.currentTime || 0;
    const resume = !video.paused;
    const rate = video.playbackRate;
    if (restore) video.removeEventListener('loadedmetadata', restore);
    restore = () => {
      video.currentTime = time;
      video.playbackRate = rate;
      if (resume) void video.play().catch(() => {});
    };
    video.addEventListener('loadedmetadata', restore, { once: true });
    current = index;
    video.src = variant.src;
  };
  const waiting = () => {
    clearTimeout(waitTimer);
    waitTimer = setTimeout(() => {
      const size = variants[current] && shortSide(variants[current]!);
      if (size) switchTo(levelAtOrBelow(variants, size - 1));
    }, 1500);
  };
  const playing = () => clearTimeout(waitTimer);
  const recover = setInterval(() => {
    if (video.paused || current < 0 || video.readyState < 3) return;
    const buffered = video.buffered;
    const end = buffered.length ? buffered.end(buffered.length - 1) : 0;
    if (end - video.currentTime >= 12) switchTo(levelAtOrBelow(variants, connectionTarget(currentHints())));
  }, 30_000);
  video.addEventListener('waiting', waiting);
  video.addEventListener('playing', playing);
  void fetch(masterUrl, { signal: abort.signal }).then(async (response) => {
    if (!response.ok) throw new Error('Manifest unavailable');
    variants = parseMasterPlaylist(await response.text(), new URL(masterUrl, window.location.href).href);
    if (abort.signal.aborted) return;
    onVariants?.(variants);
    if (variants.length) switchTo(levelAtOrBelow(variants, connectionTarget(currentHints())));
    else video.src = masterUrl;
  }).catch(() => { if (!abort.signal.aborted) video.src = masterUrl; });
  return () => {
    abort.abort(); clearTimeout(waitTimer); clearInterval(recover);
    video.removeEventListener('waiting', waiting);
    video.removeEventListener('playing', playing);
    if (restore) video.removeEventListener('loadedmetadata', restore);
  };
}
