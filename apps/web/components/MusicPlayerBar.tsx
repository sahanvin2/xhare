'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { Icon, useToast } from '@xhare/ui';
import { getApiBase } from '@/lib/api-base';
import { resolveMusicUrl, useMusicStore } from '@/lib/music-store';
import { useAuth } from '@/lib/store';
import { cn } from '@/lib/utils';

function fmtSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

/**
 * Persistent Spotify / YouTube-Music style bottom audio bar across the entire XHARE Web app.
 * Reports actual listening seconds & completion back to `/api/v1/music/tracks/:id/play`
 * so Creator Studio Music Analytics stays 100% live.
 */
export function MusicPlayerBar() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const listenedRef = useRef<{ trackId: string; startWall: number; reported: boolean }>({
    trackId: '',
    startWall: 0,
    reported: false,
  });

  const {
    currentTrack,
    queue,
    isPlaying,
    currentTime,
    duration,
    volume,
    shuffle,
    repeatMode,
    queueOpen,
    lyricsOpen,
    togglePlay,
    setPlaying,
    nextTrack,
    prevTrack,
    setProgress,
    setVolume,
    toggleShuffle,
    cycleRepeat,
    setQueueOpen,
    setLyricsOpen,
    patchTrack,
    playTrack,
    closePlayer,
  } = useMusicStore();

  const accessToken = useAuth((s) => s.accessToken);
  const toast = useToast();

  const flushListenTelemetry = (trackId: string, completed: boolean) => {
    if (!trackId || listenedRef.current.trackId !== trackId) return;
    const elapsedSec = Math.round((Date.now() - listenedRef.current.startWall) / 1000);
    if (elapsedSec < 3 && !completed) return;
    if (listenedRef.current.reported && !completed) return;
    listenedRef.current.reported = true;
    fetch(`${getApiBase()}/music/tracks/${encodeURIComponent(trackId)}/play`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({
        listenedSec: Math.max(elapsedSec, 3),
        completed,
        platform: 'web',
      }),
    }).catch(() => {});
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    const prevId = listenedRef.current.trackId;
    if (prevId && prevId !== currentTrack.id) {
      flushListenTelemetry(prevId, false);
    }
    const nextSrc = resolveMusicUrl(currentTrack.audioUrl);
    if (audio.src !== nextSrc) {
      audio.src = nextSrc;
      audio.load();
      listenedRef.current = { trackId: currentTrack.id, startWall: Date.now(), reported: false };
    }
    audio.volume = volume;
    if (isPlaying) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.id, isPlaying]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  if (!currentTrack) return null;

  const handleSeek = (val: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = val;
    }
    setProgress(val, duration);
  };

  const handleLike = async () => {
    if (!accessToken) {
      toast.info('Log in to like songs & save playlists');
      return;
    }
    const next = !currentTrack.liked;
    patchTrack(currentTrack.id, {
      liked: next,
      likeCount: Math.max(0, currentTrack.likeCount + (next ? 1 : -1)),
    });
    try {
      await fetch(`${getApiBase()}/music/tracks/${encodeURIComponent(currentTrack.id)}/like`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch {}
  };

  const handleShare = () => {
    const url = `${window.location.origin}/music?track=${encodeURIComponent(currentTrack.id)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    fetch(`${getApiBase()}/music/tracks/${encodeURIComponent(currentTrack.id)}/share`, {
      method: 'POST',
    }).catch(() => {});
    toast.success('Song link copied to clipboard!');
  };

  return (
    <>
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          setProgress(el.currentTime || 0, Number.isFinite(el.duration) ? el.duration : currentTrack.durationSec || 0);
        }}
        onEnded={() => {
          flushListenTelemetry(currentTrack.id, true);
          if (repeatMode === 'one' && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => {});
            return;
          }
          nextTrack();
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />

      {/* Lyrics Popup */}
      {lyricsOpen && (
        <div className="fixed bottom-24 right-4 z-50 w-80 max-w-[92vw] rounded-2xl border border-line bg-bg/95 p-4 shadow-2xl backdrop-blur-xl">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-accent">Lyrics &amp; Notes</p>
            <button onClick={() => setLyricsOpen(false)} className="text-muted hover:text-fg">
              <Icon name="close" size={14} />
            </button>
          </div>
          <p className="max-h-56 overflow-y-auto whitespace-pre-line text-sm leading-relaxed text-fg/90">
            {currentTrack.lyrics || 'No lyrics added for this song yet.'}
          </p>
        </div>
      )}

      {/* Queue Drawer */}
      {queueOpen && (
        <div className="fixed bottom-24 right-4 z-50 w-80 max-w-[92vw] rounded-2xl border border-line bg-bg/95 p-4 shadow-2xl backdrop-blur-xl">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-primary">Up Next ({queue.length})</p>
            <button onClick={() => setQueueOpen(false)} className="text-muted hover:text-fg">
              <Icon name="close" size={14} />
            </button>
          </div>
          <div className="max-h-64 space-y-1.5 overflow-y-auto">
            {queue.map((t) => (
              <button
                key={t.id}
                onClick={() => playTrack(t, queue)}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition-colors',
                  t.id === currentTrack.id ? 'bg-primary/15 text-primary' : 'hover:bg-surface-2',
                )}
              >
                <img
                  src={resolveMusicUrl(t.coverUrl)}
                  alt={t.title}
                  className="h-9 w-9 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-fg">{t.title}</p>
                  <p className="truncate text-[11px] text-muted">{t.artistName}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Persistent Spotify-Style Glass Player Bar */}
      <div className="fixed inset-x-0 bottom-[64px] z-40 border-t border-line bg-[#0b0b0f]/95 px-3 py-2 backdrop-blur-xl md:bottom-0 md:px-5">
        <div className="mx-auto flex max-w-[1440px] items-center gap-3">
          {/* Track Info with Spotify-style Spinning Vinyl Album Cover */}
          <Link href="/music" className="flex min-w-0 flex-1 items-center gap-3 md:max-w-[280px]">
            <div className="relative h-12 w-12 shrink-0">
              <img
                src={resolveMusicUrl(currentTrack.coverUrl)}
                alt={currentTrack.title}
                style={{ animationDuration: '9s', animationPlayState: isPlaying ? 'running' : 'paused' }}
                className={cn(
                  'h-12 w-12 rounded-full border-2 object-cover shadow-lg animate-spin',
                  isPlaying ? 'border-primary shadow-primary/30' : 'border-line',
                )}
              />
              <span className="pointer-events-none absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/60 bg-[#0b0b0f]" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-fg">{currentTrack.title}</p>
              <p className="truncate text-xs text-muted">
                {currentTrack.artistName} · <span className="text-accent">FREE</span>
              </p>
            </div>
          </Link>

          {/* Center Controls + Seekbar */}
          <div className="flex flex-1 flex-col items-center gap-1">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleShuffle}
                className={cn('hidden sm:inline-flex transition-colors', shuffle ? 'text-primary' : 'text-muted hover:text-fg')}
                title="Shuffle"
              >
                <Icon name="shuffle" size={14} />
              </button>
              <button type="button" onClick={prevTrack} className="text-fg hover:text-primary" title="Previous">
                <Icon name="stepBackward" size={15} />
              </button>
              <button
                type="button"
                onClick={togglePlay}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-white shadow-lg transition-transform hover:scale-105"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                <Icon name={isPlaying ? 'pause' : 'play'} size={15} />
              </button>
              <button type="button" onClick={nextTrack} className="text-fg hover:text-primary" title="Next">
                <Icon name="stepForward" size={15} />
              </button>
              <button
                type="button"
                onClick={cycleRepeat}
                className={cn(
                  'hidden sm:inline-flex items-center gap-0.5 transition-colors',
                  repeatMode !== 'off' ? 'text-accent' : 'text-muted hover:text-fg',
                )}
                title={`Repeat: ${repeatMode}`}
              >
                <Icon name="repeat" size={14} />
                {repeatMode === 'one' && <span className="text-[9px] font-black">1</span>}
              </button>
            </div>

            <div className="hidden w-full max-w-md items-center gap-2 sm:flex">
              <span className="w-9 text-right text-[11px] tabular-nums text-muted">{fmtSec(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={Math.max(duration || currentTrack.durationSec || 1, 1)}
                step={0.5}
                value={Math.min(currentTime, duration || currentTrack.durationSec || 1)}
                onChange={(e) => handleSeek(Number(e.target.value))}
                className="h-1 flex-1 cursor-pointer accent-primary"
              />
              <span className="w-9 text-[11px] tabular-nums text-muted">
                {fmtSec(duration || currentTrack.durationSec)}
              </span>
            </div>
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLike}
              className={cn('rounded-full p-2 transition-colors hover:bg-surface-2', currentTrack.liked ? 'text-primary' : 'text-muted hover:text-fg')}
              title="Like song"
            >
              <Icon name={currentTrack.liked ? 'liked' : 'like'} size={15} />
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="hidden rounded-full p-2 text-muted transition-colors hover:bg-surface-2 hover:text-fg sm:inline-flex"
              title="Share song"
            >
              <Icon name="share" size={15} />
            </button>
            <button
              type="button"
              onClick={() => {
                setLyricsOpen(!lyricsOpen);
                setQueueOpen(false);
              }}
              className={cn('hidden rounded-full p-2 transition-colors hover:bg-surface-2 md:inline-flex', lyricsOpen ? 'text-accent' : 'text-muted hover:text-fg')}
              title="Lyrics"
            >
              <Icon name="mic" size={15} />
            </button>
            <button
              type="button"
              onClick={() => {
                setQueueOpen(!queueOpen);
                setLyricsOpen(false);
              }}
              className={cn('hidden rounded-full p-2 transition-colors hover:bg-surface-2 md:inline-flex', queueOpen ? 'text-primary' : 'text-muted hover:text-fg')}
              title="Queue"
            >
              <Icon name="listMusic" size={15} />
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="hidden w-20 cursor-pointer accent-accent lg:block"
              aria-label="Volume"
            />
            <button
              type="button"
              onClick={() => {
                flushListenTelemetry(currentTrack.id, false);
                closePlayer();
              }}
              className="rounded-full p-1.5 text-muted hover:bg-surface-2 hover:text-fg"
              title="Close player"
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
