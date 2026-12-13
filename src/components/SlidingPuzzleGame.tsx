import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  Eye,
  EyeOff,
  Grid3X3,
  Lightbulb,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import { soundEngine } from '../utils/sound';

interface SlidingPuzzleGameProps {
  unlockedLevel: number;
  completedLevels: Record<number, number>;
  hintsAvailable: number;
  onBack: () => void;
  onUseHint: () => boolean;
  onRequestHintAd: () => void;
  onLevelComplete: (level: number, moves: number, stars: number, durationSec: number) => void;
}

const SCENES = [
  { name: 'Alpine Peaks', sky1: '#1D4ED8', sky2: '#60A5FA', sun: '#FDE047', m1: '#0F172A', m2: '#1E3A8A', hill: '#10B981' },
  { name: 'Sunset Canyon', sky1: '#7C2D12', sky2: '#FB923C', sun: '#FEF08A', m1: '#431407', m2: '#9A3412', hill: '#D97706' },
  { name: 'Emerald Lagoon', sky1: '#064E3B', sky2: '#2DD4BF', sun: '#FDE68A', m1: '#042F2E', m2: '#0F766E', hill: '#34D399' },
];

export function isSlidingSolved(board: number[]): boolean {
  for (let i = 0; i < board.length - 1; i++) {
    if (board[i] !== i + 1) return false;
  }
  return board[board.length - 1] === 0;
}

export function createSolvableSlidingBoard(size: number, scrambleSteps: number): number[] {
  const total = size * size;
  const board = Array.from({ length: total }, (_, i) => (i === total - 1 ? 0 : i + 1));
  let emptyIdx = total - 1;
  let lastIdx = -1;

  for (let step = 0; step < scrambleSteps; step++) {
    const r = Math.floor(emptyIdx / size);
    const c = emptyIdx % size;
    const neighbors: number[] = [];
    if (r > 0) neighbors.push(emptyIdx - size);
    if (r < size - 1) neighbors.push(emptyIdx + size);
    if (c > 0) neighbors.push(emptyIdx - 1);
    if (c < size - 1) neighbors.push(emptyIdx + 1);

    const filtered = neighbors.filter((n) => n !== lastIdx);
    const pick = filtered[Math.floor(Math.random() * filtered.length)] ?? neighbors[0];
    board[emptyIdx] = board[pick];
    board[pick] = 0;
    lastIdx = emptyIdx;
    emptyIdx = pick;
  }

  // Ensure it never starts already solved
  if (isSlidingSolved(board)) {
    board[total - 1] = board[total - 2];
    board[total - 2] = 0;
  }
  return board;
}

function manhattanDistance(board: number[], size: number): number {
  let dist = 0;
  for (let idx = 0; idx < board.length; idx++) {
    const val = board[idx];
    if (val === 0) continue;
    const targetIdx = val - 1;
    dist +=
      Math.abs(Math.floor(idx / size) - Math.floor(targetIdx / size)) +
      Math.abs((idx % size) - (targetIdx % size));
  }
  return dist;
}

// Fast bounded A* solver for Smart Hint
export function findSlidingHintTile(board: number[], size: number): number | null {
  if (isSlidingSolved(board)) return null;
  if (size === 3) {
    interface Node {
      b: number[];
      g: number;
      f: number;
      empty: number;
      firstTile: number | null;
    }
    const visited = new Set<string>([board.join(',')]);
    const pq: Node[] = [
      {
        b: [...board],
        g: 0,
        f: manhattanDistance(board, size),
        empty: board.indexOf(0),
        firstTile: null,
      },
    ];

    let iter = 0;
    while (pq.length > 0 && iter < 2500) {
      iter++;
      pq.sort((a, b) => a.f - b.f);
      const curr = pq.shift()!;
      if (isSlidingSolved(curr.b)) return curr.firstTile;

      const er = Math.floor(curr.empty / size);
      const ec = curr.empty % size;
      const moves: number[] = [];
      if (er > 0) moves.push(curr.empty - size);
      if (er < size - 1) moves.push(curr.empty + size);
      if (ec > 0) moves.push(curr.empty - 1);
      if (ec < size - 1) moves.push(curr.empty + 1);

      for (const m of moves) {
        const nb = [...curr.b];
        const tileMoved = nb[m];
        nb[curr.empty] = tileMoved;
        nb[m] = 0;
        const k = nb.join(',');
        if (visited.has(k)) continue;
        visited.add(k);
        pq.push({
          b: nb,
          g: curr.g + 1,
          f: curr.g + 1 + manhattanDistance(nb, size),
          empty: m,
          firstTile: curr.firstTile ?? tileMoved,
        });
      }
    }
  }

  // Greedy 1-step fallback for 4x4 or deep states
  const empty = board.indexOf(0);
  const er = Math.floor(empty / size);
  const ec = empty % size;
  let bestTile: number | null = null;
  let bestDist = Infinity;
  const dirs = [
    er > 0 ? empty - size : -1,
    er < size - 1 ? empty + size : -1,
    ec > 0 ? empty - 1 : -1,
    ec < size - 1 ? empty + 1 : -1,
  ].filter((x) => x >= 0);

  for (const idx of dirs) {
    const nb = [...board];
    const tile = nb[idx];
    nb[empty] = tile;
    nb[idx] = 0;
    const d = manhattanDistance(nb, size);
    if (d < bestDist) {
      bestDist = d;
      bestTile = tile;
    }
  }
  return bestTile;
}

const TileSceneSlice: React.FC<{
  tileValue: number;
  size: number;
  sceneIdx: number;
}> = ({ tileValue, size, sceneIdx }) => {
  const scene = SCENES[sceneIdx % SCENES.length];
  const zeroIdx = tileValue - 1;
  const origR = Math.floor(zeroIdx / size);
  const origC = zeroIdx % size;
  const tileUnit = 100 / size;
  const vx = origC * tileUnit;
  const vy = origR * tileUnit;

  return (
    <svg viewBox={`${vx} ${vy} ${tileUnit} ${tileUnit}`} className="w-full h-full block">
      <defs>
        <linearGradient id={`sky_${sceneIdx}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={scene.sky1} />
          <stop offset="100%" stopColor={scene.sky2} />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="100" height="100" fill={`url(#sky_${sceneIdx})`} />
      <circle cx="74" cy="24" r="11" fill={scene.sun} />
      <polygon points="0,78 28,36 58,78" fill={scene.m1} />
      <polygon points="36,78 68,28 100,78" fill={scene.m2} />
      <polygon points="28,36 20,48 27,46 35,49" fill="#FFFFFF" opacity="0.85" />
      <polygon points="68,28 59,42 68,40 76,43" fill="#FFFFFF" opacity="0.85" />
      <path d="M0 74 Q35 64 65 73 T100 70 L100 100 L0 100 Z" fill={scene.hill} />
    </svg>
  );
};

export const SlidingPuzzleGame: React.FC<SlidingPuzzleGameProps> = ({
  unlockedLevel,
  completedLevels,
  hintsAvailable,
  onBack,
  onUseHint,
  onRequestHintAd,
  onLevelComplete,
}) => {
  const [level, setLevel] = useState(unlockedLevel);
  const defaultSize: 3 | 4 | 5 = level >= 16 ? 5 : level >= 9 ? 4 : 3;
  const [size, setSize] = useState<3 | 4 | 5>(defaultSize);
  const [board, setBoard] = useState<number[]>(() =>
    createSolvableSlidingBoard(defaultSize, 22 + level * 5)
  );
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [won, setWon] = useState(false);
  const [showNumbers, setShowNumbers] = useState(true);
  const [hintTile, setHintTile] = useState<number | null>(null);
  const [showStages, setShowStages] = useState(false);

  const parMoves = useMemo(() => (size === 3 ? 28 : size === 4 ? 65 : 130), [size]);

  const startStage = useCallback((lvl: number, forcedSize?: 3 | 4 | 5) => {
    const nextSize: 3 | 4 | 5 = forcedSize ?? (lvl >= 16 ? 5 : lvl >= 9 ? 4 : 3);
    setSize(nextSize);
    setBoard(
      createSolvableSlidingBoard(
        nextSize,
        nextSize === 3 ? 24 + lvl * 5 : nextSize === 4 ? 55 + lvl * 4 : 95 + lvl * 4
      )
    );
    setMoves(0);
    setSeconds(0);
    setPaused(false);
    setWon(false);
    setHintTile(null);
  }, []);

  useEffect(() => {
    startStage(level);
  }, [level, startStage]);

  useEffect(() => {
    if (won || paused) return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [won, paused]);

  const handleTileTap = (tileIdx: number) => {
    if (won || paused || board[tileIdx] === 0) return;
    const emptyIdx = board.indexOf(0);
    const tr = Math.floor(tileIdx / size);
    const tc = tileIdx % size;
    const er = Math.floor(emptyIdx / size);
    const ec = emptyIdx % size;

    // Allow sliding either single adjacent tile OR multi-tile strip in same row/col!
    if (tr !== er && tc !== ec) {
      soundEngine.playError();
      return;
    }

    const next = [...board];
    let slidCount = 0;
    if (tr === er) {
      const step = tc < ec ? -1 : 1;
      for (let c = ec; c !== tc; c += step) {
        next[er * size + c] = next[er * size + (c + step)];
        slidCount++;
      }
      next[tileIdx] = 0;
    } else {
      const step = tr < er ? -1 : 1;
      for (let r = er; r !== tr; r += step) {
        next[r * size + ec] = next[(r + step) * size + ec];
        slidCount++;
      }
      next[tileIdx] = 0;
    }

    soundEngine.playTap();
    setHintTile(null);
    setBoard(next);
    const nextMoves = moves + slidCount;
    setMoves(nextMoves);

    if (isSlidingSolved(next)) {
      soundEngine.playVictory();
      setWon(true);
      const stars = nextMoves <= parMoves ? 3 : nextMoves <= parMoves * 1.5 ? 2 : 1;
      onLevelComplete(level, nextMoves, stars, seconds);
    }
  };

  const handleHint = () => {
    if (won || paused) return;
    if (hintsAvailable <= 0) {
      onRequestHintAd();
      return;
    }
    const suggested = findSlidingHintTile(board, size);
    if (suggested !== null && onUseHint()) {
      soundEngine.playTap();
      setHintTile(suggested);
    }
  };

  const sceneIdx = (level - 1) % SCENES.length;

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-gradient-to-b from-[#3A0B24] via-[#220716] to-[#11050C] text-white select-none">
      <header className="shrink-0 z-30 bg-black/40 backdrop-blur-md border-b border-pink-500/25 px-3 sm:px-6 h-12 sm:h-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
            aria-label="Back to Home"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-base font-black leading-tight">Sliding Puzzle</h1>
            <p className="text-[11px] text-pink-200/75">
              Stage {level} · {SCENES[sceneIdx].name}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex p-0.5 rounded-xl bg-black/40 border border-white/15">
            {([3, 4, 5] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => startStage(level, sz)}
                className={`px-2 py-1 rounded-lg text-[11px] font-extrabold ${
                  size === sz ? 'bg-pink-500 text-white' : 'text-pink-200/70'
                }`}
              >
                {sz}x{sz}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowStages(true)}
            className="min-h-[36px] px-2.5 rounded-xl bg-pink-500/20 border border-pink-400/35 text-xs font-bold text-pink-200 flex items-center gap-1"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>Stages</span>
          </button>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-white/10"
            aria-label={paused ? 'Resume' : 'Pause'}
          >
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 w-full px-3 sm:px-6 py-2 flex flex-col items-center justify-between gap-2">
        <div className="w-full max-w-3xl shrink-0 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-black/35 border border-pink-500/25 py-1.5">
            <p className="text-[10px] text-pink-200/70">Moves</p>
            <p className="text-base sm:text-lg font-black tabular-nums">{moves}</p>
          </div>
          <div className="rounded-2xl bg-black/35 border border-pink-500/25 py-1.5">
            <p className="text-[10px] text-pink-200/70">Goal</p>
            <p className="text-base sm:text-lg font-black tabular-nums text-pink-300">≤ {parMoves}</p>
          </div>
          <div className="rounded-2xl bg-black/35 border border-pink-500/25 py-1.5">
            <p className="text-[10px] text-pink-200/70">Time</p>
            <p className="text-base sm:text-lg font-black tabular-nums">{seconds}s</p>
          </div>
        </div>

        {/* N x N Sliding Tile Frame */}
        <div className="game-stage">
          <div
            className="fit-square relative rounded-2xl bg-[#1A0812] border-[4px] border-pink-500/45 p-1.5 grid gap-1 shadow-2xl"
            style={{
              gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${size}, minmax(0, 1fr))`,
            }}
          >
          {board.map((val, idx) => {
            if (val === 0) {
              return <div key="empty" className="rounded-xl bg-black/45 inset-shadow-sm" />;
            }
            const isCorrectSpot = val === idx + 1;
            const isHint = hintTile === val;

            return (
              <button
                key={val}
                type="button"
                onClick={() => handleTileTap(idx)}
                className={`relative rounded-xl overflow-hidden transition-transform active:scale-95 ${
                  isHint
                    ? 'ring-3 ring-amber-300 animate-pulse'
                    : isCorrectSpot
                      ? 'ring-1 ring-emerald-400/70'
                      : 'ring-1 ring-white/25'
                }`}
              >
                <TileSceneSlice tileValue={val} size={size} sceneIdx={sceneIdx} />
                {showNumbers && (
                  <span className="absolute top-1 left-1.5 px-1.5 py-0.2 rounded-md bg-black/55 text-white text-xs font-black tabular-nums">
                    {val}
                  </span>
                )}
              </button>
            );
          })}

          {paused && (
            <div className="absolute inset-0 bg-black/85 backdrop-blur-xs rounded-2xl flex flex-col items-center justify-center gap-3 z-20">
              <p className="text-xl font-black">Paused</p>
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="px-6 min-h-[44px] rounded-xl bg-pink-500 text-white font-black text-sm"
              >
                Resume
              </button>
            </div>
          )}
          </div>
        </div>

        {/* Bottom Controls */}
        <div className="w-full max-w-2xl shrink-0 flex items-center gap-2 pb-1">
          <button
            type="button"
            onClick={() => setShowNumbers((n) => !n)}
            className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold flex items-center gap-1.5"
          >
            {showNumbers ? <Eye className="w-4 h-4 text-pink-300" /> : <EyeOff className="w-4 h-4" />}
            <span>Numbers</span>
          </button>
          <button
            type="button"
            onClick={handleHint}
            disabled={won || paused}
            className="flex-1 min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
          >
            <Lightbulb className="w-4 h-4" />
            <span>Hint ({hintsAvailable})</span>
          </button>
          <button
            type="button"
            onClick={() => startStage(level, size)}
            className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 font-bold text-xs flex items-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Shuffle</span>
          </button>
        </div>
      </main>

      {showStages && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#270A19] border border-pink-500/35 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-pink-200">Select Sliding Stage (1–20)</h2>
              <button
                type="button"
                onClick={() => setShowStages(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2 max-h-[60vh] overflow-y-auto pr-1">
              {Array.from({ length: 20 }, (_, i) => i + 1).map((lv) => {
                const open = lv <= unlockedLevel;
                const stars = completedLevels[lv] || 0;
                return (
                  <button
                    key={lv}
                    type="button"
                    disabled={!open}
                    onClick={() => {
                      soundEngine.playTap();
                      setLevel(lv);
                      setShowStages(false);
                    }}
                    className={`rounded-xl py-2.5 border flex flex-col items-center gap-1 text-xs font-black ${
                      lv === level
                        ? 'bg-pink-500 text-white border-pink-300'
                        : open
                          ? 'bg-white/10 border-pink-500/25'
                          : 'bg-black/30 border-white/5 text-white/30'
                    }`}
                  >
                    {open ? (
                      <>
                        <span>{lv}</span>
                        <div className="flex gap-0.5">
                          {[1, 2, 3].map((s) => (
                            <Star
                              key={s}
                              className={`w-2.5 h-2.5 ${s <= stars ? 'text-amber-400 fill-amber-400' : 'opacity-25'}`}
                            />
                          ))}
                        </div>
                      </>
                    ) : (
                      <Lock className="w-3.5 h-3.5 my-1" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {won && (
        <div className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#270A19] border border-pink-400/40 p-6 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-pink-500/20 flex items-center justify-center animate-pop">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">Picture Restored!</h2>
            <p className="text-sm text-pink-100/80 tabular-nums">
              Stage {level} solved in <strong>{moves}</strong> moves · {seconds}s
            </p>
            <div className="space-y-2">
              {level < 20 && (
                <button
                  type="button"
                  onClick={() => setLevel((l) => l + 1)}
                  className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-pink-500 to-rose-500 text-white font-black text-sm"
                >
                  Next Stage ({level + 1})
                </button>
              )}
              <button
                type="button"
                onClick={() => startStage(level, size)}
                className="w-full min-h-[44px] rounded-xl bg-white/10 text-white font-bold text-sm"
              >
                Play Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
