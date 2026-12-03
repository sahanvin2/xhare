import type { TrackerZone } from '@swarmcloud/hls';

export const SWARM_CLOUD_TOKEN = 's4M7sW3Dg';
export const SWARM_CLOUD_ZONE = 'hk' as TrackerZone;

export interface SwarmCloudVideoMeta {
  src: string;
  durationMs?: number;
  viewCount?: number;
  isLive?: boolean;
  mode?: string;
}

export function isHlsUrl(src: string): boolean {
  return src.toLowerCase().includes('.m3u8');
}

export function isLongFormVideo(meta: SwarmCloudVideoMeta): boolean {
  if (meta.isLive) return true;
  if ((meta.durationMs ?? 0) >= 60_000) return true;
  if (meta.mode === 'watch' && ((meta.durationMs ?? 0) <= 0 || (meta.durationMs ?? 0) >= 45_000)) {
    return true;
  }
  return false;
}

/**
 * Smart Hybrid SwarmCloud Policy for Web:
 * - Fresh/low-traffic Shorts (< 60s): 0ms direct Bunny Volume CDN.
 * - Long-form videos (>= 60s, movies, 20-30m episodes), Watch theater, LIVE streams,
 *   and viral high-concurrency Shorts (>= 100 views or >= 35s with >= 50 views): P2P mesh.
 */
export function shouldUseSwarmCloud(meta: SwarmCloudVideoMeta): boolean {
  if (!isHlsUrl(meta.src)) return false;
  if (isLongFormVideo(meta)) return true;
  const duration = meta.durationMs ?? 0;
  const views = meta.viewCount ?? 0;
  if (duration >= 35_000 && views >= 50) return true;
  if (views >= 100) return true;
  return false;
}

/**
 * Normalizes Bunny proxy URLs (`/api/v1/media/bunny?path=...`) and direct Bunny CDN URLs
 * into a single canonical SwarmCloud channel ID so Web, `/mobile/`, and Android APK share one swarm.
 */
export function canonicalHlsChannelId(src: string): string {
  try {
    const parsed = new URL(src, typeof window !== 'undefined' ? window.location.origin : 'https://xhare.cc');
    const bunnyPath = parsed.searchParams.get('path');
    if (bunnyPath) {
      const clean = bunnyPath.replace(/^\/+/, '');
      const idx = clean.indexOf('/playlist.m3u8');
      return `xhare-${idx > 0 ? clean.slice(0, idx) : clean}`;
    }
    const cleanPath = parsed.pathname.replace(/^\/+/, '');
    const idx = cleanPath.indexOf('/playlist.m3u8');
    return `xhare-${idx > 0 ? cleanPath.slice(0, idx) : cleanPath}`;
  } catch {
    return `xhare-${src.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 64)}`;
  }
}

type AttachFn = (hlsInstance: unknown, meta: SwarmCloudVideoMeta) => (() => void) | undefined;

declare global {
  interface Window {
    __xhareAttachP2p?: AttachFn;
  }
}

let registered = false;

/**
 * Registers the client-side SwarmCloud WebRTC engine hook used by `@xhare/ui`'s `VerticalPlayer`.
 * Lazy-imports `@swarmcloud/hls` in the browser so SSR never loads WebRTC globals.
 */
export function registerGlobalXhareP2p(): void {
  if (typeof window === 'undefined' || registered) return;
  registered = true;

  let P2pEngineCtor: typeof import('@swarmcloud/hls').default | null = null;
  let loadingCtor = false;

  const loadCtor = () => {
    if (P2pEngineCtor || loadingCtor) return;
    loadingCtor = true;
    void import('@swarmcloud/hls')
      .then((mod) => {
        P2pEngineCtor = mod.default;
      })
      .catch(() => {
        loadingCtor = false;
      });
  };

  window.__xhareAttachP2p = (hlsInstance: unknown, meta: SwarmCloudVideoMeta) => {
    if (!shouldUseSwarmCloud(meta)) return undefined;
    if (!P2pEngineCtor) {
      loadCtor();
      return undefined;
    }
    try {
      if (!P2pEngineCtor.isSupported()) return undefined;
      const longForm = isLongFormVideo(meta);
      const engine = new P2pEngineCtor({
        hlsjsInstance: hlsInstance,
        token: SWARM_CLOUD_TOKEN,
        trackerZone: SWARM_CLOUD_ZONE,
        live: Boolean(meta.isLive),
        useDiskCache: true,
        diskCacheLimit: { pc: 512 * 1024 * 1024, mobile: 128 * 1024 * 1024 },
        memoryCacheLimit: { pc: 128 * 1024 * 1024, mobile: 64 * 1024 * 1024 },
        startFromSegmentOffset: longForm ? 1 : 2,
        useHttpRange: true,
        channelId: () => canonicalHlsChannelId(meta.src),
        logLevel: false,
      });
      return () => {
        try {
          engine.destroy();
        } catch {}
      };
    } catch {
      return undefined;
    }
  };

  // Warm the lightweight WebRTC module asynchronously right after mount so the first long video uses P2P.
  loadCtor();
}
