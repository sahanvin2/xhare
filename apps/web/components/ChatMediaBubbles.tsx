'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@xhare/ui';
import type { ChatMessageAttachment } from '@/lib/store';
import { cn } from '@/lib/utils';

let currentActiveAudio: HTMLAudioElement | null = null;

export function formatVoiceTime(secondsOrMs: number, isMs = false): string {
  const totalSec = Math.max(0, Math.round(isMs ? secondsOrMs / 1000 : secondsOrMs));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function ChatVoiceBubble({
  messageId,
  attachment,
  fromMe,
}: {
  messageId: string;
  attachment: ChatMessageAttachment;
  fromMe: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(
    attachment.durationMs && attachment.durationMs > 0 ? attachment.durationMs / 1000 : 0,
  );
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);
  const [error, setError] = useState(false);

  const bars = useMemo(() => {
    let seed = 17;
    for (let i = 0; i < messageId.length; i++) {
      seed = (seed * 31 + messageId.charCodeAt(i)) & 0x7fffffff;
    }
    const out: number[] = [];
    for (let i = 0; i < 28; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const n = (seed % 100) / 100;
      const env = Math.sin(((i + 1) / 29) * Math.PI);
      out.push(Math.max(0.22, Math.min(1, 0.24 + n * 0.56 + env * 0.25)));
    }
    return out;
  }, [messageId]);

  useEffect(() => {
    return () => {
      const el = audioRef.current;
      if (el) {
        el.pause();
        if (currentActiveAudio === el) currentActiveAudio = null;
      }
    };
  }, []);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || !attachment.url) return;
    setError(false);
    if (playing) {
      el.pause();
      return;
    }
    if (currentActiveAudio && currentActiveAudio !== el) {
      currentActiveAudio.pause();
    }
    currentActiveAudio = el;
    el.playbackRate = speed;
    try {
      await el.play();
    } catch {
      setError(true);
      setPlaying(false);
    }
  };

  const cycleSpeed = () => {
    const next: 1 | 1.5 | 2 = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

  return (
    <div className="flex w-[228px] sm:w-[252px] items-center gap-2.5 py-0.5 select-none">
      <audio
        ref={audioRef}
        src={attachment.url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
          if (currentActiveAudio === audioRef.current) currentActiveAudio = null;
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onError={() => {
          setError(true);
          setPlaying(false);
        }}
      />
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void togglePlay();
        }}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95',
          fromMe
            ? 'bg-white text-primary shadow-sm'
            : 'bg-primary text-white shadow-sm shadow-primary/30',
        )}
      >
        {playing ? (
          <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
            <rect x="6" y="5" width="4" height="14" rx="1.2" />
            <rect x="14" y="5" width="4" height="14" rx="1.2" />
          </svg>
        ) : (
          <Icon name="play" size="sm" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div
          role="slider"
          aria-label="Voice note progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
            const el = audioRef.current;
            if (!el) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
            const total = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
            if (total > 0) {
              el.currentTime = ratio * total;
              setCurrentTime(el.currentTime);
            }
            if (!playing) void togglePlay();
          }}
          className="flex h-7 cursor-pointer items-center justify-between gap-[2px]"
        >
          {bars.map((h, idx) => {
            const active = (idx / bars.length) <= progress && (playing || currentTime > 0);
            return (
              <span
                key={idx}
                style={{ height: `${Math.round(5 + h * 18)}px` }}
                className={cn(
                  'w-[2.5px] rounded-full transition-colors',
                  active
                    ? fromMe
                      ? 'bg-white'
                      : 'bg-primary'
                    : fromMe
                      ? 'bg-white/35'
                      : 'bg-muted/40',
                )}
              />
            );
          })}
        </div>
        <div
          className={cn(
            'mt-0.5 flex items-center justify-between text-[10px] font-semibold tabular-nums',
            fromMe ? 'text-white/80' : 'text-muted',
          )}
        >
          <span>
            {error
              ? 'Unavailable'
              : playing || currentTime > 0
                ? formatVoiceTime(currentTime)
                : formatVoiceTime(duration)}
          </span>
          {playing || currentTime > 0 ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                cycleSpeed();
              }}
              className={cn(
                'rounded-full px-1.5 py-0.5 text-[9.5px] font-black transition-colors',
                fromMe ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-surface-3 text-fg hover:bg-surface-2',
              )}
            >
              {speed}x
            </button>
          ) : (
            <span className="opacity-75">Voice</span>
          )}
        </div>
      </div>
    </div>
  );
}

export function ChatImageBubble({
  attachment,
  caption,
  onOpenLightbox,
}: {
  attachment: ChatMessageAttachment;
  caption?: string;
  onOpenLightbox: (url: string, caption?: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpenLightbox(attachment.url, caption);
      }}
      className="group relative block overflow-hidden rounded-xl bg-black/20 focus:outline-none"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={attachment.url}
        alt={caption || 'Shared photo'}
        loading="lazy"
        className="max-h-[300px] max-w-[260px] sm:max-w-[290px] w-auto rounded-xl object-cover transition-transform duration-200 group-hover:scale-[1.02]"
      />
    </button>
  );
}

export function ChatImageLightbox({
  src,
  caption,
  onClose,
}: {
  src: string;
  caption?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
    >
      <div className="mb-3 flex w-full max-w-4xl items-center justify-between">
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
        >
          <Icon name="download" size="sm" />
          Open original
        </a>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close photo"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
        >
          <Icon name="close" size="sm" />
        </button>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={caption || 'Photo'}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[82vh] max-w-[94vw] rounded-2xl object-contain shadow-2xl"
      />
      {caption && (
        <p
          onClick={(e) => e.stopPropagation()}
          className="mt-3 max-w-2xl text-center text-sm text-white/90"
        >
          {caption}
        </p>
      )}
    </div>
  );
}
