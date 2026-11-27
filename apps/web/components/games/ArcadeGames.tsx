'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@xhare/ui';
import { cn } from '@/lib/utils';

export interface ArcadeGameProps {
  multiplayer: boolean;
  mySeat: number; // 0..3
  myTeam: 'ALPHA' | 'BRAVO';
  is2v2: boolean;
  roomState: Record<string, unknown>;
  turnSeat: number;
  roomSeats?: number[];
  playerNames: string[];
  isHost: boolean;
  started: boolean;
  onSyncState: (patch: {
    state: Record<string, unknown>;
    turnSeat?: number;
    status?: 'PLAYING' | 'FINISHED';
    winnerText?: string | null;
  }) => void;
  onScoreUpdate: (score: number) => void;
  onGameEnd: (score: number, won: boolean, summary: string) => void;
}

/* ============================================================================
 * 1. LUDO ROYALE — AUTHENTIC 15x15 CLASSIC BOARD + 3D PIP DICE + 2v2 TEAMS
 * ========================================================================== */

// Exact clockwise 52-square outer track on a 15x15 Ludo board (row, col)
const LUDO_TRACK: ReadonlyArray<[number, number]> = [
  // Red arm -> up col 6
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7], [0, 8],
  // Blue arm -> right row 6
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14], [8, 14],
  // Yellow arm -> down col 8
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6],
  // Green arm -> left row 8
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
];

// Home stretch lanes (steps 51..55); step 56 = Center Home Finish
const LUDO_HOME_LANES: ReadonlyArray<ReadonlyArray<[number, number]>> = [
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]], // 0 Red
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]], // 1 Blue
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]], // 2 Yellow
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]], // 3 Green
];

const LUDO_HOME_FINAL_XY: ReadonlyArray<[number, number]> = [
  [7, 6.35], // Red left triangle
  [6.35, 7], // Blue top triangle
  [7, 7.65], // Yellow right triangle
  [7.65, 7], // Green bottom triangle
];

// 4 Yard token pad coordinates per player (exact row, col centers in 15x15 space — shared 1:1 by BOTH drawn pads & pawns!)
const LUDO_YARD_PADS: ReadonlyArray<ReadonlyArray<[number, number]>> = [
  [[1.8, 1.8], [1.8, 4.2], [4.2, 1.8], [4.2, 4.2]],       // Red top-left
  [[1.8, 10.8], [1.8, 13.2], [4.2, 10.8], [4.2, 13.2]],   // Blue top-right
  [[10.8, 10.8], [10.8, 13.2], [13.2, 10.8], [13.2, 13.2]], // Yellow bottom-right
  [[10.8, 1.8], [10.8, 4.2], [13.2, 1.8], [13.2, 4.2]],   // Green bottom-left
];

const LUDO_START_OFFSETS = [0, 13, 26, 39] as const;
const LUDO_SAFE_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const LUDO_PLAYERS = [
  { name: 'Red', hex: '#EF4444', dark: '#991B1B', light: '#FEE2E2', team: 'ALPHA' as const },
  { name: 'Blue', hex: '#2563EB', dark: '#1E40AF', light: '#DBEAFE', team: 'BRAVO' as const },
  { name: 'Yellow', hex: '#EAB308', dark: '#A16207', light: '#FEF9C3', team: 'ALPHA' as const },
  { name: 'Green', hex: '#16A34A', dark: '#166534', light: '#DCFCE7', team: 'BRAVO' as const },
] as const;

const LUDO_HOME_STEP = 56;

function ludoGlobalIdx(player: number, step: number): number {
  if (step < 0 || step > 50) return -1;
  return (LUDO_START_OFFSETS[player]! + step) % 52;
}

function ludoTokenCoord(player: number, tokenIdx: number, step: number): [number, number] {
  if (step < 0) return LUDO_YARD_PADS[player]![tokenIdx]!;
  if (step <= 50) {
    const g = ludoGlobalIdx(player, step);
    const [r, c] = LUDO_TRACK[g]!;
    return [r + 0.5, c + 0.5];
  }
  if (step <= 55) {
    const [r, c] = LUDO_HOME_LANES[player]![step - 51]!;
    return [r + 0.5, c + 0.5];
  }
  return LUDO_HOME_FINAL_XY[player]!;
}

function PipDice({ value, rolling, disabled, color, onRoll }: { value: number; rolling: boolean; disabled: boolean; color: string; onRoll: () => void }) {
  const pips: Record<number, Array<[number, number]>> = {
    1: [[50, 50]],
    2: [[28, 28], [72, 72]],
    3: [[28, 28], [50, 50], [72, 72]],
    4: [[28, 28], [72, 28], [28, 72], [72, 72]],
    5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
    6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
  };
  const dots = pips[value] || pips[6]!;
  return (
    <button
      type="button"
      onClick={onRoll}
      disabled={disabled}
      className={cn(
        'group relative flex items-center gap-3 rounded-2xl border-2 px-5 py-2.5 font-black text-white shadow-xl transition-all',
        disabled ? 'cursor-not-allowed opacity-50' : 'hover:scale-105 active:scale-95',
      )}
      style={{
        borderColor: color,
        background: `linear-gradient(135deg, ${color}, #151520)`,
        boxShadow: disabled ? undefined : `0 0 24px ${color}55`,
      }}
    >
      <div
        className={cn(
          'relative h-11 w-11 rounded-xl bg-gradient-to-br from-white via-slate-100 to-slate-200 shadow-inner ring-2 ring-black/20 transition-transform',
          rolling && 'animate-spin',
        )}
      >
        <svg viewBox="0 0 100 100" className="h-full w-full">
          {dots.map(([cx, cy], i) => (
            <circle key={i} cx={cx} cy={cy} r="10.5" fill={value === 6 ? '#E11D48' : '#111827'} />
          ))}
        </svg>
      </div>
      <div className="text-left">
        <div className="text-sm leading-tight">{rolling ? 'Rolling...' : 'Roll Dice'}</div>
        <div className="text-[10px] font-semibold text-white/75">Last: {value}</div>
      </div>
    </button>
  );
}

export function LudoGame({
  multiplayer,
  mySeat,
  is2v2,
  roomState,
  roomSeats,
  playerNames,
  isHost,
  started,
  onSyncState,
  onScoreUpdate,
  onGameEnd,
}: ArcadeGameProps) {
  const [soloPreset, setSoloPreset] = useState<'4p' | '2p' | '2v2'>(is2v2 ? '2v2' : '4p');
  const effectiveTeamMode = multiplayer ? is2v2 : soloPreset === '2v2';
  const activeSeats = useMemo(() => {
    if (multiplayer) {
      const joined = (roomSeats ?? []).map((s) => s % 4).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
      return joined.length >= 2 ? joined : [0, 1];
    }
    return soloPreset === '2p' ? [0, 2] : [0, 1, 2, 3];
  }, [multiplayer, roomSeats, soloPreset]);

  const [tokens, setTokens] = useState<number[][]>([
    [-1, -1, -1, -1],
    [-1, -1, -1, -1],
    [-1, -1, -1, -1],
    [-1, -1, -1, -1],
  ]);
  const [turn, setTurn] = useState<number>(0);
  const [dice, setDice] = useState<number | null>(null);
  const [lastRoll, setLastRoll] = useState<number>(6);
  const [rolling, setRolling] = useState(false);
  const [sixStreak, setSixStreak] = useState(0);
  const [winner, setWinner] = useState<string | null>(null);
  const [status, setStatus] = useState('Your turn (Red)! Roll a 6 to unlock a piece.');
  const endedRef = useRef(false);

  // Sync from remote multiplayer room state
  useEffect(() => {
    if (!multiplayer) return;
    const rt = roomState.tokens as number[][] | undefined;
    if (Array.isArray(rt) && rt.length === 4) {
      setTokens(rt);
      if (typeof roomState.turn === 'number') setTurn(roomState.turn);
      setDice(typeof roomState.dice === 'number' ? roomState.dice : null);
      if (typeof roomState.lastRoll === 'number') setLastRoll(roomState.lastRoll);
      if (typeof roomState.status === 'string') setStatus(roomState.status);
      setWinner(typeof roomState.winner === 'string' ? roomState.winner : null);
    }
    if (typeof roomState.winnerSeat !== 'number') endedRef.current = false;
  }, [multiplayer, roomState]);

  const isTeammate = useCallback(
    (a: number, b: number) => (effectiveTeamMode ? a % 2 === b % 2 : a === b),
    [effectiveTeamMode],
  );

  // In 2v2 Team Alliance, if player finished all 4 tokens, they roll & move their teammate's tokens!
  const controlledSeatFor = useCallback(
    (seat: number, board: number[][]): number => {
      if (!effectiveTeamMode) return seat;
      const done = board[seat]!.every((s) => s >= LUDO_HOME_STEP);
      if (!done) return seat;
      const partner = (seat + 2) % 4;
      return board[partner]!.every((s) => s >= LUDO_HOME_STEP) ? seat : partner;
    },
    [effectiveTeamMode],
  );

  const movableFor = useCallback((seat: number, roll: number, board: number[][]): number[] => {
    const out: number[] = [];
    for (let i = 0; i < 4; i++) {
      const s = board[seat]![i]!;
      if (s === -1 && roll === 6) out.push(i);
      else if (s >= 0 && s + roll <= LUDO_HOME_STEP) out.push(i);
    }
    return out;
  }, []);

  const nextSeatOf = useCallback(
    (cur: number) => {
      const idx = activeSeats.indexOf(cur);
      return activeSeats[(idx + 1) % activeSeats.length]!;
    },
    [activeSeats],
  );

  const scoreOf = (seat: number, board: number[][]) =>
    board[seat]!.reduce((acc, s) => acc + (s >= LUDO_HOME_STEP ? 150 : s >= 0 ? (s + 1) * 2 : 0), 0);

  // Every client records the final score/win once, not only the player who moved.
  useEffect(() => {
    if (!multiplayer) return;
    const rt = roomState.tokens as number[][] | undefined;
    const winnerSeat = typeof roomState.winnerSeat === 'number' ? roomState.winnerSeat : null;
    if (winnerSeat === null || endedRef.current || !Array.isArray(rt) || rt.length !== 4) return;
    endedRef.current = true;
    const myCtrl = mySeat % 4;
    const iWon = effectiveTeamMode ? myCtrl % 2 === winnerSeat % 2 : myCtrl === winnerSeat;
    const finalScore = scoreOf(myCtrl, rt) + (iWon ? 450 : 60);
    onScoreUpdate(finalScore);
    onGameEnd(finalScore, iWon, typeof roomState.winner === 'string' ? roomState.winner : 'Ludo Royale finished');
  }, [effectiveTeamMode, multiplayer, mySeat, onGameEnd, onScoreUpdate, roomState]);

  const pushState = useCallback(
    (nextBoard: number[][], nextTurn: number, nextDice: number | null, nextLast: number, nextMsg: string, nextWin: string | null, nextWinnerSeat: number | null) => {
      if (!multiplayer) return;
      onSyncState({
        state: {
          tokens: nextBoard,
          turn: nextTurn,
          dice: nextDice,
          lastRoll: nextLast,
          status: nextMsg,
          winner: nextWin,
          winnerSeat: nextWinnerSeat,
        },
        turnSeat: nextTurn,
        status: nextWin ? 'FINISHED' : 'PLAYING',
        winnerText: nextWin,
      });
    },
    [multiplayer, onSyncState],
  );

  const executeMove = useCallback(
    (movingSeat: number, tokenIdx: number, rollVal: number, currentTurnSeat: number, curBoard: number[][], curSixStreak: number) => {
      if (!started) return;
      const nextBoard = curBoard.map((r) => [...r]);
      const curPos = nextBoard[movingSeat]![tokenIdx]!;
      const nextPos = curPos === -1 ? 0 : curPos + rollVal;
      nextBoard[movingSeat]![tokenIdx] = nextPos;

      let capturedName: string | null = null;
      const gIdx = ludoGlobalIdx(movingSeat, nextPos);
      if (gIdx >= 0 && !LUDO_SAFE_INDICES.has(gIdx)) {
        for (let op = 0; op < 4; op++) {
          if (isTeammate(movingSeat, op)) continue;
          for (let ot = 0; ot < 4; ot++) {
            if (ludoGlobalIdx(op, nextBoard[op]![ot]!) === gIdx) {
              nextBoard[op]![ot] = -1;
              capturedName = LUDO_PLAYERS[op]!.name;
            }
          }
        }
      }

      const myCtrl = multiplayer ? mySeat % 4 : 0;
      onScoreUpdate(scoreOf(myCtrl, nextBoard));

      // Check win condition (Team mode requires BOTH teammates' 8 tokens home!)
      const seatDone = nextBoard[movingSeat]!.every((s) => s >= LUDO_HOME_STEP);
      const partnerDone = !effectiveTeamMode || nextBoard[(movingSeat + 2) % 4]!.every((s) => s >= LUDO_HOME_STEP);
      if (seatDone && partnerDone) {
        endedRef.current = true;
        const winLabel = effectiveTeamMode
          ? movingSeat % 2 === 0
            ? 'Team Alpha (Red + Yellow) Wins Ludo Royale!'
            : 'Team Bravo (Blue + Green) Wins Ludo Royale!'
          : `${LUDO_PLAYERS[movingSeat]!.name} Wins Ludo Royale!`;
        setTokens(nextBoard);
        setDice(null);
        setWinner(winLabel);
        setStatus(`🏆 ${winLabel}`);
        pushState(nextBoard, currentTurnSeat, null, rollVal, `🏆 ${winLabel}`, winLabel, movingSeat);
        const iWon = isTeammate(myCtrl, movingSeat);
        onGameEnd(scoreOf(myCtrl, nextBoard) + (iWon ? 450 : 60), iWon, winLabel);
        return;
      }

      const bonusRoll = rollVal === 6 || Boolean(capturedName) || nextPos === LUDO_HOME_STEP;
      const nextTurn = bonusRoll ? currentTurnSeat : nextSeatOf(currentTurnSeat);
      const nextStreak = rollVal === 6 ? curSixStreak : 0;
      const actor = LUDO_PLAYERS[currentTurnSeat]!.name;
      const msg = capturedName
        ? `💥 ${actor} captured ${capturedName}! Bonus roll!`
        : nextPos === LUDO_HOME_STEP
          ? `👑 ${actor} reached Home! Bonus roll!`
          : rollVal === 6
            ? `🎲 ${actor} rolled 6! Roll again!`
            : `${LUDO_PLAYERS[nextTurn]!.name}'s turn — Roll the dice!`;

      setTokens(nextBoard);
      setDice(null);
      setTurn(nextTurn);
      setSixStreak(nextStreak);
      setStatus(msg);
      pushState(nextBoard, nextTurn, null, rollVal, msg, null, null);
    },
    [effectiveTeamMode, isTeammate, multiplayer, mySeat, nextSeatOf, onGameEnd, onScoreUpdate, pushState, started],
  );

  const pickBestBotToken = useCallback(
    (seat: number, rollVal: number, movable: number[], board: number[][]) => {
      let best = movable[0]!;
      let bestScore = -9999;
      for (const idx of movable) {
        const pos = board[seat]![idx]!;
        let w = pos === -1 ? 55 : pos;
        const target = pos === -1 ? 0 : pos + rollVal;
        if (target === LUDO_HOME_STEP) w += 220;
        if (target >= 51 && pos < 51) w += 120; // entering safe home stretch
        const gTarget = ludoGlobalIdx(seat, target);
        if (gTarget >= 0 && LUDO_SAFE_INDICES.has(gTarget)) w += 65;
        if (gTarget >= 0 && !LUDO_SAFE_INDICES.has(gTarget)) {
          for (let op = 0; op < 4; op++) {
            if (isTeammate(seat, op)) continue;
            for (let ot = 0; ot < 4; ot++) {
              if (ludoGlobalIdx(op, board[op]![ot]!) === gTarget) w += 190;
            }
          }
        }
        // Escape if currently vulnerable
        const gCur = ludoGlobalIdx(seat, pos);
        if (gCur >= 0 && !LUDO_SAFE_INDICES.has(gCur)) {
          for (let op = 0; op < 4; op++) {
            if (isTeammate(seat, op)) continue;
            for (let ot = 0; ot < 4; ot++) {
              const og = ludoGlobalIdx(op, board[op]![ot]!);
              if (og >= 0 && ((gCur - og + 52) % 52) <= 6) w += 80;
            }
          }
        }
        if (w > bestScore) {
          bestScore = w;
          best = idx;
        }
      }
      return best;
    },
    [isTeammate],
  );

  const handleRoll = useCallback(() => {
    if (!started || rolling || winner || dice !== null) return;
    const myCtrl = multiplayer ? mySeat % 4 : 0;
    if (multiplayer && turn !== myCtrl) return;
    if (!multiplayer && turn !== 0) return;

    setRolling(true);
    window.setTimeout(() => {
      const val = Math.floor(Math.random() * 6) + 1;
      setRolling(false);
      setLastRoll(val);

      const newStreak = val === 6 ? sixStreak + 1 : 0;
      if (newStreak >= 3) {
        const nt = nextSeatOf(turn);
        const msg = `😅 ${LUDO_PLAYERS[turn]!.name} rolled three 6s in a row — turn passes to ${LUDO_PLAYERS[nt]!.name}!`;
        setSixStreak(0);
        setDice(null);
        setTurn(nt);
        setStatus(msg);
        pushState(tokens, nt, null, val, msg, null, null);
        return;
      }

      const activeTokenSeat = controlledSeatFor(turn, tokens);
      const movable = movableFor(activeTokenSeat, val, tokens);
      if (movable.length === 0) {
        const nt = nextSeatOf(turn);
        const msg = `${LUDO_PLAYERS[turn]!.name} rolled ${val} — no valid moves. ${LUDO_PLAYERS[nt]!.name}'s turn.`;
        setSixStreak(0);
        setDice(null);
        setTurn(nt);
        setStatus(msg);
        pushState(tokens, nt, null, val, msg, null, null);
        return;
      }

      // Auto-move when only 1 distinct token position can move (smooth Ludo King UX!)
      const uniquePositions = new Set(movable.map((i) => tokens[activeTokenSeat]![i]));
      if (movable.length === 1 || uniquePositions.size === 1) {
        setDice(val);
        setSixStreak(newStreak);
        setStatus(`${LUDO_PLAYERS[turn]!.name} rolled ${val}! Moving token...`);
        window.setTimeout(() => {
          executeMove(activeTokenSeat, movable[0]!, val, turn, tokens, newStreak);
        }, 280);
        return;
      }

      const msg = `${LUDO_PLAYERS[turn]!.name} rolled ${val}! Tap any glowing token to move.`;
      setDice(val);
      setSixStreak(newStreak);
      setStatus(msg);
      pushState(tokens, turn, val, val, msg, null, null);
    }, 260);
  }, [controlledSeatFor, dice, executeMove, movableFor, multiplayer, mySeat, nextSeatOf, pushState, rolling, sixStreak, started, tokens, turn, winner]);

  // Bot turn driver for Solo mode
  useEffect(() => {
    if (multiplayer || winner || turn === 0 || rolling || dice !== null) return;
    const t1 = window.setTimeout(() => {
      const val = Math.floor(Math.random() * 6) + 1;
      setLastRoll(val);
      const newStreak = val === 6 ? sixStreak + 1 : 0;
      if (newStreak >= 3) {
        const nt = nextSeatOf(turn);
        setSixStreak(0);
        setTurn(nt);
        setStatus(`${LUDO_PLAYERS[turn]!.name} rolled three 6s! ${LUDO_PLAYERS[nt]!.name}'s turn.`);
        return;
      }
      const moveSeat = controlledSeatFor(turn, tokens);
      const movable = movableFor(moveSeat, val, tokens);
      if (movable.length === 0) {
        const nt = nextSeatOf(turn);
        setSixStreak(0);
        setTurn(nt);
        setStatus(`${LUDO_PLAYERS[turn]!.name} rolled ${val} — skipped. ${LUDO_PLAYERS[nt]!.name}'s turn.`);
        return;
      }
      const chosen = pickBestBotToken(moveSeat, val, movable, tokens);
      setStatus(`${LUDO_PLAYERS[turn]!.name} rolled ${val}!`);
      window.setTimeout(() => {
        executeMove(moveSeat, chosen, val, turn, tokens, newStreak);
      }, 300);
    }, 520);
    return () => window.clearTimeout(t1);
  }, [controlledSeatFor, dice, executeMove, movableFor, multiplayer, nextSeatOf, pickBestBotToken, rolling, sixStreak, tokens, turn, winner]);

  const resetBoard = (preset?: '4p' | '2p' | '2v2') => {
    if (multiplayer && !isHost) return;
    endedRef.current = false;
    if (preset) setSoloPreset(preset);
    const fresh = [[-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]];
    setTokens(fresh);
    setTurn(0);
    setDice(null);
    setLastRoll(6);
    setSixStreak(0);
    setWinner(null);
    const msg = 'Fresh match! Red rolls first — roll a 6 to leave base.';
    setStatus(msg);
    pushState(fresh, 0, null, 6, msg, null, null);
  };

  const myCtrlSeat = multiplayer ? mySeat % 4 : 0;
  // Rotate 15x15 board so the current player's own yard is ALWAYS Bottom-Left!
  const rotSteps = (3 - myCtrlSeat + 4) % 4;
  const rotPoint = useCallback((r: number, c: number, steps: number): [number, number] => {
    let rr = r;
    let cc = c;
    for (let i = 0; i < steps; i++) {
      const nr = cc;
      const nc = 15 - rr;
      rr = nr;
      cc = nc;
    }
    return [rr, cc];
  }, []);
  const unrotCell = useCallback((r: number, c: number, steps: number): [number, number] => {
    let rr = r;
    let cc = c;
    const inv = (4 - (steps % 4)) % 4;
    for (let i = 0; i < inv; i++) {
      const nr = cc;
      const nc = 14 - rr;
      rr = nr;
      cc = nc;
    }
    return [rr, cc];
  }, []);

  const activeMoveSeat = controlledSeatFor(turn, tokens);
  const myMovable = dice !== null && turn === myCtrlSeat ? new Set(movableFor(activeMoveSeat, dice, tokens)) : new Set<number>();

  // Group all tokens by quantized coordinate (rotated into player's Bottom-Left perspective)
  const tokenRenderList = useMemo(() => {
    const buckets = new Map<string, Array<{ p: number; t: number; r: number; c: number; step: number }>>();
    for (const p of activeSeats) {
      for (let t = 0; t < 4; t++) {
        const step = tokens[p]![t]!;
        const [rawR, rawC] = ludoTokenCoord(p, t, step);
        const [r, c] = rotPoint(rawR, rawC, rotSteps);
        const key = `${r.toFixed(1)}_${c.toFixed(1)}`;
        const arr = buckets.get(key) ?? [];
        arr.push({ p, t, r, c, step });
        buckets.set(key, arr);
      }
    }
    const items: Array<{ p: number; t: number; topPct: number; leftPct: number; scale: number; step: number }> = [];
    for (const arr of buckets.values()) {
      const n = arr.length;
      arr.forEach((it, idx) => {
        const angle = n > 1 ? (idx / n) * Math.PI * 2 : 0;
        const spread = n > 1 ? 0.2 : 0;
        items.push({
          p: it.p,
          t: it.t,
          topPct: ((it.r + Math.sin(angle) * spread) / 15) * 100,
          leftPct: ((it.c + Math.cos(angle) * spread) / 15) * 100,
          scale: n > 2 ? 0.72 : n === 2 ? 0.82 : 1,
          step: it.step,
        });
      });
    }
    return items;
  }, [activeSeats, rotPoint, rotSteps, tokens]);

  const cellStyle = (r: number, c: number): { bg: string; star?: string } => {
    // Colored home stretch lanes
    if (r === 7 && c >= 1 && c <= 5) return { bg: '#EF4444' };
    if (c === 7 && r >= 1 && r <= 5) return { bg: '#2563EB' };
    if (r === 7 && c >= 9 && c <= 13) return { bg: '#EAB308' };
    if (c === 7 && r >= 9 && r <= 13) return { bg: '#16A34A' };
    // Colored start squares with stars
    if (r === 6 && c === 1) return { bg: '#EF4444', star: '#FFFFFF' };
    if (r === 1 && c === 8) return { bg: '#2563EB', star: '#FFFFFF' };
    if (r === 8 && c === 13) return { bg: '#EAB308', star: '#111827' };
    if (r === 13 && c === 6) return { bg: '#16A34A', star: '#FFFFFF' };
    // 4 Neutral Star safe squares
    if (r === 2 && c === 6) return { bg: '#FEF3C7', star: '#2563EB' };
    if (r === 6 && c === 12) return { bg: '#FEF3C7', star: '#CA8A04' };
    if (r === 12 && c === 8) return { bg: '#FEF3C7', star: '#16A34A' };
    if (r === 8 && c === 2) return { bg: '#FEF3C7', star: '#EF4444' };
    return { bg: '#F8FAFC' };
  };

  const cornerPosForSeat = (p: number): string => {
    const viewCorner = (p + rotSteps) % 4;
    if (viewCorner === 0) return 'top-0 left-0';
    if (viewCorner === 1) return 'top-0 right-0';
    if (viewCorner === 2) return 'bottom-0 right-0';
    return 'bottom-0 left-0';
  };
  const topLeftSeat = (myCtrlSeat + 1) % 4;
  const topRightSeat = (myCtrlSeat + 2) % 4;
  const bottomLeftSeat = myCtrlSeat;
  const bottomRightSeat = (myCtrlSeat + 3) % 4;
  const seatDisplayName = (s: number) => {
    const idx = activeSeats.indexOf(s);
    if (multiplayer && idx >= 0 && playerNames[idx]) return playerNames[idx]!;
    if (s === myCtrlSeat) return `${LUDO_PLAYERS[s]!.name} (YOU)`;
    return multiplayer ? `${LUDO_PLAYERS[s]!.name}` : `${LUDO_PLAYERS[s]!.name} Bot`;
  };
  const renderCornerBadge = (s: number) => {
    const pl = LUDO_PLAYERS[s]!;
    const active = activeSeats.includes(s);
    const isTurn = turn === s;
    const homeCount = tokens[s]!.filter((x) => x >= LUDO_HOME_STEP).length;
    return (
      <div
        key={`badge-${s}`}
        className={cn(
          'flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition-all',
          !active && 'opacity-35',
          isTurn ? 'ring-2 ring-white/80 shadow-lg' : 'border-line bg-surface-2/80',
        )}
        style={isTurn ? { borderColor: pl.hex, backgroundColor: `${pl.hex}26` } : undefined}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: pl.hex }} />
          <span className="truncate font-extrabold text-fg">{seatDisplayName(s)}</span>
          <span className="shrink-0 text-[10px] font-bold text-amber-300">👑{homeCount}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1 rounded-lg bg-black/55 px-2 py-0.5 font-mono text-[11px] font-black text-white">
          <span>🎲 {isTurn ? (dice ?? lastRoll) : '—'}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="flex w-full max-w-[780px] flex-col items-center justify-center gap-3 md:flex-row md:items-center">
      {/* Left Column: Top Players Strip + 15x15 Rotated Board + Bottom Players Strip */}
      <div className="flex w-full max-w-[min(94vw,470px)] shrink-0 flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          {renderCornerBadge(topLeftSeat)}
          {renderCornerBadge(topRightSeat)}
        </div>

        <div className="relative aspect-square w-full select-none overflow-hidden rounded-[24px] border-[4px] border-amber-400/90 bg-slate-900 shadow-[0_14px_45px_rgba(0,0,0,0.65)]">
          {/* 15x15 Track Cells */}
          <div
            className="grid h-full w-full"
            style={{ gridTemplateColumns: 'repeat(15, minmax(0, 1fr))', gridTemplateRows: 'repeat(15, minmax(0, 1fr))' }}
          >
            {Array.from({ length: 225 }).map((_, idx) => {
              const vr = Math.floor(idx / 15);
              const vc = idx % 15;
              const [r, c] = unrotCell(vr, vc, rotSteps);
              const inYard = (r < 6 && c < 6) || (r < 6 && c >= 9) || (r >= 9 && c < 6) || (r >= 9 && c >= 9);
              const inCenter = r >= 6 && r <= 8 && c >= 6 && c <= 8;
              if (inYard || inCenter) return <div key={idx} />;
              const st = cellStyle(r, c);
              return (
                <div
                  key={idx}
                  className="relative flex items-center justify-center border-[0.5px] border-slate-400/70"
                  style={{ backgroundColor: st.bg }}
                >
                  {st.star && (
                    <svg viewBox="0 0 24 24" className="h-[68%] w-[68%]" fill={st.star}>
                      <path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.3 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z" />
                    </svg>
                  )}
                </div>
              );
            })}
          </div>

          {/* 4 Colored 6x6 Corner Yards (Rotated so YOU are Bottom-Left!) */}
          {[0, 1, 2, 3].map((p) => {
            const pl = LUDO_PLAYERS[p]!;
            const isTurn = turn === p;
            const inactive = !activeSeats.includes(p);
            const homeCount = tokens[p]!.filter((s) => s >= LUDO_HOME_STEP).length;
            const label = p === myCtrlSeat ? `${pl.name.toUpperCase()} (YOU)` : effectiveTeamMode ? `${pl.name.toUpperCase()} · ${p % 2 === 0 ? 'ALPHA' : 'BRAVO'}` : pl.name.toUpperCase();
            return (
              <div
                key={p}
                className={cn(
                  'absolute flex h-[40%] w-[40%] items-center justify-center p-[5.5%] transition-all',
                  cornerPosForSeat(p),
                  inactive && 'opacity-35 grayscale',
                )}
                style={{
                  backgroundColor: pl.hex,
                  boxShadow: isTurn ? `inset 0 0 0 4px #FFFFFF` : 'inset 0 0 0 1px rgba(0,0,0,0.25)',
                }}
              >
                <div className="h-full w-full rounded-2xl bg-white shadow-inner ring-2 ring-black/10" />
                <div className="pointer-events-none absolute bottom-1 flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[9px] font-black tracking-wide text-white">
                  <span>{label}</span>
                  <span className="text-amber-300">👑{homeCount}</span>
                </div>
              </div>
            );
          })}

          {/* Pixel-Perfect Circular Yard Pads Rotated 1:1 */}
          {LUDO_YARD_PADS.map((pads, p) => {
            const pl = LUDO_PLAYERS[p]!;
            const inactive = !activeSeats.includes(p);
            return pads.map(([rawR, rawC], padIdx) => {
              const [r, c] = rotPoint(rawR, rawC, rotSteps);
              return (
                <div
                  key={`pad-${p}-${padIdx}`}
                  style={{
                    top: `${(r / 15) * 100}%`,
                    left: `${(c / 15) * 100}%`,
                    transform: 'translate(-50%, -50%)',
                    borderColor: pl.hex,
                    backgroundColor: `${pl.hex}22`,
                  }}
                  className={cn(
                    'pointer-events-none absolute z-[5] h-[8.4%] w-[8.4%] rounded-full border-2 shadow-inner',
                    inactive && 'opacity-35',
                  )}
                />
              );
            });
          })}

          {/* Center 3x3 Home Finish 4-Color Crown Triangles (Rotated with board) */}
          <div className="pointer-events-none absolute left-[40%] top-[40%] h-[20%] w-[20%] overflow-hidden border border-slate-900/50">
            <svg viewBox="0 0 100 100" className="h-full w-full" style={{ transform: `rotate(${rotSteps * 90}deg)` }}>
              <polygon points="0,0 50,50 0,100" fill="#EF4444" stroke="#0F172A" strokeWidth="1.5" />
              <polygon points="0,0 100,0 50,50" fill="#2563EB" stroke="#0F172A" strokeWidth="1.5" />
              <polygon points="100,0 100,100 50,50" fill="#EAB308" stroke="#0F172A" strokeWidth="1.5" />
              <polygon points="0,100 100,100 50,50" fill="#16A34A" stroke="#0F172A" strokeWidth="1.5" />
              <circle cx="50" cy="50" r="15" fill="#111827" stroke="#FBBF24" strokeWidth="2.5" />
              <path d="M43 54l1.5-8 5.5 4 5.5-4 1.5 8z" fill="#FBBF24" />
            </svg>
          </div>

          {/* Interactive Sliding Tokens Layer */}
          {tokenRenderList.map(({ p, t, topPct, leftPct, scale, step }) => {
            const canTap = started && p === activeMoveSeat && myMovable.has(t);
            const pl = LUDO_PLAYERS[p]!;
            return (
              <button
                key={`${p}-${t}`}
                type="button"
                onClick={() => {
                  if (canTap && dice !== null) {
                    executeMove(p, t, dice, turn, tokens, sixStreak);
                  }
                }}
                style={{
                  top: `${topPct}%`,
                  left: `${leftPct}%`,
                  transform: `translate(-50%, -50%) scale(${canTap ? scale * 1.18 : scale})`,
                  zIndex: canTap ? 40 : step >= 0 ? 20 : 12,
                }}
                className={cn(
                  'absolute flex h-[6.2%] w-[6.2%] items-center justify-center rounded-full border-[2.5px] border-white shadow-[0_4px_10px_rgba(0,0,0,0.65)] transition-all duration-200',
                  canTap ? 'cursor-pointer ring-4 ring-amber-300 animate-pulse' : 'pointer-events-none',
                )}
                title={`${pl.name} Token #${t + 1}`}
              >
                <span
                  className="flex h-full w-full items-center justify-center rounded-full text-[9px] font-black leading-none text-white"
                  style={{
                    background: `radial-gradient(circle at 30% 30%, #ffffff88, ${pl.hex} 48%, ${pl.dark} 100%)`,
                  }}
                >
                  {step >= LUDO_HOME_STEP ? '★' : t + 1}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {renderCornerBadge(bottomLeftSeat)}
          {renderCornerBadge(bottomRightSeat)}
        </div>
      </div>

      {/* Side Control Dock on Desktop/Tablet (Dice + Mode + Turn Status — Zero Scrolling Needed!) */}
      <div className="flex w-full max-w-[440px] shrink-0 flex-col gap-2.5 md:w-[236px]">
        {!multiplayer && (
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              ['2p', '1v1 Bot'],
              ['4p', '4P Classic'],
              ['2v2', '2v2 Teams'],
            ] as const).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => resetBoard(id)}
                className={cn(
                  'rounded-full px-3 py-1.5 text-xs font-extrabold transition-all',
                  soloPreset === id ? 'bg-primary text-white shadow' : 'border border-line bg-surface-2 text-muted hover:text-fg',
                )}
              >
                {lbl}
              </button>
            ))}
          </div>
        )}

        <div
          className="rounded-2xl border p-3.5 text-xs font-bold"
          style={{ borderColor: `${LUDO_PLAYERS[turn]!.hex}80`, backgroundColor: `${LUDO_PLAYERS[turn]!.hex}1c` }}
        >
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white/50" style={{ backgroundColor: LUDO_PLAYERS[turn]!.hex }} />
            <span className="font-black text-fg">{LUDO_PLAYERS[turn]!.name}&apos;s Turn</span>
          </div>
          <p className="mt-1.5 leading-relaxed text-fg/90">{status}</p>
        </div>

        <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface-2/80 p-4">
          <PipDice
            value={dice ?? lastRoll}
            rolling={rolling}
            disabled={!started || rolling || Boolean(winner) || dice !== null || turn !== myCtrlSeat}
            color={LUDO_PLAYERS[turn]!.hex}
            onRoll={handleRoll}
          />
          <p className="text-center text-[11px] text-muted">
            {effectiveTeamMode
              ? 'Alpha (Red + Yellow) vs Bravo (Blue + Green)'
              : 'Roll 6 to unlock · Captures & Home grant bonus rolls'}
          </p>
          <Button size="sm" variant="secondary" className="w-full rounded-full" disabled={multiplayer && !isHost} onClick={() => resetBoard()}>
            Reset Match
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. CHECKERS PRO — FULL MULTI-JUMP CHAIN CAPTURES (CUT 2, 3, 4+ IN ONE TURN!)
 * ========================================================================== */

interface CheckersMove {
  from: number;
  to: number;
  captured?: number;
}

function checkersMovesForPiece(board: number[], idx: number, jumpsOnly: boolean): CheckersMove[] {
  const piece = board[idx]!;
  if (piece === 0) return [];
  const side = piece > 0 ? 1 : -1;
  const isKing = Math.abs(piece) === 2;
  const r = Math.floor(idx / 8);
  const c = idx % 8;

  // International / Sri Lankan Draughts rules:
  // - Regular pieces step forward diagonally; Kings step all 4 diagonals.
  // - Captures (including backward multi-jump chain cuts!) are legal in ALL 4 diagonal directions!
  const stepDirs: Array<[number, number]> = [];
  if (side === 1 || isKing) stepDirs.push([-1, -1], [-1, 1]);
  if (side === -1 || isKing) stepDirs.push([1, -1], [1, 1]);
  const captureDirs: Array<[number, number]> = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

  const jumps: CheckersMove[] = [];
  for (const [dr, dc] of captureDirs) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
    const mid = nr * 8 + nc;
    if (board[mid] !== 0 && Math.sign(board[mid]!) !== side) {
      const jr = nr + dr;
      const jc = nc + dc;
      if (jr >= 0 && jr < 8 && jc >= 0 && jc < 8 && board[jr * 8 + jc] === 0) {
        jumps.push({ from: idx, to: jr * 8 + jc, captured: mid });
      }
    }
  }
  if (jumps.length > 0 || jumpsOnly) return jumps;

  const steps: CheckersMove[] = [];
  for (const [dr, dc] of stepDirs) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
    const mid = nr * 8 + nc;
    if (board[mid] === 0) {
      steps.push({ from: idx, to: mid });
    }
  }
  return steps;
}

function allCheckersMoves(board: number[], side: number, lockedPiece: number | null): CheckersMove[] {
  if (lockedPiece !== null) {
    return checkersMovesForPiece(board, lockedPiece, true);
  }
  const jumps: CheckersMove[] = [];
  const steps: CheckersMove[] = [];
  for (let i = 0; i < 64; i++) {
    if (Math.sign(board[i]!) !== side) continue;
    const j = checkersMovesForPiece(board, i, true);
    jumps.push(...j);
    if (jumps.length === 0) {
      steps.push(...checkersMovesForPiece(board, i, false));
    }
  }
  return jumps.length > 0 ? jumps : steps;
}

function makeInitialCheckersBoard(): number[] {
  const b = Array<number>(64).fill(0);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) {
        if (r < 3) b[r * 8 + c] = -1; // Cyan / AI top
        if (r > 4) b[r * 8 + c] = 1;  // Pink / You bottom
      }
    }
  }
  return b;
}

// Recursive multi-jump chain evaluator so AI executes real 2-4 piece cuts!
function findBestBotCheckersChain(board: number[], side: number, locked: number | null): { score: number; chain: CheckersMove[] } {
  const moves = allCheckersMoves(board, side, locked);
  if (moves.length === 0) return { score: -999, chain: [] };

  let bestScore = -9999;
  let bestChain: CheckersMove[] = [moves[0]!];

  for (const m of moves) {
    const nb = [...board];
    let p = nb[m.from]!;
    nb[m.from] = 0;
    if (m.captured !== undefined) nb[m.captured] = 0;
    const toRow = Math.floor(m.to / 8);
    if (p === 1 && toRow === 0) p = 2;
    if (p === -1 && toRow === 7) p = -2;
    nb[m.to] = p;

    let stepScore = m.captured !== undefined ? 45 : 0;
    if (Math.abs(p) === 2 && Math.abs(board[m.from]!) === 1) stepScore += 30;
    // Prefer center control & advancement
    const col = m.to % 8;
    stepScore += (3.5 - Math.abs(col - 3.5)) * 2 + (side === -1 ? toRow : 7 - toRow);

    if (m.captured !== undefined) {
      const followUps = checkersMovesForPiece(nb, m.to, true);
      if (followUps.length > 0) {
        const sub = findBestBotCheckersChain(nb, side, m.to);
        const total = stepScore + sub.score;
        if (total > bestScore) {
          bestScore = total;
          bestChain = [m, ...sub.chain];
        }
        continue;
      }
    }

    // Penalize moving into an immediate opponent capture
    const oppJumps = allCheckersMoves(nb, -side, null).filter((om) => om.captured !== undefined);
    if (oppJumps.length > 0) stepScore -= 35;

    if (stepScore > bestScore) {
      bestScore = stepScore;
      bestChain = [m];
    }
  }
  return { score: bestScore, chain: bestChain };
}

export function CheckersGame({
  multiplayer,
  mySeat,
  roomState,
  isHost,
  started,
  onSyncState,
  onScoreUpdate,
  onGameEnd,
}: ArcadeGameProps) {
  const [board, setBoard] = useState<number[]>(makeInitialCheckersBoard);
  const [turn, setTurn] = useState<number>(1); // 1 = Pink (bottom), -1 = Cyan (top)
  const [selected, setSelected] = useState<number | null>(null);
  const [chainPiece, setChainPiece] = useState<number | null>(null);
  const [chainCount, setChainCount] = useState<number>(0);
  const [myCaps, setMyCaps] = useState(0);
  const [oppCaps, setOppCaps] = useState(0);
  const [winner, setWinner] = useState<number>(0);
  const [banner, setBanner] = useState('Your Turn (Pink) · Chain-cut multiple pieces in one turn!');
  const endedRef = useRef(false);

  useEffect(() => {
    if (!multiplayer) return;
    const rb = roomState.board as number[] | undefined;
    if (Array.isArray(rb) && rb.length === 64) {
      setBoard(rb);
      if (typeof roomState.turn === 'number') setTurn(roomState.turn);
      setChainPiece(typeof roomState.chainPiece === 'number' ? roomState.chainPiece : null);
      const remoteWinner = typeof roomState.winner === 'number' ? roomState.winner : 0;
      setWinner(remoteWinner);
      setSelected(typeof roomState.chainPiece === 'number' ? roomState.chainPiece : null);
      if (remoteWinner === 0) {
        setBanner(
          roomState.turn === -1
            ? 'Cyan Turn \u00b7 Chain-cut multiple pieces in one turn!'
            : 'Your Turn (Pink) \u00b7 Chain-cut multiple pieces in one turn!',
        );
      }
    }
    if (typeof roomState.winner !== 'number' || roomState.winner === 0) endedRef.current = false;
  }, [multiplayer, roomState]);

  const mySide = multiplayer ? (mySeat % 2 === 0 ? 1 : -1) : 1;

  useEffect(() => {
    if (!multiplayer) return;
    const winnerSide = typeof roomState.winner === 'number' ? roomState.winner : 0;
    if (winnerSide === 0 || endedRef.current) return;
    endedRef.current = true;
    const won = winnerSide === mySide;
    const label = winnerSide === 1 ? 'Pink Wins Checkers Pro!' : 'Cyan Wins Checkers Pro!';
    const finalScore = myCaps * 50 + (won ? 300 : 40);
    onScoreUpdate(finalScore);
    onGameEnd(finalScore, won, label);
  }, [multiplayer, myCaps, mySide, onGameEnd, onScoreUpdate, roomState]);

  const legalMoves = useMemo(() => (winner !== 0 ? [] : allCheckersMoves(board, turn, chainPiece)), [board, turn, chainPiece, winner]);
  const mustCapture = legalMoves.some((m) => m.captured !== undefined);
  const activeMoves = useMemo(
    () => (selected !== null ? legalMoves.filter((m) => m.from === selected) : []),
    [legalMoves, selected],
  );
  const movableSources = useMemo(() => new Set(legalMoves.map((m) => m.from)), [legalMoves]);

  const applySingleStep = useCallback(
    (curBoard: number[], m: CheckersMove, curTurn: number, curChainCount: number, curMyCaps: number, curOppCaps: number) => {
      const nb = [...curBoard];
      let piece = nb[m.from]!;
      nb[m.from] = 0;
      let nextMyCaps = curMyCaps;
      let nextOppCaps = curOppCaps;
      let nextChainCount = curChainCount;

      if (m.captured !== undefined) {
        nb[m.captured] = 0;
        nextChainCount += 1;
        if (curTurn === mySide) {
          nextMyCaps += 1;
          onScoreUpdate(nextMyCaps * 50 + (nextChainCount > 1 ? nextChainCount * 35 : 0));
        } else {
          nextOppCaps += 1;
        }
      }

      const toRow = Math.floor(m.to / 8);
      if (piece === 1 && toRow === 0) piece = 2;
      if (piece === -1 && toRow === 7) piece = -2;
      nb[m.to] = piece;

      // CHECK FOR MULTI-JUMP CHAIN CONTINUATION (2, 3, 4+ cuts in ONE turn!)
      if (m.captured !== undefined) {
        const moreJumps = checkersMovesForPiece(nb, m.to, true);
        if (moreJumps.length > 0) {
          const msg = `🔥 ${nextChainCount}x MULTI-JUMP ACTIVE! Keep cutting with this piece!`;
          setBoard(nb);
          setChainPiece(m.to);
          setSelected(m.to);
          setChainCount(nextChainCount);
          setMyCaps(nextMyCaps);
          setOppCaps(nextOppCaps);
          setBanner(msg);
          if (multiplayer) {
            onSyncState({ state: { board: nb, turn: curTurn, chainPiece: m.to, winner: 0 }, turnSeat: curTurn === 1 ? 0 : 1 });
          }
          return { nextBoard: nb, finishedTurn: false, winnerSide: 0, nextMyCaps, nextOppCaps, nextChainCount };
        }
      }

      const nextTurn = -curTurn;
      const oppHasPieces = nb.some((v) => Math.sign(v) === nextTurn);
      const oppHasMoves = oppHasPieces && allCheckersMoves(nb, nextTurn, null).length > 0;
      const winSide = !oppHasMoves ? curTurn : 0;

      setBoard(nb);
      setChainPiece(null);
      setSelected(null);
      setChainCount(0);
      setMyCaps(nextMyCaps);
      setOppCaps(nextOppCaps);

      if (winSide !== 0) {
        setWinner(winSide);
        const label = winSide === 1 ? 'Pink Wins Checkers Pro!' : 'Cyan Wins Checkers Pro!';
        endedRef.current = true;
        setBanner(`🏆 ${label}`);
        if (multiplayer) {
          onSyncState({ state: { board: nb, turn: nextTurn, chainPiece: null, winner: winSide }, status: 'FINISHED', winnerText: label });
        }
        onGameEnd(nextMyCaps * 50 + (winSide === mySide ? 300 : 40), winSide === mySide, label);
      } else {
        setTurn(nextTurn);
        setBanner(
          nextChainCount >= 2
            ? `💥 Awesome ${nextChainCount}x multi-cut! ${nextTurn === 1 ? 'Pink' : 'Cyan'}'s turn.`
            : nextTurn === 1
              ? 'Your Turn (Pink)'
              : 'Cyan Thinking...',
        );
        if (multiplayer) {
          onSyncState({ state: { board: nb, turn: nextTurn, chainPiece: null, winner: 0 }, turnSeat: nextTurn === 1 ? 0 : 1 });
        }
      }
      return { nextBoard: nb, finishedTurn: true, winnerSide: winSide, nextMyCaps, nextOppCaps, nextChainCount };
    },
    [multiplayer, mySide, onGameEnd, onScoreUpdate, onSyncState],
  );

  // Bot executes full animated multi-jump chains!
  useEffect(() => {
    if (multiplayer || winner !== 0 || turn !== -1) return;
    const { chain } = findBestBotCheckersChain(board, -1, chainPiece);
    if (chain.length === 0) return;
    const timer = window.setTimeout(() => {
      applySingleStep(board, chain[0]!, -1, chainCount, myCaps, oppCaps);
    }, 360);
    return () => window.clearTimeout(timer);
  }, [applySingleStep, board, chainCount, chainPiece, multiplayer, myCaps, oppCaps, turn, winner]);

  const handleSquareClick = (idx: number) => {
    if (!started || winner !== 0) return;
    if (turn !== mySide) return;

    const chosenMove = activeMoves.find((m) => m.to === idx);
    if (chosenMove) {
      applySingleStep(board, chosenMove, turn, chainCount, myCaps, oppCaps);
      return;
    }

    if (chainPiece !== null) {
      setSelected(chainPiece);
      return;
    }

    if (movableSources.has(idx)) {
      setSelected(idx);
    }
  };

  const reset = () => {
    if (multiplayer && !isHost) return;
    endedRef.current = false;
    const fresh = makeInitialCheckersBoard();
    setBoard(fresh);
    setTurn(1);
    setSelected(null);
    setChainPiece(null);
    setChainCount(0);
    setMyCaps(0);
    setOppCaps(0);
    setWinner(0);
    setBanner('Your Turn (Pink) · Chain-cut multiple pieces in one turn!');
    if (multiplayer) {
      onSyncState({ state: { board: fresh, turn: 1, chainPiece: null, winner: 0 }, turnSeat: 0, status: 'PLAYING', winnerText: null });
    }
  };

  const targetSet = new Set(activeMoves.map((m) => m.to));
  const capturableEnemySet = new Set(activeMoves.filter((m) => m.captured !== undefined).map((m) => m.captured!));

  return (
    <div className="flex w-full max-w-[440px] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between rounded-2xl border border-line bg-surface-2/80 px-4 py-2.5 text-xs">
        <span className="font-black text-primary">Pink Cuts: {myCaps}</span>
        <span className={cn('font-extrabold', chainPiece !== null ? 'text-amber-300 animate-pulse' : 'text-fg')}>
          {banner}
        </span>
        <span className="font-black text-accent">Cyan Cuts: {oppCaps}</span>
      </div>

      {mustCapture && turn === mySide && winner === 0 && (
        <div className="rounded-full border border-amber-400/50 bg-amber-500/15 px-3.5 py-1 text-[11px] font-black text-amber-300">
          {chainPiece !== null ? `🔥 MULTI-CUT CHAIN (${chainCount}x)! Tap glowing green square!` : '⚡ Mandatory Capture! Tap a gold-ringed piece to jump.'}
        </div>
      )}

      <div
        className="grid aspect-square w-full max-w-[min(92vw,410px,62vh)] grid-cols-8 overflow-hidden rounded-2xl border-[5px] border-[#3B2618] bg-[#141722] shadow-[0_18px_45px_rgba(0,0,0,0.75)] ring-1 ring-amber-400/35"
        style={{ gridTemplateRows: 'repeat(8, minmax(0, 1fr))' }}
      >
        {board.map((piece, idx) => {
          const r = Math.floor(idx / 8);
          const c = idx % 8;
          const dark = (r + c) % 2 === 1;
          const isSel = selected === idx;
          const isTarget = targetSet.has(idx);
          const isJumpSource = mustCapture && turn === mySide && movableSources.has(idx);
          const isEnemyTargeted = capturableEnemySet.has(idx);

          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleSquareClick(idx)}
              className={cn(
                'relative flex items-center justify-center transition-colors',
                dark
                  ? 'bg-gradient-to-br from-[#121622] to-[#0B0E17]'
                  : 'bg-gradient-to-br from-[#343A52] to-[#272C40]',
                isSel && 'bg-amber-500/35 ring-2 ring-inset ring-amber-300',
                isTarget && 'bg-emerald-500/35 ring-2 ring-inset ring-emerald-400',
              )}
            >
              {isTarget && (
                <span className="h-3.5 w-3.5 rounded-full bg-emerald-400 shadow-[0_0_12px_#34D399] animate-pulse" />
              )}
              {piece !== 0 && (
                <div
                  className={cn(
                    'flex h-[78%] w-[78%] items-center justify-center rounded-full border-2 shadow-[0_6px_12px_rgba(0,0,0,0.65),inset_0_2px_4px_rgba(255,255,255,0.45)] transition-transform',
                    piece > 0
                      ? 'border-rose-200/90 bg-gradient-to-br from-rose-400 via-[#FE2C55] to-rose-900'
                      : 'border-cyan-200/90 bg-gradient-to-br from-cyan-300 via-cyan-500 to-teal-900',
                    isJumpSource && 'ring-2 ring-amber-300 scale-105',
                    isEnemyTargeted && 'ring-2 ring-red-500 opacity-85',
                  )}
                >
                  <div className="flex h-[72%] w-[72%] items-center justify-center rounded-full border border-white/25">
                    {Math.abs(piece) === 2 && (
                      <svg viewBox="0 0 24 24" className="h-[72%] w-[72%] drop-shadow" fill="#FDE047" stroke="#713F12" strokeWidth="1.2">
                        <path d="M3 17h18l-1.5-9-4.5 4L12 5l-3 7-4.5-4zM4 19h16v2H4z" />
                      </svg>
                    )}
                  </div>
                </div>
              )}
            </button>
          );
        })}
      </div>

      <Button size="sm" variant="secondary" className="rounded-full px-5" disabled={multiplayer && !isHost} onClick={reset}>
        Reset Checkers Pro
      </Button>
    </div>
  );
}

/* ============================================================================
 * 3. CONNECT FOUR — ROYAL BLUE BOARD + GRAVITY ANIMATION + 4-PLY MINIMAX AI
 * ========================================================================== */

const C4_ROWS = 6;
const C4_COLS = 7;

function c4DropRow(g: number[], col: number): number {
  for (let r = C4_ROWS - 1; r >= 0; r--) {
    if (g[r * C4_COLS + col] === 0) return r;
  }
  return -1;
}

function c4Winner(g: number[]): { winner: number; cells: number[] } {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < C4_ROWS; r++) {
    for (let c = 0; c < C4_COLS; c++) {
      const v = g[r * C4_COLS + c]!;
      if (v === 0) continue;
      for (const [dr, dc] of dirs) {
        const line = [r * C4_COLS + c];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr! * k;
          const nc = c + dc! * k;
          if (nr < 0 || nr >= C4_ROWS || nc < 0 || nc >= C4_COLS || g[nr * C4_COLS + nc] !== v) break;
          line.push(nr * C4_COLS + nc);
        }
        if (line.length === 4) return { winner: v, cells: line };
      }
    }
  }
  if (g.every((v) => v !== 0)) return { winner: 3, cells: [] };
  return { winner: 0, cells: [] };
}

function c4Eval(g: number[]): number {
  let score = 0;
  // Center column control bonus
  for (let r = 0; r < C4_ROWS; r++) {
    if (g[r * C4_COLS + 3] === 2) score += 4;
    else if (g[r * C4_COLS + 3] === 1) score -= 4;
  }
  const scoreWin = (a: number, b: number, c: number, d: number) => {
    const arr = [a, b, c, d];
    const c2 = arr.filter((x) => x === 2).length;
    const c1 = arr.filter((x) => x === 1).length;
    const c0 = arr.filter((x) => x === 0).length;
    if (c2 === 4) return 10000;
    if (c1 === 4) return -10000;
    if (c2 === 3 && c0 === 1) return 18;
    if (c2 === 2 && c0 === 2) return 4;
    if (c1 === 3 && c0 === 1) return -22;
    if (c1 === 2 && c0 === 2) return -4;
    return 0;
  };
  for (let r = 0; r < C4_ROWS; r++) {
    for (let c = 0; c < C4_COLS; c++) {
      if (c <= C4_COLS - 4) score += scoreWin(g[r * 7 + c]!, g[r * 7 + c + 1]!, g[r * 7 + c + 2]!, g[r * 7 + c + 3]!);
      if (r <= C4_ROWS - 4) score += scoreWin(g[r * 7 + c]!, g[(r + 1) * 7 + c]!, g[(r + 2) * 7 + c]!, g[(r + 3) * 7 + c]!);
      if (r <= C4_ROWS - 4 && c <= C4_COLS - 4) score += scoreWin(g[r * 7 + c]!, g[(r + 1) * 7 + c + 1]!, g[(r + 2) * 7 + c + 2]!, g[(r + 3) * 7 + c + 3]!);
      if (r >= 3 && c <= C4_COLS - 4) score += scoreWin(g[r * 7 + c]!, g[(r - 1) * 7 + c + 1]!, g[(r - 2) * 7 + c + 2]!, g[(r - 3) * 7 + c + 3]!);
    }
  }
  return score;
}

function c4Minimax(g: number[], depth: number, alpha: number, beta: number, maximizing: boolean): [number, number] {
  const w = c4Winner(g).winner;
  if (w === 2) return [100000 + depth, -1];
  if (w === 1) return [-100000 - depth, -1];
  if (w === 3 || depth === 0) return [c4Eval(g), -1];

  const order = [3, 2, 4, 1, 5, 0, 6].filter((c) => c4DropRow(g, c) >= 0);
  let bestCol = order[0]!;
  if (maximizing) {
    let val = -Infinity;
    for (const c of order) {
      const r = c4DropRow(g, c);
      g[r * 7 + c] = 2;
      const [s] = c4Minimax(g, depth - 1, alpha, beta, false);
      g[r * 7 + c] = 0;
      if (s > val) {
        val = s;
        bestCol = c;
      }
      alpha = Math.max(alpha, val);
      if (alpha >= beta) break;
    }
    return [val, bestCol];
  } else {
    let val = Infinity;
    for (const c of order) {
      const r = c4DropRow(g, c);
      g[r * 7 + c] = 1;
      const [s] = c4Minimax(g, depth - 1, alpha, beta, true);
      g[r * 7 + c] = 0;
      if (s < val) {
        val = s;
        bestCol = c;
      }
      beta = Math.min(beta, val);
      if (alpha >= beta) break;
    }
    return [val, bestCol];
  }
}

export function ConnectFourGame({
  multiplayer,
  mySeat,
  roomState,
  isHost,
  started,
  onSyncState,
  onScoreUpdate,
  onGameEnd,
}: ArcadeGameProps) {
  const [grid, setGrid] = useState<number[]>(() => Array(C4_ROWS * C4_COLS).fill(0));
  const [turn, setTurn] = useState<number>(1);
  const [hoverCol, setHoverCol] = useState<number | null>(null);
  const [lastCell, setLastCell] = useState<number>(-1);
  const [wins, setWins] = useState({ p1: 0, p2: 0 });
  const endedRef = useRef(false);

  useEffect(() => {
    if (!multiplayer) return;
    const rg = roomState.grid as number[] | undefined;
    if (Array.isArray(rg) && rg.length === 42) {
      setGrid(rg);
      if (typeof roomState.turn === 'number') setTurn(roomState.turn);
      if (typeof roomState.lastCell === 'number') setLastCell(roomState.lastCell);
      if (c4Winner(rg).winner === 0) endedRef.current = false;
    }
  }, [multiplayer, roomState]);

  const mySide = multiplayer ? (mySeat % 2 === 0 ? 1 : 2) : 1;

  useEffect(() => {
    if (!multiplayer) return;
    const winnerSide = typeof roomState.winner === 'number' ? roomState.winner : c4Winner(grid).winner;
    if (winnerSide === 0 || endedRef.current) return;
    endedRef.current = true;
    const won = winnerSide === mySide;
    const pts = won ? 250 : winnerSide === 3 ? 80 : 25;
    onScoreUpdate(pts);
    onGameEnd(pts, won, winnerSide === 3 ? 'Connect Four Draw!' : won ? 'You Connected 4!' : 'Opponent Connected 4');
  }, [grid, multiplayer, mySide, onGameEnd, onScoreUpdate, roomState]);

  const result = useMemo(() => c4Winner(grid), [grid]);
  const winSet = useMemo(() => new Set(result.cells), [result.cells]);

  const dropInCol = useCallback(
    (col: number, actor: number, curGrid: number[]) => {
      if (!started) return;
      const row = c4DropRow(curGrid, col);
      if (row < 0) return;
      const ng = [...curGrid];
      const cell = row * C4_COLS + col;
      ng[cell] = actor;
      const res = c4Winner(ng);
      const nextTurn = res.winner === 0 ? (actor === 1 ? 2 : 1) : actor;
      setGrid(ng);
      setLastCell(cell);
      setTurn(nextTurn);

      if (multiplayer) {
        onSyncState({
          state: { grid: ng, turn: nextTurn, lastCell: cell, winner: res.winner },
          turnSeat: nextTurn - 1,
          status: res.winner ? 'FINISHED' : 'PLAYING',
          winnerText: res.winner === 3 ? 'Draw!' : res.winner === 1 ? 'Red Connects 4!' : res.winner === 2 ? 'Yellow Connects 4!' : null,
        });
      }
      if (res.winner !== 0) {
        if (res.winner === 1) setWins((w) => ({ ...w, p1: w.p1 + 1 }));
        if (res.winner === 2) setWins((w) => ({ ...w, p2: w.p2 + 1 }));
        const won = res.winner === mySide;
        const pts = won ? 250 : res.winner === 3 ? 80 : 25;
        endedRef.current = true;
        onScoreUpdate(pts);
        onGameEnd(pts, won, res.winner === 3 ? 'Connect Four Draw!' : won ? 'You Connected 4!' : 'Opponent Connected 4');
      }
    },
    [multiplayer, mySide, onGameEnd, onScoreUpdate, onSyncState, started],
  );

  useEffect(() => {
    if (!started || multiplayer || result.winner !== 0 || turn !== 2) return;
    const t = window.setTimeout(() => {
      const [, col] = c4Minimax([...grid], 4, -Infinity, Infinity, true);
      if (col >= 0) dropInCol(col, 2, grid);
    }, 300);
    return () => window.clearTimeout(t);
  }, [dropInCol, grid, multiplayer, result.winner, turn]);

  const reset = () => {
    if (multiplayer && !isHost) return;
    endedRef.current = false;
    const fresh = Array(42).fill(0);
    setGrid(fresh);
    setTurn(1);
    setLastCell(-1);
    if (multiplayer) {
      onSyncState({ state: { grid: fresh, turn: 1, lastCell: -1, winner: 0 }, turnSeat: 0, status: 'PLAYING', winnerText: null });
    }
  };

  return (
    <div className="flex w-full max-w-[440px] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between rounded-2xl border border-line bg-surface-2/80 px-4 py-2 text-xs font-black">
        <span className="flex items-center gap-1.5 text-rose-400">
          <span className="h-3 w-3 rounded-full bg-rose-500" /> Red: {wins.p1}
        </span>
        <span className="text-fg">
          {result.winner === 3
            ? '🤝 Draw Match!'
            : result.winner !== 0
              ? `🏆 ${result.winner === 1 ? 'Red' : 'Yellow'} Wins!`
              : turn === mySide
                ? 'Your Turn — Tap a column'
                : 'AI / Opponent thinking...'}
        </span>
        <span className="flex items-center gap-1.5 text-amber-300">
          Yellow: {wins.p2} <span className="h-3 w-3 rounded-full bg-amber-400" />
        </span>
      </div>

      {/* Column Drop Indicator Arrows */}
      <div className="grid w-full grid-cols-7 gap-2 px-3">
        {Array.from({ length: 7 }).map((_, col) => {
          const valid = result.winner === 0 && turn === mySide && c4DropRow(grid, col) >= 0;
          const active = hoverCol === col && valid;
          return (
            <button
              key={col}
              type="button"
              onMouseEnter={() => setHoverCol(col)}
              onMouseLeave={() => setHoverCol(null)}
              onClick={() => valid && dropInCol(col, mySide, grid)}
              className={cn(
                'flex h-7 items-center justify-center rounded-full text-xs font-black transition-all',
                active
                  ? mySide === 1
                    ? 'bg-rose-500 text-white scale-110 shadow-lg'
                    : 'bg-amber-400 text-black scale-110 shadow-lg'
                  : 'bg-surface-2/60 text-muted hover:text-fg',
              )}
            >
              ▼
            </button>
          );
        })}
      </div>

      {/* Glossy Royal Blue Connect Four Rack */}
      <div className="w-full rounded-[24px] border-4 border-blue-400/50 bg-gradient-to-b from-blue-600 via-blue-700 to-blue-900 p-3 shadow-[0_14px_40px_rgba(29,78,216,0.45)]">
        <div className="grid grid-cols-7 gap-2">
          {grid.map((val, idx) => {
            const col = idx % 7;
            const glow = winSet.has(idx);
            const dropped = idx === lastCell;
            return (
              <button
                key={idx}
                type="button"
                onMouseEnter={() => setHoverCol(col)}
                onMouseLeave={() => setHoverCol(null)}
                onClick={() => {
                  if (result.winner === 0 && turn === mySide) dropInCol(col, mySide, grid);
                }}
                className="relative aspect-square rounded-full bg-[#090D1C] p-0.5 shadow-inner ring-1 ring-blue-300/25 transition-transform active:scale-95"
              >
                {val !== 0 && (
                  <div
                    className={cn(
                      'h-full w-full rounded-full shadow-lg transition-all duration-300',
                      val === 1
                        ? 'bg-gradient-to-br from-rose-300 via-rose-500 to-red-800'
                        : 'bg-gradient-to-br from-yellow-200 via-amber-400 to-amber-700',
                      glow && 'ring-4 ring-white animate-pulse scale-105',
                      dropped && 'animate-bounce',
                    )}
                    style={dropped ? { animationIterationCount: 1, animationDuration: '260ms' } : undefined}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <Button size="sm" variant="secondary" className="rounded-full px-5" disabled={multiplayer && !isHost} onClick={reset}>
        New Match
      </Button>
    </div>
  );
}

/* ============================================================================
 * 4. TIC-TAC-TOE BLITZ (3x3 UNBEATABLE MINIMAX & 5x5 PRO + 1v1 SYNC)
 * ========================================================================== */

function checkTtt(b: string[], n: number): { winner: string | null; line: number[] } {
  const need = n === 3 ? 3 : 4;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const v = b[r * n + c];
      if (!v) continue;
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        const line = [r * n + c];
        for (let k = 1; k < need; k++) {
          const nr = r + dr! * k;
          const nc = c + dc! * k;
          if (nr < 0 || nr >= n || nc < 0 || nc >= n || b[nr * n + nc] !== v) break;
          line.push(nr * n + nc);
        }
        if (line.length === need) return { winner: v, line };
      }
    }
  }
  if (b.every((x) => x)) return { winner: 'DRAW', line: [] };
  return { winner: null, line: [] };
}

function tttMinimax3x3(b: string[], isO: boolean, depth: number): number {
  const res = checkTtt(b, 3);
  if (res.winner === 'O') return 10 - depth;
  if (res.winner === 'X') return depth - 10;
  if (res.winner === 'DRAW') return 0;
  let best = isO ? -99 : 99;
  for (let i = 0; i < 9; i++) {
    if (b[i]) continue;
    b[i] = isO ? 'O' : 'X';
    const sc = tttMinimax3x3(b, !isO, depth + 1);
    b[i] = '';
    best = isO ? Math.max(best, sc) : Math.min(best, sc);
  }
  return best;
}

export function TicTacToeGame({
  multiplayer,
  mySeat,
  roomState,
  isHost,
  started,
  onSyncState,
  onScoreUpdate,
  onGameEnd,
}: ArcadeGameProps) {
  const [size, setSize] = useState<3 | 5>(3);
  const [hardAi, setHardAi] = useState(true);
  const [board, setBoard] = useState<string[]>(() => Array(9).fill(''));
  const [turn, setTurn] = useState<'X' | 'O'>('X');
  const [tally, setTally] = useState({ x: 0, d: 0, o: 0 });
  const endedRef = useRef(false);

  useEffect(() => {
    if (!multiplayer) return;
    const rb = roomState.board as string[] | undefined;
    if (Array.isArray(rb)) {
      setSize(rb.length === 25 ? 5 : 3);
      setBoard(rb);
      if (roomState.turn === 'X' || roomState.turn === 'O') setTurn(roomState.turn);
      if (!checkTtt(rb, rb.length === 25 ? 5 : 3).winner) endedRef.current = false;
    }
  }, [multiplayer, roomState]);

  const myMark: 'X' | 'O' = multiplayer ? (mySeat % 2 === 0 ? 'X' : 'O') : 'X';
  const res = useMemo(() => checkTtt(board, size), [board, size]);
  const winSet = useMemo(() => new Set(res.line), [res.line]);

  useEffect(() => {
    if (!multiplayer) return;
    const winnerMark = typeof roomState.winner === 'string' ? roomState.winner : res.winner;
    if (!winnerMark || endedRef.current) return;
    endedRef.current = true;
    const won = winnerMark === myMark;
    const pts = won ? (size === 5 ? 200 : 140) : winnerMark === 'DRAW' ? 50 : 15;
    onScoreUpdate(pts);
    onGameEnd(pts, won, winnerMark === 'DRAW' ? 'Tic-Tac-Toe Draw!' : `${winnerMark} Wins!`);
  }, [multiplayer, myMark, onGameEnd, onScoreUpdate, res.winner, roomState, size]);

  const commitMove = useCallback(
    (idx: number, mark: 'X' | 'O', cur: string[]) => {
      if (!started) return;
      const nb = [...cur];
      nb[idx] = mark;
      const r = checkTtt(nb, size);
      const nextT: 'X' | 'O' = mark === 'X' ? 'O' : 'X';
      setBoard(nb);
      if (!r.winner) setTurn(nextT);
      if (multiplayer) {
        onSyncState({
          state: { size, board: nb, turn: nextT, winner: r.winner },
          turnSeat: nextT === 'X' ? 0 : 1,
          status: r.winner ? 'FINISHED' : 'PLAYING',
          winnerText: r.winner === 'DRAW' ? 'Draw!' : r.winner ? `${r.winner} Wins!` : null,
        });
      }
      if (r.winner) {
        setTally((t) => ({
          x: t.x + (r.winner === 'X' ? 1 : 0),
          d: t.d + (r.winner === 'DRAW' ? 1 : 0),
          o: t.o + (r.winner === 'O' ? 1 : 0),
        }));
        const won = r.winner === myMark;
        const pts = won ? (size === 5 ? 200 : 140) : r.winner === 'DRAW' ? 50 : 15;
        endedRef.current = true;
        onScoreUpdate(pts);
        onGameEnd(pts, won, r.winner === 'DRAW' ? 'Tic-Tac-Toe Draw!' : `${r.winner} Wins!`);
      }
    },
    [multiplayer, myMark, onGameEnd, onScoreUpdate, onSyncState, size, started],
  );

  useEffect(() => {
    if (!started || multiplayer || res.winner || turn !== 'O') return;
    const t = window.setTimeout(() => {
      const empty = board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
      if (empty.length === 0) return;
      let pick = empty[0]!;
      if (size === 3 && hardAi) {
        let best = -999;
        const copy = [...board];
        for (const i of empty) {
          copy[i] = 'O';
          const sc = tttMinimax3x3(copy, false, 0);
          copy[i] = '';
          if (sc > best) {
            best = sc;
            pick = i;
          }
        }
      } else {
        // Immediate win or block, then center
        pick = -1;
        for (const m of ['O', 'X']) {
          for (const i of empty) {
            const copy = [...board];
            copy[i] = m;
            if (checkTtt(copy, size).winner === m) {
              pick = i;
              break;
            }
          }
          if (pick !== -1) break;
        }
        if (pick === -1) {
          const mid = Math.floor(board.length / 2);
          pick = !board[mid] ? mid : empty[Math.floor(Math.random() * empty.length)]!;
        }
      }
      commitMove(pick, 'O', board);
    }, 260);
    return () => window.clearTimeout(t);
  }, [board, commitMove, hardAi, multiplayer, res.winner, size, turn]);

  const reset = (ns: 3 | 5 = size) => {
    if (multiplayer && !isHost) return;
    endedRef.current = false;
    const fresh = Array(ns * ns).fill('');
    setSize(ns);
    setBoard(fresh);
    setTurn('X');
    if (multiplayer) onSyncState({ state: { size: ns, board: fresh, turn: 'X', winner: null }, turnSeat: 0, status: 'PLAYING', winnerText: null });
  };

  return (
    <div className="flex w-full max-w-[360px] flex-col items-center gap-3">
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <button type="button" disabled={multiplayer && !isHost} onClick={() => reset(3)} className={cn('rounded-full px-3 py-1 text-xs font-extrabold disabled:opacity-40', size === 3 ? 'bg-primary text-white' : 'bg-surface-2 text-muted')}>
          3×3 Classic
        </button>
        <button type="button" disabled={multiplayer && !isHost} onClick={() => reset(5)} className={cn('rounded-full px-3 py-1 text-xs font-extrabold disabled:opacity-40', size === 5 ? 'bg-primary text-white' : 'bg-surface-2 text-muted')}>
          5×5 Pro (4-in-row)
        </button>
        {!multiplayer && size === 3 && (
          <button type="button" onClick={() => setHardAi((v) => !v)} className="rounded-full border border-line bg-surface-2 px-3 py-1 text-xs font-bold text-accent">
            AI: {hardAi ? 'Unbeatable' : 'Casual'}
          </button>
        )}
      </div>

      <div className="flex w-full justify-around rounded-2xl border border-line bg-surface-2/70 py-2 text-xs font-black">
        <span className="text-primary">X: {tally.x}</span>
        <span className="text-muted">Draws: {tally.d}</span>
        <span className="text-accent">O: {tally.o}</span>
      </div>

      <div
        className="grid aspect-square w-full max-w-[min(90vw,340px,54vh)] gap-2"
        style={{
          gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${size}, minmax(0, 1fr))`,
        }}
      >
        {board.map((v, i) => (
          <button
            key={i}
            type="button"
            onClick={() => {
              if (started && !res.winner && !v && turn === myMark) commitMove(i, myMark, board);
            }}
            className={cn(
              'flex aspect-square h-full w-full items-center justify-center overflow-hidden rounded-2xl border font-black leading-none transition-all active:scale-95',
              size === 3 ? 'text-5xl' : 'text-2xl',
              winSet.has(i)
                ? v === 'X'
                  ? 'border-primary bg-primary/25 text-primary shadow-[0_0_20px_rgba(254,44,85,0.45)]'
                  : 'border-accent bg-accent/25 text-accent shadow-[0_0_20px_rgba(37,244,238,0.45)]'
                : 'border-line bg-surface-2/80 hover:border-white/30',
              v === 'X' ? 'text-primary' : 'text-accent',
            )}
          >
            {v}
          </button>
        ))}
      </div>

      <Button size="sm" variant="secondary" className="rounded-full px-5" disabled={multiplayer && !isHost} onClick={() => reset(size)}>
        New Round
      </Button>
    </div>
  );
}

/* ============================================================================
 * 5. NEON SNAKE ARENA — 60FPS SMOOTH INTERPOLATION + INPUT BUFFER + GOLDEN FRUIT
 * ========================================================================== */

export function SnakeGame({ onScoreUpdate, onGameEnd }: ArcadeGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [wrapWalls, setWrapWalls] = useState(true);
  const [phase, setPhase] = useState<'idle' | 'playing' | 'over'>('idle');

  const stateRef = useRef({
    snake: [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }],
    prevSnake: [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }],
    dir: { x: 1, y: 0 },
    queue: [] as Array<{ x: number; y: number }>,
    food: { x: 15, y: 10 },
    bonus: null as { x: number; y: number; ttl: number } | null,
    score: 0,
    lastStep: 0,
    stepMs: 115,
    running: false,
    wrap: true,
  });

  useEffect(() => {
    stateRef.current.wrap = wrapWalls;
  }, [wrapWalls]);

  const spawnFree = (occupied: Array<{ x: number; y: number }>) => {
    for (let k = 0; k < 200; k++) {
      const p = { x: Math.floor(Math.random() * 20), y: Math.floor(Math.random() * 20) };
      if (!occupied.some((s) => s.x === p.x && s.y === p.y)) return p;
    }
    return { x: 2, y: 2 };
  };

  const start = useCallback(() => {
    const s = stateRef.current;
    s.snake = [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }];
    s.prevSnake = s.snake.map((p) => ({ ...p }));
    s.dir = { x: 1, y: 0 };
    s.queue = [];
    s.food = spawnFree(s.snake);
    s.bonus = null;
    s.score = 0;
    s.stepMs = 115;
    s.lastStep = performance.now();
    s.running = true;
    setScore(0);
    setPhase('playing');
  }, []);

  const pushDir = useCallback((dx: number, dy: number) => {
    const s = stateRef.current;
    const refDir = s.queue.length > 0 ? s.queue[s.queue.length - 1]! : s.dir;
    if (dx === -refDir.x && dy === -refDir.y) return;
    if (dx === refDir.x && dy === refDir.y) return;
    if (s.queue.length < 2) s.queue.push({ x: dx, y: dy });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, [number, number]> = {
        ArrowUp: [0, -1], w: [0, -1], W: [0, -1],
        ArrowDown: [0, 1], s: [0, 1], S: [0, 1],
        ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0],
        ArrowRight: [1, 0], d: [1, 0], D: [1, 0],
      };
      const d = map[e.key];
      if (d) {
        e.preventDefault();
        if (!stateRef.current.running) start();
        pushDir(d[0], d[1]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pushDir, start]);

  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      const s = stateRef.current;
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (s.running && now - s.lastStep >= s.stepMs) {
            s.lastStep = now;
            s.prevSnake = s.snake.map((p) => ({ ...p }));
            if (s.queue.length > 0) s.dir = s.queue.shift()!;

            let nx = s.snake[0]!.x + s.dir.x;
            let ny = s.snake[0]!.y + s.dir.y;
            if (s.wrap) {
              nx = (nx + 20) % 20;
              ny = (ny + 20) % 20;
            } else if (nx < 0 || nx >= 20 || ny < 0 || ny >= 20) {
              s.running = false;
              setPhase('over');
              setBest((b) => Math.max(b, s.score));
              onGameEnd(s.score, s.score >= 120, `Neon Snake: ${s.score} pts`);
            }

            if (s.running) {
              const ateFood = nx === s.food.x && ny === s.food.y;
              const ateBonus = Boolean(s.bonus && nx === s.bonus.x && ny === s.bonus.y);
              const bodyCheck = ateFood ? s.snake : s.snake.slice(0, -1);
              if (bodyCheck.some((seg) => seg.x === nx && seg.y === ny)) {
                s.running = false;
                setPhase('over');
                setBest((b) => Math.max(b, s.score));
                onGameEnd(s.score, s.score >= 120, `Neon Snake: ${s.score} pts`);
              } else {
                const next = [{ x: nx, y: ny }, ...s.snake];
                if (!ateFood) next.pop();
                s.snake = next;
                if (ateFood) {
                  s.score += 10;
                  s.stepMs = Math.max(68, 115 - Math.floor(s.score / 25) * 3);
                  s.food = spawnFree(s.snake);
                  if (!s.bonus && Math.random() < 0.28) {
                    const bp = spawnFree([...s.snake, s.food]);
                    s.bonus = { x: bp.x, y: bp.y, ttl: 55 };
                  }
                  setScore(s.score);
                  onScoreUpdate(s.score);
                }
                if (ateBonus) {
                  s.score += 35;
                  s.bonus = null;
                  setScore(s.score);
                  onScoreUpdate(s.score);
                }
                if (s.bonus) {
                  s.bonus.ttl -= 1;
                  if (s.bonus.ttl <= 0) s.bonus = null;
                }
              }
            }
          }

          // Smooth 60fps interpolated render
          const W = canvas.width;
          const cell = W / 20;
          ctx.fillStyle = '#070912';
          ctx.fillRect(0, 0, W, W);

          ctx.strokeStyle = 'rgba(255,255,255,0.035)';
          ctx.lineWidth = 1;
          for (let i = 1; i < 20; i++) {
            ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, W); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(W, i * cell); ctx.stroke();
          }

          const pulse = 1 + Math.sin(now * 0.008) * 0.14;
          // Apple
          ctx.save();
          ctx.shadowColor = '#FE2C55';
          ctx.shadowBlur = 14;
          ctx.fillStyle = '#FE2C55';
          ctx.beginPath();
          ctx.arc((s.food.x + 0.5) * cell, (s.food.y + 0.5) * cell, cell * 0.36 * pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Golden Bonus Fruit
          if (s.bonus) {
            ctx.save();
            ctx.shadowColor = '#FBBF24';
            ctx.shadowBlur = 18;
            ctx.fillStyle = '#FDE047';
            ctx.beginPath();
            ctx.arc((s.bonus.x + 0.5) * cell, (s.bonus.y + 0.5) * cell, cell * 0.4 * pulse, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          const frac = s.running ? Math.min(1, (now - s.lastStep) / s.stepMs) : 1;
          for (let i = s.snake.length - 1; i >= 0; i--) {
            const cur = s.snake[i]!;
            const prev = s.prevSnake[Math.min(i, s.prevSnake.length - 1)]!;
            const jump = Math.abs(cur.x - prev.x) > 1 || Math.abs(cur.y - prev.y) > 1;
            const ix = jump ? cur.x : prev.x + (cur.x - prev.x) * frac;
            const iy = jump ? cur.y : prev.y + (cur.y - prev.y) * frac;
            const ratio = 1 - i / (s.snake.length + 3);
            ctx.fillStyle = i === 0 ? '#25F4EE' : `rgba(16, 185, 129, ${Math.max(0.38, ratio)})`;
            const pad = i === 0 ? 1.5 : 2.5;
            ctx.beginPath();
            ctx.roundRect(ix * cell + pad, iy * cell + pad, cell - pad * 2, cell - pad * 2, 6);
            ctx.fill();

            if (i === 0) {
              ctx.fillStyle = '#070912';
              const cx = (ix + 0.5) * cell;
              const cy = (iy + 0.5) * cell;
              ctx.beginPath();
              ctx.arc(cx + s.dir.x * 4 - s.dir.y * 4, cy + s.dir.y * 4 + s.dir.x * 4, 2.3, 0, Math.PI * 2);
              ctx.arc(cx + s.dir.x * 4 + s.dir.y * 4, cy + s.dir.y * 4 - s.dir.x * 4, 2.3, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [onGameEnd, onScoreUpdate]);

  return (
    <div className="flex w-full max-w-[460px] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between text-xs font-black">
        <span className="text-accent">Score: {score}</span>
        <span className="text-amber-300">Best: {Math.max(best, score)}</span>
        <label className="flex cursor-pointer items-center gap-1.5 text-muted">
          <input type="checkbox" checked={wrapWalls} onChange={(e) => setWrapWalls(e.target.checked)} className="accent-primary" />
          Wrap Walls
        </label>
      </div>

      <div className="relative aspect-square w-full max-w-[min(94vw,460px,62vh)] overflow-hidden rounded-2xl border-2 border-accent/40 shadow-2xl">
        <canvas ref={canvasRef} width={440} height={440} className="h-full w-full" />
        {phase !== 'playing' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/65 backdrop-blur-[2px]">
            <p className="text-xl font-black text-white">{phase === 'over' ? `Game Over · ${score} pts` : 'Neon Snake Arena'}</p>
            <p className="text-xs text-white/75">Arrow Keys / WASD · Golden Fruit = +35 pts!</p>
            <Button variant="primary" className="rounded-full px-7 py-2.5 text-sm font-black" onClick={start}>
              {phase === 'over' ? 'Play Again' : 'Start Snake'}
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div />
        <Button size="md" variant="secondary" className="h-12 w-16 text-lg font-black" onClick={() => pushDir(0, -1)}>▲</Button>
        <div />
        <Button size="md" variant="secondary" className="h-12 w-16 text-lg font-black" onClick={() => pushDir(-1, 0)}>◀</Button>
        <Button size="md" variant="secondary" className="h-12 w-16 text-lg font-black" onClick={() => pushDir(0, 1)}>▼</Button>
        <Button size="md" variant="secondary" className="h-12 w-16 text-lg font-black" onClick={() => pushDir(1, 0)}>▶</Button>
      </div>
    </div>
  );
}

/* ============================================================================
 * 6. 2048 ARENA (SMOOTH MERGE + UNDO + BEST SCORE)
 * ========================================================================== */

const TILE_BG: Record<number, string> = {
  0: 'bg-[#131520] text-transparent',
  2: 'bg-[#252A3D] text-white',
  4: 'bg-[#333B54] text-white',
  8: 'bg-orange-500 text-white',
  16: 'bg-rose-500 text-white',
  32: 'bg-pink-600 text-white',
  64: 'bg-purple-600 text-white',
  128: 'bg-sky-500 text-white',
  256: 'bg-teal-500 text-white',
  512: 'bg-emerald-500 text-white',
  1024: 'bg-amber-500 text-black',
  2048: 'bg-accent text-black shadow-[0_0_25px_#25F4EE]',
};

export function Game2048({ onScoreUpdate, onGameEnd }: ArcadeGameProps) {
  const spawn = (g: number[]) => {
    const empty = g.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
    if (empty.length === 0) return g;
    const ng = [...g];
    ng[empty[Math.floor(Math.random() * empty.length)]!] = Math.random() < 0.9 ? 2 : 4;
    return ng;
  };

  const [grid, setGrid] = useState<number[]>(() => spawn(spawn(Array(16).fill(0))));
  const [prev, setPrev] = useState<{ grid: number[]; score: number } | null>(null);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [over, setOver] = useState(false);

  const hasMoves = (g: number[]) => {
    if (g.includes(0)) return true;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const v = g[r * 4 + c];
        if (c < 3 && g[r * 4 + c + 1] === v) return true;
        if (r < 3 && g[(r + 1) * 4 + c] === v) return true;
      }
    }
    return false;
  };

  const move = useCallback(
    (dir: 'left' | 'right' | 'up' | 'down') => {
      if (over) return;
      let gained = 0;
      const ng = [...grid];
      const compress = (line: number[]) => {
        const vals = line.filter((x) => x !== 0);
        const out: number[] = [];
        for (let i = 0; i < vals.length; i++) {
          if (i + 1 < vals.length && vals[i] === vals[i + 1]) {
            const m = vals[i]! * 2;
            out.push(m);
            gained += m;
            i++;
          } else out.push(vals[i]!);
        }
        while (out.length < 4) out.push(0);
        return out;
      };
      if (dir === 'left' || dir === 'right') {
        for (let r = 0; r < 4; r++) {
          let row = [ng[r * 4]!, ng[r * 4 + 1]!, ng[r * 4 + 2]!, ng[r * 4 + 3]!];
          if (dir === 'right') row.reverse();
          row = compress(row);
          if (dir === 'right') row.reverse();
          for (let c = 0; c < 4; c++) ng[r * 4 + c] = row[c]!;
        }
      } else {
        for (let c = 0; c < 4; c++) {
          let col = [ng[c]!, ng[4 + c]!, ng[8 + c]!, ng[12 + c]!];
          if (dir === 'down') col.reverse();
          col = compress(col);
          if (dir === 'down') col.reverse();
          for (let r = 0; r < 4; r++) ng[r * 4 + c] = col[r]!;
        }
      }
      if (ng.every((v, i) => v === grid[i])) return;
      setPrev({ grid, score });
      const withNew = spawn(ng);
      const nextScore = score + gained;
      setGrid(withNew);
      setScore(nextScore);
      setBest((b) => Math.max(b, nextScore));
      onScoreUpdate(nextScore);
      if (!hasMoves(withNew)) {
        setOver(true);
        onGameEnd(nextScore, withNew.includes(2048) || nextScore >= 1500, `2048 Arena: ${nextScore} pts`);
      }
    },
    [grid, onGameEnd, onScoreUpdate, over, score],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a') { e.preventDefault(); move('left'); }
      if (e.key === 'ArrowRight' || e.key === 'd') { e.preventDefault(); move('right'); }
      if (e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); move('up'); }
      if (e.key === 'ArrowDown' || e.key === 's') { e.preventDefault(); move('down'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move]);

  const reset = () => {
    setGrid(spawn(spawn(Array(16).fill(0))));
    setPrev(null);
    setScore(0);
    setOver(false);
  };

  return (
    <div className="flex w-full max-w-[360px] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between">
        <div className="flex gap-2 text-xs font-black">
          <span className="rounded-xl bg-surface-2 px-3 py-1.5 text-accent">Score: {score}</span>
          <span className="rounded-xl bg-surface-2 px-3 py-1.5 text-amber-300">Best: {best}</span>
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" variant="secondary" disabled={!prev} onClick={() => { if (prev) { setGrid(prev.grid); setScore(prev.score); setPrev(null); setOver(false); } }}>
            Undo
          </Button>
          <Button size="sm" variant="secondary" onClick={reset}>Reset</Button>
        </div>
      </div>

      <div
        className="grid aspect-square w-full max-w-[min(90vw,340px,54vh)] grid-cols-4 gap-2 rounded-2xl border border-line bg-[#090B12] p-2.5"
        style={{ gridTemplateRows: 'repeat(4, minmax(0, 1fr))' }}
      >
        {grid.map((v, i) => (
          <div
            key={i}
            className={cn(
              'flex aspect-square h-full w-full items-center justify-center overflow-hidden rounded-xl font-black leading-none transition-all duration-150',
              v >= 1024 ? 'text-xl' : v >= 128 ? 'text-2xl' : 'text-3xl',
              TILE_BG[v] ?? 'bg-amber-400 text-black',
            )}
          >
            {v || ''}
          </div>
        ))}
      </div>

      <div className="flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => move('left')}>◀</Button>
        <Button size="sm" variant="secondary" onClick={() => move('up')}>▲</Button>
        <Button size="sm" variant="secondary" onClick={() => move('down')}>▼</Button>
        <Button size="sm" variant="secondary" onClick={() => move('right')}>▶</Button>
      </div>
    </div>
  );
}

/* ============================================================================
 * 7. PING PONG DUEL — 60FPS SPIN PHYSICS + TRAIL + IMPACT SPARKS
 * ========================================================================== */

export function PongGame({
  multiplayer,
  mySeat,
  roomState,
  playerNames,
  isHost: roomHost,
  started,
  onSyncState,
  onScoreUpdate,
  onGameEnd,
}: ArcadeGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [scores, setScores] = useState({ p: 0, b: 0 });
  const [running, setRunning] = useState(false);
  const endedRef = useRef(false);
  const hostHydratedRef = useRef(false);

  const isHost = !multiplayer || roomHost;
  const st = useRef({
    bx: 200, by: 220, vx: 4.2, vy: 5.0,
    px: 200, botX: 200, pScore: 0, bScore: 0,
    running: false,
    lastSync: 0,
    trail: [] as Array<{ x: number; y: number }>,
    sparks: [] as Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }>,
  });

  useEffect(() => {
    if (!multiplayer || isHost) return;
    if (roomState.running === true) endedRef.current = false;
    const s0 = typeof roomState.s0 === 'number' ? roomState.s0 : 0;
    const s1 = typeof roomState.s1 === 'number' ? roomState.s1 : 0;
    if (roomState.running !== false || (s0 < 7 && s1 < 7) || endedRef.current) return;
    endedRef.current = true;
    const won = s1 >= 7;
    const finalScore = s1 * 60 + (won ? 180 : 0);
    onScoreUpdate(finalScore);
    onGameEnd(
      finalScore,
      won,
      won ? `Ping Pong Victory ${s1}-${s0}!` : `Opponent Won ${s0}-${s1}`,
    );
  }, [isHost, multiplayer, onGameEnd, onScoreUpdate, roomState]);

  useEffect(() => {
    if (!multiplayer) return;
    const s = st.current;
    if (isHost) {
      // Hydrate a rejoin/migrated host once from the last authoritative snapshot.
      if (!hostHydratedRef.current && (typeof roomState.bx === 'number' || typeof roomState.running === 'boolean')) {
        hostHydratedRef.current = true;
        if (typeof roomState.bx === 'number') s.bx = roomState.bx;
        if (typeof roomState.by === 'number') s.by = roomState.by;
        if (typeof roomState.p0x === 'number') s.px = roomState.p0x;
        if (typeof roomState.s0 === 'number' && typeof roomState.s1 === 'number') {
          s.pScore = roomState.s0;
          s.bScore = roomState.s1;
          setScores({ p: s.pScore, b: s.bScore });
        }
        if (typeof roomState.running === 'boolean') {
          s.running = roomState.running;
          setRunning(roomState.running);
        }
      }
      if (typeof roomState.p1x === 'number') {
        s.botX = 400 - roomState.p1x;
      }
    } else {
      if (typeof roomState.bx === 'number') s.bx = 400 - roomState.bx;
      if (typeof roomState.by === 'number') s.by = 440 - roomState.by;
      if (typeof roomState.p0x === 'number') s.botX = 400 - roomState.p0x;
      if (typeof roomState.s0 === 'number' && typeof roomState.s1 === 'number') {
        s.pScore = roomState.s1;
        s.bScore = roomState.s0;
        setScores({ p: s.pScore, b: s.bScore });
      }
      if (typeof roomState.running === 'boolean') {
        s.running = roomState.running;
        setRunning(roomState.running);
      }
    }
  }, [isHost, multiplayer, roomState]);

  const serve = (dirY: number) => {
    const s = st.current;
    s.bx = 200; s.by = 220;
    s.vx = (Math.random() < 0.5 ? -1 : 1) * (3.2 + Math.random() * 1.8);
    s.vy = dirY * 5.0;
    s.trail = [];
  };

  const start = () => {
    if (!started || (multiplayer && !isHost)) return;
    endedRef.current = false;
    hostHydratedRef.current = true;
    const s = st.current;
    s.pScore = 0; s.bScore = 0; s.px = 200; s.botX = 200; s.sparks = [];
    serve(1);
    s.running = true;
    setScores({ p: 0, b: 0 });
    setRunning(true);
    if (multiplayer) {
      onSyncState({
        state: { bx: s.bx, by: s.by, p0x: s.px, p1x: 400 - s.botX, s0: 0, s1: 0, running: true },
        turnSeat: 0,
        status: 'PLAYING',
        winnerText: null,
      });
    }
  };

  useEffect(() => {
    let raf = 0;
    const spawnSparks = (x: number, y: number, color: string) => {
      for (let i = 0; i < 10; i++) {
        st.current.sparks.push({
          x, y,
          vx: (Math.random() - 0.5) * 7,
          vy: (Math.random() - 0.5) * 7,
          life: 18,
          color,
        });
      }
    };
    const tick = (now: number) => {
      const s = st.current;
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const W = canvas.width;
          const H = canvas.height;
          if (s.running && (!multiplayer || isHost)) {
            s.bx += s.vx;
            s.by += s.vy;
            s.trail.push({ x: s.bx, y: s.by });
            if (s.trail.length > 10) s.trail.shift();

            if (s.bx <= 10 || s.bx >= W - 10) {
              s.vx = -s.vx;
              s.bx = Math.max(10, Math.min(W - 10, s.bx));
              spawnSparks(s.bx, s.by, '#ffffff');
            }

            // AI paddle only in solo mode; in multiplayer, botX is driven by remote player!
            if (!multiplayer) {
              const aiDiff = s.bx - s.botX;
              s.botX = Math.max(54, Math.min(W - 54, s.botX + Math.max(-4.6, Math.min(4.6, aiDiff * 0.14))));
            }

            // Bottom player paddle hit with spin physics
            if (s.by >= H - 34 && s.by <= H - 16 && s.vy > 0 && Math.abs(s.bx - s.px) <= 58) {
              const offset = (s.bx - s.px) / 58;
              s.vy = -Math.min(10.5, Math.abs(s.vy) * 1.055);
              s.vx = Math.max(-8.5, Math.min(8.5, offset * 7.8));
              spawnSparks(s.bx, H - 30, '#FE2C55');
            }
            // Top paddle hit
            if (s.by <= 34 && s.by >= 16 && s.vy < 0 && Math.abs(s.bx - s.botX) <= 58) {
              const offset = (s.bx - s.botX) / 58;
              s.vy = Math.min(10.5, Math.abs(s.vy) * 1.045);
              s.vx = Math.max(-8.5, Math.min(8.5, offset * 7.2));
              spawnSparks(s.bx, 30, '#25F4EE');
            }

            if (s.by < 0) {
              s.pScore += 1;
              setScores({ p: s.pScore, b: s.bScore });
              onScoreUpdate(s.pScore * 60);
              if (s.pScore >= 7) {
                s.running = false;
                setRunning(false);
                endedRef.current = true;
                onGameEnd(s.pScore * 60 + 180, true, `Ping Pong Victory ${s.pScore}-${s.bScore}!`);
              } else serve(1);
            } else if (s.by > H) {
              s.bScore += 1;
              setScores({ p: s.pScore, b: s.bScore });
              if (s.bScore >= 7) {
                s.running = false;
                setRunning(false);
                endedRef.current = true;
                onGameEnd(s.pScore * 60, false, `${multiplayer ? 'Opponent' : 'Bot'} Won ${s.bScore}-${s.pScore}`);
              } else serve(-1);
            }

            if (multiplayer && now - s.lastSync > 55) {
              s.lastSync = now;
              onSyncState({
                state: { bx: s.bx, by: s.by, p0x: s.px, p1x: 400 - s.botX, s0: s.pScore, s1: s.bScore, running: s.running },
                status: s.running ? 'PLAYING' : 'FINISHED',
                winnerText: s.running ? null : s.pScore >= 7 ? `You Won ${s.pScore}-${s.bScore}` : `Opponent Won ${s.bScore}-${s.pScore}`,
              });
            }
          }

          ctx.fillStyle = '#070914';
          ctx.fillRect(0, 0, W, H);
          ctx.setLineDash([8, 8]);
          ctx.strokeStyle = 'rgba(255,255,255,0.14)';
          ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
          ctx.setLineDash([]);

          // Motion trail
          s.trail.forEach((p, idx) => {
            ctx.fillStyle = `rgba(255,255,255,${(idx + 1) / (s.trail.length * 2.5)})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 3 + (idx / s.trail.length) * 5, 0, Math.PI * 2);
            ctx.fill();
          });

          // Sparks
          for (let i = s.sparks.length - 1; i >= 0; i--) {
            const sp = s.sparks[i]!;
            sp.x += sp.vx; sp.y += sp.vy; sp.life -= 1;
            if (sp.life <= 0) { s.sparks.splice(i, 1); continue; }
            ctx.fillStyle = sp.color;
            ctx.globalAlpha = sp.life / 18;
            ctx.fillRect(sp.x, sp.y, 3.5, 3.5);
          }
          ctx.globalAlpha = 1;

          // Paddles
          ctx.fillStyle = '#25F4EE';
          ctx.beginPath(); ctx.roundRect(s.botX - 52, 20, 104, 12, 6); ctx.fill();
          ctx.fillStyle = '#FE2C55';
          ctx.beginPath(); ctx.roundRect(s.px - 52, H - 32, 104, 12, 6); ctx.fill();

          // Glowing ball
          ctx.save();
          ctx.shadowColor = '#FFFFFF';
          ctx.shadowBlur = 14;
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath(); ctx.arc(s.bx, s.by, 8.5, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isHost, multiplayer, onGameEnd, onScoreUpdate, onSyncState]);

  const movePaddle = (clientX: number) => {
    if (!started) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(54, Math.min(346, ((clientX - rect.left) / rect.width) * 400));
    st.current.px = x;
    if (multiplayer && !isHost) {
      const now = performance.now();
      if (now - st.current.lastSync > 45) {
        st.current.lastSync = now;
        onSyncState({ state: { ...roomState, p1x: x } });
      }
    }
  };

  return (
    <div className="flex w-full max-w-[460px] flex-col items-center gap-3">
      <div className="flex w-full justify-between rounded-2xl border border-line bg-surface-2/80 px-4 py-2 text-sm font-black">
        <span className="text-primary">YOU: {scores.p}</span>
        <span className="text-xs text-muted">First to 7</span>
        <span className="text-accent">{multiplayer ? (playerNames[isHost ? 1 : 0] || 'OPPONENT') : 'BOT'}: {scores.b}</span>
      </div>

      <div className="relative w-full overflow-hidden rounded-2xl border-2 border-line shadow-2xl">
        <canvas
          ref={canvasRef}
          width={400}
          height={440}
          onMouseMove={(e) => movePaddle(e.clientX)}
          onTouchMove={(e) => { if (e.touches[0]) movePaddle(e.touches[0].clientX); }}
          className="h-auto w-full touch-none cursor-ew-resize"
        />
        {!running && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/65">
            <p className="text-lg font-black text-white">
              {scores.p >= 7 ? '🏆 You Smashed It!' : scores.b >= 7 ? `${multiplayer ? 'Opponent' : 'Bot'} Won — Rematch!` : 'Move mouse or drag to smash!'}
            </p>
            {multiplayer && !isHost ? (
              <span className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-white/80">Waiting for Host to Serve...</span>
            ) : (
              <Button variant="primary" className="rounded-full px-7 py-2.5 text-sm font-black" onClick={start}>Serve Ball</Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 8. MEMORY MATCH (4x4 & 4x5 + COMBO STREAK + TIMER + STAR RATING)
 * ========================================================================== */

const MEMORY_SYMBOLS = ['🎬', '🎧', '🎮', '🚀', '🔥', '💎', '⚡', '👑', '🐉', '🎸'];

export function MemoryMatchGame({ onScoreUpdate, onGameEnd }: ArcadeGameProps) {
  const [pairsCount, setPairsCount] = useState<8 | 10>(8);
  const [deck, setDeck] = useState<string[]>(() => [...MEMORY_SYMBOLS.slice(0, 8), ...MEMORY_SYMBOLS.slice(0, 8)].sort(() => Math.random() - 0.5));
  const [matched, setMatched] = useState<Set<number>>(new Set());
  const [flipped, setFlipped] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [combo, setCombo] = useState(0);
  const [score, setScore] = useState(0);
  const [lock, setLock] = useState(false);

  const reset = (pc: 8 | 10 = pairsCount) => {
    setPairsCount(pc);
    setDeck([...MEMORY_SYMBOLS.slice(0, pc), ...MEMORY_SYMBOLS.slice(0, pc)].sort(() => Math.random() - 0.5));
    setMatched(new Set());
    setFlipped([]);
    setMoves(0);
    setCombo(0);
    setScore(0);
    setLock(false);
  };

  const tap = (idx: number) => {
    if (lock || matched.has(idx) || flipped.includes(idx)) return;
    const nextFlip = [...flipped, idx];
    setFlipped(nextFlip);
    if (nextFlip.length < 2) return;

    const nextMoves = moves + 1;
    setMoves(nextMoves);
    const [a, b] = nextFlip;
    if (deck[a!] === deck[b!]) {
      const nc = combo + 1;
      const nextScore = score + 60 * nc;
      const nm = new Set(matched);
      nm.add(a!); nm.add(b!);
      setMatched(nm);
      setFlipped([]);
      setCombo(nc);
      setScore(nextScore);
      onScoreUpdate(nextScore);
      if (nm.size === deck.length) {
        const finalScore = nextScore + Math.max(0, (pairsCount * 3 - nextMoves) * 20);
        setScore(finalScore);
        onScoreUpdate(finalScore);
        onGameEnd(finalScore, true, `Memory Cleared in ${nextMoves} moves!`);
      }
    } else {
      setCombo(0);
      setLock(true);
      window.setTimeout(() => {
        setFlipped([]);
        setLock(false);
      }, 620);
    }
  };

  return (
    <div className="flex w-full max-w-[380px] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between text-xs font-black">
        <span className="text-accent">Score: {score} · x{Math.max(1, combo)}</span>
        <span className="text-muted">Moves: {moves}</span>
        <div className="flex gap-1">
          <button type="button" onClick={() => reset(8)} className={cn('rounded-full px-2.5 py-0.5', pairsCount === 8 ? 'bg-primary text-white' : 'bg-surface-2 text-muted')}>4×4</button>
          <button type="button" onClick={() => reset(10)} className={cn('rounded-full px-2.5 py-0.5', pairsCount === 10 ? 'bg-primary text-white' : 'bg-surface-2 text-muted')}>4×5</button>
        </div>
      </div>

      <div className="grid w-full grid-cols-4 gap-2">
        {deck.map((sym, i) => {
          const open = matched.has(i) || flipped.includes(i);
          return (
            <button
              key={i}
              type="button"
              onClick={() => tap(i)}
              className={cn(
                'flex aspect-square items-center justify-center rounded-2xl border text-3xl transition-all duration-200',
                matched.has(i)
                  ? 'border-emerald-400 bg-emerald-500/20 scale-95'
                  : open
                    ? 'border-primary bg-primary/25 scale-105'
                    : 'border-line bg-surface-2 hover:border-white/30',
              )}
            >
              {open ? sym : <span className="text-lg text-white/25">✦</span>}
            </button>
          );
        })}
      </div>

      <Button size="sm" variant="secondary" className="rounded-full px-5" onClick={() => reset(pairsCount)}>
        Shuffle Deck
      </Button>
    </div>
  );
}

/* ============================================================================
 * 9. MINI CAR RACING — 60FPS SMOOTH DRIFT + SAFE SPAWNER + SHIELD + NITRO
 * ========================================================================== */

export function CarRacingGame({ onScoreUpdate, onGameEnd }: ArcadeGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dist, setDist] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(140);
  const [hasShield, setHasShield] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'playing' | 'crashed'>('idle');

  const st = useRef({
    targetLane: 1,
    carX: 1, // smoothly interpolated 0..2
    tilt: 0,
    score: 0,
    speed: 4.5,
    nitro: false,
    shield: false,
    roadOffset: 0,
    tick: 0,
    running: false,
    items: [] as Array<{ lane: number; y: number; kind: 'car' | 'truck' | 'coin' | 'shield'; color: string }>,
  });

  const start = useCallback(() => {
    const s = st.current;
    s.targetLane = 1; s.carX = 1; s.tilt = 0; s.score = 0; s.speed = 4.6;
    s.nitro = false; s.shield = false; s.items = []; s.tick = 0; s.running = true;
    setDist(0); setHasShield(false); setSpeedKmh(140); setPhase('playing');
  }, []);

  const shiftLane = useCallback((delta: number) => {
    st.current.targetLane = Math.max(0, Math.min(2, st.current.targetLane + delta));
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); shiftLane(-1); }
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); shiftLane(1); }
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); st.current.nitro = true; }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w') st.current.nitro = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [shiftLane]);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const s = st.current;
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const W = canvas.width;
          const H = canvas.height;
          const lw = W / 3;

          if (s.running) {
            s.tick += 1;
            const eff = s.speed * (s.nitro ? 1.55 : 1);
            s.roadOffset = (s.roadOffset + eff * 2.2) % 44;
            s.speed = Math.min(11, 4.6 + s.score * 0.0028);

            // Smooth horizontal drift physics + steering tilt!
            const dx = s.targetLane - s.carX;
            s.carX += dx * 0.22;
            s.tilt = dx * 0.22;

            if (s.tick % 4 === 0) {
              s.score += s.nitro ? 3 : 1;
              setDist(s.score);
              setSpeedKmh(Math.round(eff * 34));
              if (s.tick % 24 === 0) onScoreUpdate(s.score);
            }

            // Guaranteed passable traffic spawner (never blocks all 3 lanes!)
            if (s.tick % 32 === 0) {
              const nearTopBlocked = new Set(s.items.filter((it) => it.y < 140 && (it.kind === 'car' || it.kind === 'truck')).map((it) => it.lane));
              const openLanes = [0, 1, 2].filter((l) => !nearTopBlocked.has(l));
              if (openLanes.length >= 2) {
                const lane = openLanes[Math.floor(Math.random() * openLanes.length)]!;
                const r = Math.random();
                if (r < 0.09 && !s.shield) {
                  s.items.push({ lane, y: -40, kind: 'shield', color: '#38BDF8' });
                } else if (r < 0.36) {
                  s.items.push({ lane, y: -40, kind: 'coin', color: '#FBBF24' });
                } else {
                  const palette = ['#6366F1', '#10B981', '#EC4899', '#F59E0B'];
                  s.items.push({
                    lane,
                    y: -60,
                    kind: Math.random() < 0.3 ? 'truck' : 'car',
                    color: palette[Math.floor(Math.random() * palette.length)]!,
                  });
                }
              }
            }

            const playerY = H - 82;
            for (let i = s.items.length - 1; i >= 0; i--) {
              const it = s.items[i]!;
              it.y += it.kind === 'coin' || it.kind === 'shield' ? eff : eff * 0.85;
              const distX = Math.abs((it.lane + 0.5) * lw - (s.carX + 0.5) * lw);
              const distY = Math.abs(it.y - playerY);
              if (distX < 34 && distY < (it.kind === 'truck' ? 54 : 44)) {
                if (it.kind === 'coin') {
                  s.score += 30;
                  setDist(s.score);
                  onScoreUpdate(s.score);
                  s.items.splice(i, 1);
                } else if (it.kind === 'shield') {
                  s.shield = true;
                  setHasShield(true);
                  s.items.splice(i, 1);
                } else if (s.shield) {
                  s.shield = false;
                  setHasShield(false);
                  s.items.splice(i, 1);
                } else {
                  s.running = false;
                  setPhase('crashed');
                  onGameEnd(s.score, s.score >= 250, `Mini Car Racing: ${s.score}m`);
                  break;
                }
              } else if (it.y > H + 80) {
                s.items.splice(i, 1);
              }
            }
          }

          // Highway background
          const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
          bgGrad.addColorStop(0, '#0B0F1E');
          bgGrad.addColorStop(1, '#14192C');
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, W, H);

          // Glowing side guardrails
          ctx.fillStyle = '#FE2C55';
          ctx.fillRect(0, 0, 6, H);
          ctx.fillStyle = '#25F4EE';
          ctx.fillRect(W - 6, 0, 6, H);

          // Lane dashes
          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          for (let l = 1; l <= 2; l++) {
            for (let y = -44 + s.roadOffset; y < H; y += 44) {
              ctx.fillRect(l * lw - 2, y, 4, 22);
            }
          }

          // Items & Traffic
          for (const it of s.items) {
            const cx = (it.lane + 0.5) * lw;
            if (it.kind === 'coin') {
              ctx.fillStyle = '#F59E0B';
              ctx.beginPath(); ctx.arc(cx, it.y, 13, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = '#FEF08A';
              ctx.beginPath(); ctx.arc(cx, it.y, 7, 0, Math.PI * 2); ctx.fill();
            } else if (it.kind === 'shield') {
              ctx.fillStyle = '#38BDF8';
              ctx.beginPath(); ctx.arc(cx, it.y, 15, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath(); ctx.arc(cx, it.y, 7, 0, Math.PI * 2); ctx.fill();
            } else {
              const ch = it.kind === 'truck' ? 76 : 56;
              ctx.fillStyle = it.color;
              ctx.beginPath(); ctx.roundRect(cx - 20, it.y - ch / 2, 40, ch, 9); ctx.fill();
              ctx.fillStyle = 'rgba(0,0,0,0.45)';
              ctx.fillRect(cx - 14, it.y + 6, 28, 12);
              ctx.fillStyle = '#FEF08A';
              ctx.fillRect(cx - 16, it.y + ch / 2 - 5, 8, 4);
              ctx.fillRect(cx + 8, it.y + ch / 2 - 5, 8, 4);
            }
          }

          // Player sports car with smooth steering tilt + nitro flame + shield halo
          const px = (s.carX + 0.5) * lw;
          const py = H - 82;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(s.tilt);
          if (s.shield) {
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(0, 0, 38, 0, Math.PI * 2); ctx.stroke();
          }
          if (s.nitro && s.running) {
            ctx.fillStyle = '#F59E0B';
            ctx.beginPath(); ctx.ellipse(0, 38, 10, 18, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#FEF08A';
            ctx.beginPath(); ctx.ellipse(0, 34, 5, 11, 0, 0, Math.PI * 2); ctx.fill();
          }
          ctx.fillStyle = '#FE2C55';
          ctx.beginPath(); ctx.roundRect(-21, -30, 42, 60, 11); ctx.fill();
          ctx.fillStyle = '#25F4EE';
          ctx.beginPath(); ctx.roundRect(-14, -15, 28, 15, 4); ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(-16, -29, 7, 5);
          ctx.fillRect(9, -29, 7, 5);
          ctx.restore();
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [onGameEnd, onScoreUpdate]);

  return (
    <div className="flex w-full max-w-[400px] flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between rounded-2xl border border-line bg-surface-2/80 px-4 py-2 text-xs font-black">
        <span className="text-accent">{dist}m</span>
        {hasShield && <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-sky-300">🛡 SHIELD ON</span>}
        <span className="text-amber-300">{speedKmh} km/h</span>
      </div>

      <div className="relative w-full max-w-[380px] overflow-hidden rounded-2xl border-2 border-line shadow-2xl">
        <canvas ref={canvasRef} width={360} height={480} className="block h-auto w-full" />
        {phase !== 'playing' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/65">
            <p className="text-xl font-black text-white">{phase === 'crashed' ? `💥 Crashed at ${dist}m!` : 'Mini Car Racing'}</p>
            <p className="text-xs text-white/75">← / → Steer · Hold Space/Nitro · Grab Shields!</p>
            <Button variant="primary" className="rounded-full px-7 py-2.5 text-sm font-black" onClick={start}>
              {phase === 'crashed' ? 'Race Again' : 'Start Race'}
            </Button>
          </div>
        )}
      </div>

      <div className="flex w-full max-w-[380px] items-center justify-center gap-3">
        <Button size="md" variant="secondary" className="h-12 flex-1 text-base font-black" onClick={() => shiftLane(-1)}>◀ Left</Button>
        <Button
          size="md"
          variant="primary"
          className="h-12 flex-1 text-base font-black"
          onMouseDown={() => { st.current.nitro = true; }}
          onMouseUp={() => { st.current.nitro = false; }}
          onMouseLeave={() => { st.current.nitro = false; }}
          onTouchStart={() => { st.current.nitro = true; }}
          onTouchEnd={() => { st.current.nitro = false; }}
        >
          ⚡ NITRO
        </Button>
        <Button size="md" variant="secondary" className="h-12 flex-1 text-base font-black" onClick={() => shiftLane(1)}>Right ▶</Button>
      </div>
    </div>
  );
}
