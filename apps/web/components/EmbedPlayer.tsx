'use client';

import { useEffect, useRef } from 'react';
import Hls from 'hls.js';

import { Icon, adaptiveHlsConfig, attachAdaptiveHls, attachNativeAdaptive } from '@xhare/ui';

interface EmbedPlayerProps {
  src: string;
  poster?: string;
  title: string;
}

/**
 * Minimal embeddable player used by the `/embed/:id` iframe surface. Uses
 * hls.js for Bunny Stream HLS manifests and falls back to a native `<video>`
 * element for progressive sources (e.g. MP4). Renders full-bleed with no
 * surrounding chrome so it can be embedded by other sites.
 */
export function EmbedPlayer({ src, poster, title }: EmbedPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (src.includes('.m3u8') && Hls.isSupported()) {
      const hls = new Hls(adaptiveHlsConfig());
      const cleanupAdaptive = attachAdaptiveHls(hls);
      hls.loadSource(src);
      hls.attachMedia(video);
      return () => {
        cleanupAdaptive();
        hls.destroy();
      };
    }

    if (src.includes('.m3u8') && video.canPlayType('application/vnd.apple.mpegurl')) {
      return attachNativeAdaptive(video, src);
    }
    video.src = src;
    return undefined;
  }, [src]);

  return (
    <div className="flex h-[100dvh] w-full items-center justify-center bg-black">
      <video
        ref={videoRef}
        controls
        playsInline
        poster={poster}
        aria-label={title}
        className="max-h-full w-full object-contain"
      />
      <a
        href={`/video/${title}`}
        aria-label="Watch on Xhare"
        className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-black/90"
      >
        <Icon name="play" size="sm" />
        Watch on Xhare
      </a>
    </div>
  );
}
