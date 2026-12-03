'use client';

import { useEffect, useCallback } from 'react';
import { Button } from '@xhare/ui';
import { gameAudio } from '@/lib/game-audio';

export interface GameResultOverlayProps {
  open: boolean;
  outcome: 'win' | 'lose' | 'draw';
  gameName: string;
  score: number;
  level: number;
  summary: string;
  rankName?: string;
  hasNextLevel?: boolean;
  onPlayAgain: () => void;
  onNextLevel?: () => void;
  onExit: () => void;
  onClose?: () => void;
}

const WIN_EMOJIS = ['🏆', '🎉', '✨', '🔥', '👏', '🥇', '🎊', '💎', '⚡', '👑'];
const LOSE_EMOJIS = ['💪', '🎯', '⚡', '😅', '🔥', '🚀', '✨', '🎮'];
const DRAW_EMOJIS = ['🤝', '⚡', '✨', '🔥', '🎯', '👏'];

export function GameResultOverlay({
  open,
  outcome,
  gameName,
  score,
  level,
  summary,
  rankName,
  hasNextLevel = false,
  onPlayAgain,
  onNextLevel,
  onExit,
  onClose,
}: GameResultOverlayProps) {
  const handleClose = useCallback(onClose ?? onExit, [onClose, onExit]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, handleClose]);

  // Studio procedural WebAudio feedback when result screen opens
  useEffect(() => {
    if (!open) return;
    if (outcome === 'win') {
      gameAudio.playWin();
    } else if (outcome === 'lose') {
      gameAudio.playLose();
    } else {
      gameAudio.playDraw();
    }
  }, [open, outcome]);

  if (!open) return null;

  const isWin = outcome === 'win';
  const isDraw = outcome === 'draw';
  const particles = isWin ? WIN_EMOJIS : isDraw ? DRAW_EMOJIS : LOSE_EMOJIS;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className="fixed inset-0 z-[260] flex items-center justify-center overflow-hidden bg-black/70 px-4 py-6 backdrop-blur-xl animate-in fade-in duration-300"
    >
      {/* Floating celebratory/cheers emoji confetti field across the full blurred screen */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden select-none">
        {Array.from({ length: 24 }, (_, idx) => {
          const emoji = particles[idx % particles.length];
          const left = ((idx * 17 + 7) % 94) + 3;
          const top = ((idx * 23 + 11) % 86) + 5;
          const delay = (idx % 6) * 0.18;
          const sizeClass = idx % 3 === 0 ? 'text-4xl sm:text-5xl' : 'text-2xl sm:text-3xl';
          return (
            <span
              key={idx}
              style={{
                left: `${left}%`,
                top: `${top}%`,
                animationDelay: `${delay}s`,
              }}
              className={`absolute ${sizeClass} opacity-80 animate-bounce drop-shadow-[0_4px_16px_rgba(0,0,0,0.8)]`}
            >
              {emoji}
            </span>
          );
        })}
        <div
          className={`absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[90px] ${
            isWin ? 'bg-amber-400/25' : isDraw ? 'bg-accent/20' : 'bg-primary/20'
          }`}
        />
      </div>

      {/* Main Centered Result Stage */}
      <div className="relative z-10 flex max-h-[92vh] w-full max-w-2xl flex-col items-center overflow-y-auto rounded-3xl border border-white/15 bg-gradient-to-b from-[#161622]/90 via-[#0d0d15]/95 to-black/95 px-5 py-7 text-center shadow-[0_24px_90px_rgba(0,0,0,0.9)] sm:px-10 sm:py-10">
        <button
          type="button"
          aria-label="Close result overlay"
          title="Close overlay"
          onClick={handleClose}
          className="absolute right-3.5 top-3.5 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/10 text-base font-black text-white/90 transition hover:bg-white/20 hover:text-white active:scale-95"
        >
          ✕
        </button>
        {isWin ? (
          <>
            {/* Giant Curved YOU WIN Arc SVG */}
            <svg viewBox="0 0 640 165" className="w-full max-w-[540px] overflow-visible drop-shadow-[0_6px_26px_rgba(251,191,36,0.55)]">
              <defs>
                <linearGradient id="winTextGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#FDE047" />
                  <stop offset="50%" stopColor="#FFFFFF" />
                  <stop offset="100%" stopColor="#25F4EE" />
                </linearGradient>
                <path id="winCurvePath" d="M 38 148 Q 320 -10 602 148" fill="none" />
              </defs>
              <text
                fill="url(#winTextGrad)"
                fontSize="58"
                fontWeight="900"
                letterSpacing="5"
                textAnchor="middle"
              >
                <textPath href="#winCurvePath" startOffset="50%">
                  🎉 YOU WIN! 🏆
                </textPath>
              </text>
            </svg>

            <div className="-mt-4 mb-3 flex items-center justify-center">
              <div className="relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-amber-300/60 bg-gradient-to-br from-amber-400/30 via-rose-500/25 to-cyan-400/25 shadow-[0_0_55px_rgba(251,191,36,0.55)] animate-bounce sm:h-32 sm:w-32">
                <span className="text-6xl sm:text-7xl drop-shadow-[0_6px_18px_rgba(0,0,0,0.6)]">🏆</span>
                <span className="absolute -right-2 -top-1 text-3xl animate-pulse">✨</span>
                <span className="absolute -left-2 bottom-1 text-2xl animate-pulse">🔥</span>
              </div>
            </div>
            <p className="text-sm font-extrabold uppercase tracking-[0.22em] text-amber-300">
              👏 Cheers! Victory Unlocked 👏
            </p>
          </>
        ) : isDraw ? (
          <>
            <div className="mb-3 flex w-full items-center justify-center gap-3">
              <span className="h-[3px] flex-1 rounded-full bg-gradient-to-r from-transparent via-accent to-accent" />
              <h2 className="text-3xl font-black uppercase tracking-widest text-white sm:text-5xl drop-shadow-[0_4px_20px_rgba(37,244,238,0.45)]">
                🤝 IT&apos;S A DRAW! 🤝
              </h2>
              <span className="h-[3px] flex-1 rounded-full bg-gradient-to-l from-transparent via-accent to-accent" />
            </div>
            <div className="my-2 text-6xl animate-bounce">⚡</div>
          </>
        ) : (
          <>
            {/* Giant Lined MAYBE NEXT TIME Headline */}
            <div className="mb-4 w-full max-w-[540px] space-y-2">
              <div className="h-[3px] w-full rounded-full bg-gradient-to-r from-transparent via-primary to-transparent" />
              <div className="flex items-center justify-center gap-3 px-2 py-1">
                <span className="hidden h-[2px] flex-1 bg-white/35 sm:block" />
                <h2 className="text-3xl font-black uppercase tracking-wider text-white sm:text-5xl drop-shadow-[0_4px_20px_rgba(254,44,85,0.55)]">
                  MAYBE NEXT TIME!
                </h2>
                <span className="hidden h-[2px] flex-1 bg-white/35 sm:block" />
              </div>
              <div className="h-[3px] w-full rounded-full bg-gradient-to-r from-transparent via-accent to-transparent" />
            </div>

            <div className="my-2 inline-flex items-center justify-center rounded-full border border-white/15 bg-white/5 px-6 py-3 shadow-[0_0_40px_rgba(254,44,85,0.3)] animate-pulse">
              <span className="whitespace-nowrap text-4xl tracking-widest sm:text-5xl">💪 🎯 😅</span>
            </div>
            <p className="mt-1 text-xs font-extrabold uppercase tracking-[0.2em] text-accent">
              Keep Going — Next Round Is Yours!
            </p>
          </>
        )}

        <h3 className="mt-3 text-lg font-black text-white sm:text-xl">
          {gameName} · Level {level}
        </h3>
        <p className="mt-1 text-sm text-white/80">{summary}</p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          <span className="rounded-full border border-accent/40 bg-accent/15 px-4 py-1.5 text-sm font-black text-accent">
            +{score.toLocaleString()} PTS
          </span>
          {rankName && (
            <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-4 py-1.5 text-xs font-black text-amber-300">
              🏅 {rankName}
            </span>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3 w-full">
          {hasNextLevel && onNextLevel && (
            <Button
              variant="primary"
              className="rounded-full px-7 py-2.5 text-sm font-black shadow-[0_0_24px_rgba(254,44,85,0.45)]"
              onClick={onNextLevel}
            >
              🚀 Next Level (Lv.{level + 1})
            </Button>
          )}
          <Button
            variant={hasNextLevel ? 'secondary' : 'primary'}
            className="rounded-full px-7 py-2.5 text-sm font-black"
            onClick={onPlayAgain}
          >
            {isWin ? 'Play Again' : 'Try Again'}
          </Button>
          <Button
            variant="ghost"
            className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-bold text-white/85"
            onClick={onExit}
          >
            All Games
          </Button>
        </div>
      </div>
    </div>
  );
}
