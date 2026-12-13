import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  Grid3X3,
  Lightbulb,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import { soundEngine } from '../utils/sound';

interface Match3GameProps {
  unlockedLevel: number;
  completedLevels: Record<number, number>;
  hintsAvailable: number;
  onBack: () => void;
  onUseHint: () => boolean;
  onRequestHintAd: () => void;
  onLevelComplete: (level: number, score: number, stars: number) => void;
  onGameOver: (score: number) => void;
}

const BOARD_N = 8;

type GemKind = 0 | 1 | 2 | 3 | 4 | 5;
interface GemTile {
  id: string;
  kind: GemKind;
  special?: 'bomb';
}

const GEM_COLORS: { fill: string; highlight: string; shadow: string; name: string }[] = [
  { fill: '#EF4444', highlight: '#FCA5A5', shadow: '#991B1B', name: 'Ruby' },
  { fill: '#3B82F6', highlight: '#93C5FD', shadow: '#1E40AF', name: 'Sapphire' },
  { fill: '#10B981', highlight: '#6EE7B7', shadow: '#065F46', name: 'Emerald' },
  { fill: '#8B5CF6', highlight: '#C4B5FD', shadow: '#5B21B6', name: 'Amethyst' },
  { fill: '#F59E0B', highlight: '#FDE68A', shadow: '#B45309', name: 'Topaz' },
  { fill: '#EC4899', highlight: '#F9A8D4', shadow: '#9D174D', name: 'Rose' },
];

let uidSeq = 1;
const nextUid = () => `g_${uidSeq++}`;

function getStageConfig(level: number) {
  const numKinds = level <= 3 ? 5 : 6;
  const targetScore = 700 + (level - 1) * 280;
  const maxMoves = Math.max(16, 26 - Math.floor(level / 5));
  return { numKinds, targetScore, maxMoves };
}

function findMatches(grid: (GemTile | null)[][]): { matched: Set<string>; bombSpawns: [number, number][] } {
  const matched = new Set<string>();
  const bombSpawns: [number, number][] = [];

  // Horizontal runs
  for (let r = 0; r < BOARD_N; r++) {
    let c = 0;
    while (c < BOARD_N) {
      const tile = grid[r][c];
      if (!tile) {
        c++;
        continue;
      }
      let end = c + 1;
      while (end < BOARD_N && grid[r][end]?.kind === tile.kind) end++;
      const len = end - c;
      if (len >= 3) {
        for (let k = c; k < end; k++) matched.add(`${r},${k}`);
        if (len >= 4) bombSpawns.push([r, c + Math.floor(len / 2)]);
      }
      c = end;
    }
  }

  // Vertical runs
  for (let c = 0; c < BOARD_N; c++) {
    let r = 0;
    while (r < BOARD_N) {
      const tile = grid[r][c];
      if (!tile) {
        r++;
        continue;
      }
      let end = r + 1;
      while (end < BOARD_N && grid[end][c]?.kind === tile.kind) end++;
      const len = end - r;
      if (len >= 3) {
        for (let k = r; k < end; k++) matched.add(`${k},${c}`);
        if (len >= 4) bombSpawns.push([r + Math.floor(len / 2), c]);
      }
      r = end;
    }
  }

  // Expand 3x3 blast if any matched tile is a bomb
  const snapshot = Array.from(matched);
  for (const key of snapshot) {
    const [mr, mc] = key.split(',').map(Number);
    if (grid[mr][mc]?.special === 'bomb') {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = mr + dr;
          const nc = mc + dc;
          if (nr >= 0 && nr < BOARD_N && nc >= 0 && nc < BOARD_N) {
            matched.add(`${nr},${nc}`);
          }
        }
      }
    }
  }

  return { matched, bombSpawns };
}

export function findValidMatch3Hint(grid: (GemTile | null)[][]): [[number, number], [number, number]] | null {
  const trySwap = (r1: number, c1: number, r2: number, c2: number): boolean => {
    const copy = grid.map((row) => row.map((t) => (t ? { ...t } : null)));
    const tmp = copy[r1][c1];
    copy[r1][c1] = copy[r2][c2];
    copy[r2][c2] = tmp;
    return findMatches(copy).matched.size > 0;
  };

  for (let r = 0; r < BOARD_N; r++) {
    for (let c = 0; c < BOARD_N; c++) {
      if (c + 1 < BOARD_N && trySwap(r, c, r, c + 1)) return [[r, c], [r, c + 1]];
      if (r + 1 < BOARD_N && trySwap(r, c, r + 1, c)) return [[r, c], [r + 1, c]];
    }
  }
  return null;
}

function createInitialMatch3Board(numKinds: number): (GemTile | null)[][] {
  for (let attempt = 0; attempt < 25; attempt++) {
    const grid: (GemTile | null)[][] = Array.from({ length: BOARD_N }, () =>
      Array<GemTile | null>(BOARD_N).fill(null)
    );
    for (let r = 0; r < BOARD_N; r++) {
      for (let c = 0; c < BOARD_N; c++) {
        const forbidden = new Set<number>();
        if (c >= 2 && grid[r][c - 1]?.kind === grid[r][c - 2]?.kind) forbidden.add(grid[r][c - 1]!.kind);
        if (r >= 2 && grid[r - 1][c]?.kind === grid[r - 2][c]?.kind) forbidden.add(grid[r - 1][c]!.kind);
        const choices = Array.from({ length: numKinds }, (_, i) => i as GemKind).filter((k) => !forbidden.has(k));
        const picked = choices[Math.floor(Math.random() * choices.length)] ?? 0;
        grid[r][c] = { id: nextUid(), kind: picked };
      }
    }
    if (findValidMatch3Hint(grid)) return grid;
  }
  return createInitialMatch3Board(numKinds);
}

const GemSvg: React.FC<{ kind: GemKind; special?: 'bomb' }> = ({ kind, special }) => {
  const palette = GEM_COLORS[kind];
  return (
    <div className="relative w-full h-full flex items-center justify-center p-1">
      <svg viewBox="0 0 64 64" className="w-full h-full drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]">
        {kind === 0 && (
          /* Ruby Triangle Gem */
          <polygon points="32,7 57,52 7,52" fill={palette.fill} stroke={palette.highlight} strokeWidth="3" strokeLinejoin="round" />
        )}
        {kind === 1 && (
          /* Sapphire Teardrop Gem */
          <path d="M32 6 C46 24 55 34 55 44 C55 54 45 59 32 59 C19 59 9 54 9 44 C9 34 18 24 32 6 Z" fill={palette.fill} stroke={palette.highlight} strokeWidth="3" />
        )}
        {kind === 2 && (
          /* Emerald Rounded Shield */
          <rect x="10" y="10" width="44" height="44" rx="13" fill={palette.fill} stroke={palette.highlight} strokeWidth="3" />
        )}
        {kind === 3 && (
          /* Amethyst Octagon Diamond */
          <polygon points="22,7 42,7 57,22 57,42 42,57 22,57 7,42 7,22" fill={palette.fill} stroke={palette.highlight} strokeWidth="3" strokeLinejoin="round" />
        )}
        {kind === 4 && (
          /* Topaz Star */
          <polygon points="32,5 39,22 58,24 44,37 48,56 32,47 16,56 20,37 6,24 25,22" fill={palette.fill} stroke={palette.highlight} strokeWidth="2.8" strokeLinejoin="round" />
        )}
        {kind === 5 && (
          /* Rose Diamond */
          <polygon points="32,6 56,32 32,58 8,32" fill={palette.fill} stroke={palette.highlight} strokeWidth="3" strokeLinejoin="round" />
        )}
        <circle cx="24" cy="22" r="5" fill="rgba(255,255,255,0.48)" />
      </svg>
      {special === 'bomb' && (
        <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <Sparkles className="w-5 h-5 text-white drop-shadow-[0_0_6px_rgba(255,255,255,0.95)] animate-pulse" />
        </span>
      )}
    </div>
  );
};

export const Match3Game: React.FC<Match3GameProps> = ({
  unlockedLevel,
  completedLevels,
  hintsAvailable,
  onBack,
  onUseHint,
  onRequestHintAd,
  onLevelComplete,
  onGameOver,
}) => {
  const [level, setLevel] = useState(unlockedLevel);
  const cfg = getStageConfig(level);

  const [grid, setGrid] = useState<(GemTile | null)[][]>(() => createInitialMatch3Board(cfg.numKinds));
  const [score, setScore] = useState(0);
  const [movesLeft, setMovesLeft] = useState(cfg.maxMoves);
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [flashingCells, setFlashingCells] = useState<Set<string>>(new Set());
  const [hintPair, setHintPair] = useState<[[number, number], [number, number]] | null>(null);
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(false);
  const [status, setStatus] = useState<'playing' | 'won' | 'lost'>('playing');
  const [comboText, setComboText] = useState<string | null>(null);
  const [showStages, setShowStages] = useState(false);

  const swipeStartRef = useRef<{ r: number; c: number; x: number; y: number } | null>(null);
  const outcomeReportedRef = useRef(false);

  const initStage = useCallback((lvl: number) => {
    const c = getStageConfig(lvl);
    setGrid(createInitialMatch3Board(c.numKinds));
    setScore(0);
    setMovesLeft(c.maxMoves);
    setSelected(null);
    setFlashingCells(new Set());
    setHintPair(null);
    setBusy(false);
    setPaused(false);
    setStatus('playing');
    setComboText(null);
    outcomeReportedRef.current = false;
  }, []);

  useEffect(() => {
    initStage(level);
  }, [level, initStage]);

  const resolveCascades = useCallback(
    (startGrid: (GemTile | null)[][], curScore: number, remainingMoves: number) => {
      const stageCfg = getStageConfig(level);
      let workingGrid = startGrid.map((row) => row.map((t) => (t ? { ...t } : null)));
      let totalEarned = 0;
      let chain = 0;

      const step = () => {
        const { matched, bombSpawns } = findMatches(workingGrid);
        if (matched.size === 0) {
          // Ensure valid moves remain
          if (!findValidMatch3Hint(workingGrid)) {
            workingGrid = createInitialMatch3Board(stageCfg.numKinds);
          }
          setGrid(workingGrid);
          setFlashingCells(new Set());
          setBusy(false);

          const finalScore = curScore + totalEarned;
          if (finalScore >= stageCfg.targetScore && !outcomeReportedRef.current) {
            outcomeReportedRef.current = true;
            setStatus('won');
            soundEngine.playVictory();
            const bonus = remainingMoves * 45;
            const withBonus = finalScore + bonus;
            setScore(withBonus);
            const stars = remainingMoves >= 7 ? 3 : remainingMoves >= 3 ? 2 : 1;
            onLevelComplete(level, withBonus, stars);
          } else if (remainingMoves <= 0 && !outcomeReportedRef.current) {
            outcomeReportedRef.current = true;
            setStatus('lost');
            soundEngine.playError();
            onGameOver(finalScore);
          }
          return;
        }

        chain++;
        const pts = matched.size * 25 * chain;
        totalEarned += pts;
        setScore(curScore + totalEarned);
        setFlashingCells(matched);
        soundEngine.playPop(Math.min(5, chain));
        setComboText(chain > 1 ? `Combo x${chain}! +${pts}` : `+${pts}`);

        window.setTimeout(() => {
          // Clear matched and spawn bombs on 4+ runs
          const bombMap = new Set(bombSpawns.map(([br, bc]) => `${br},${bc}`));
          for (const key of matched) {
            const [mr, mc] = key.split(',').map(Number);
            if (bombMap.has(key) && workingGrid[mr][mc]) {
              workingGrid[mr][mc] = { id: nextUid(), kind: workingGrid[mr][mc]!.kind, special: 'bomb' };
              bombMap.delete(key);
            } else {
              workingGrid[mr][mc] = null;
            }
          }

          // Gravity drop + refill top
          for (let col = 0; col < BOARD_N; col++) {
            let writeR = BOARD_N - 1;
            for (let row = BOARD_N - 1; row >= 0; row--) {
              if (workingGrid[row][col] !== null) {
                workingGrid[writeR][col] = workingGrid[row][col];
                if (writeR !== row) workingGrid[row][col] = null;
                writeR--;
              }
            }
            for (let row = writeR; row >= 0; row--) {
              workingGrid[row][col] = {
                id: nextUid(),
                kind: Math.floor(Math.random() * stageCfg.numKinds) as GemKind,
              };
            }
          }

          setGrid(workingGrid.map((row) => [...row]));
          setFlashingCells(new Set());
          window.setTimeout(step, 170);
        }, 200);
      };

      step();
    },
    [level, onGameOver, onLevelComplete]
  );

  const attemptSwap = useCallback(
    (r1: number, c1: number, r2: number, c2: number) => {
      if (busy || paused || status !== 'playing') return;
      if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return;

      const swapped = grid.map((row) => row.map((t) => (t ? { ...t } : null)));
      const tmp = swapped[r1][c1];
      swapped[r1][c1] = swapped[r2][c2];
      swapped[r2][c2] = tmp;

      const { matched } = findMatches(swapped);
      setSelected(null);
      setHintPair(null);

      if (matched.size === 0) {
        soundEngine.playError();
        return;
      }

      const nextMoves = movesLeft - 1;
      setMovesLeft(nextMoves);
      setBusy(true);
      setGrid(swapped);
      resolveCascades(swapped, score, nextMoves);
    },
    [busy, grid, movesLeft, paused, resolveCascades, score, status]
  );

  const handleCellClick = (r: number, c: number) => {
    if (busy || paused || status !== 'playing') return;
    if (!selected) {
      soundEngine.playTap();
      setSelected([r, c]);
      return;
    }
    if (selected[0] === r && selected[1] === c) {
      setSelected(null);
      return;
    }
    if (Math.abs(selected[0] - r) + Math.abs(selected[1] - c) === 1) {
      attemptSwap(selected[0], selected[1], r, c);
    } else {
      soundEngine.playTap();
      setSelected([r, c]);
    }
  };

  const handleHint = () => {
    if (busy || paused || status !== 'playing') return;
    if (hintsAvailable <= 0) {
      onRequestHintAd();
      return;
    }
    const pair = findValidMatch3Hint(grid);
    if (pair && onUseHint()) {
      soundEngine.playTap();
      setHintPair(pair);
    }
  };

  const progressPct = Math.min(100, Math.round((score / cfg.targetScore) * 100));

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-gradient-to-b from-[#2B1206] via-[#1B0C05] to-[#0D0705] text-white select-none">
      <header className="shrink-0 z-30 bg-black/45 backdrop-blur-md border-b border-amber-500/25 px-3 sm:px-6 h-12 sm:h-14 flex items-center justify-between">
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
            <h1 className="text-base font-black leading-tight">Match 3 Gems</h1>
            <p className="text-[11px] text-amber-300/80">Stage {level} · Target {cfg.targetScore}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowStages(true)}
            className="min-h-[36px] px-3 rounded-xl bg-amber-500/20 border border-amber-400/35 text-xs font-bold text-amber-200 flex items-center gap-1"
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
        {/* Target Progress + Moves */}
        <div className="w-full max-w-3xl shrink-0 space-y-1.5">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-black/35 border border-amber-500/25 py-1.5">
              <p className="text-[10px] text-amber-200/70">Score</p>
              <p className="text-base sm:text-lg font-black tabular-nums">{score}</p>
            </div>
            <div className="rounded-2xl bg-black/35 border border-amber-500/25 py-1.5">
              <p className="text-[10px] text-amber-200/70">Target</p>
              <p className="text-base sm:text-lg font-black tabular-nums text-amber-300">{cfg.targetScore}</p>
            </div>
            <div className="rounded-2xl bg-black/35 border border-amber-500/25 py-1.5">
              <p className="text-[10px] text-amber-200/70">Moves</p>
              <p className={`text-base sm:text-lg font-black tabular-nums ${movesLeft <= 5 ? 'text-rose-400' : 'text-cyan-300'}`}>
                {movesLeft}
              </p>
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-black/45 border border-amber-500/25 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-400 via-orange-400 to-emerald-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="h-4 text-center">
            {comboText ? (
              <span className="text-xs font-black text-amber-300 animate-pop">{comboText}</span>
            ) : (
              <span className="text-[11px] text-amber-100/60">Swipe or tap adjacent gems to match 3+</span>
            )}
          </div>
        </div>

        {/* 8x8 Gem Grid */}
        <div className="game-stage">
          <div className="fit-square relative rounded-2xl bg-[#1A0D07] border-[3px] border-amber-500/40 p-1.5 grid grid-cols-8 grid-rows-8 gap-1 shadow-2xl touch-none">
          {grid.map((row, r) =>
            row.map((tile, c) => {
              const key = `${r},${c}`;
              const isSel = selected?.[0] === r && selected?.[1] === c;
              const isFlash = flashingCells.has(key);
              const isHint =
                hintPair &&
                ((hintPair[0][0] === r && hintPair[0][1] === c) ||
                  (hintPair[1][0] === r && hintPair[1][1] === c));

              return (
                <button
                  key={tile?.id || key}
                  type="button"
                  onPointerDown={(e) => {
                    swipeStartRef.current = { r, c, x: e.clientX, y: e.clientY };
                  }}
                  onPointerMove={(e) => {
                    const start = swipeStartRef.current;
                    if (!start || (start.r !== r && start.c !== c)) return;
                    const dx = e.clientX - start.x;
                    const dy = e.clientY - start.y;
                    if (Math.hypot(dx, dy) >= 20) {
                      swipeStartRef.current = null;
                      if (Math.abs(dx) > Math.abs(dy)) {
                        attemptSwap(start.r, start.c, start.r, start.c + (dx > 0 ? 1 : -1));
                      } else {
                        attemptSwap(start.r, start.c, start.r + (dy > 0 ? 1 : -1), start.c);
                      }
                    }
                  }}
                  onPointerUp={() => {
                    swipeStartRef.current = null;
                  }}
                  onClick={() => handleCellClick(r, c)}
                  className={`rounded-lg transition-all duration-150 ${
                    isFlash
                      ? 'scale-125 brightness-150 bg-white/40'
                      : isSel
                        ? 'bg-amber-400/30 ring-2 ring-white scale-95'
                        : isHint
                          ? 'bg-cyan-400/25 ring-2 ring-cyan-300 animate-pulse'
                          : 'bg-white/[0.04] hover:bg-white/[0.09]'
                  }`}
                >
                  {tile && <GemSvg kind={tile.kind} special={tile.special} />}
                </button>
              );
            })
          )}

          {paused && (
            <div className="absolute inset-0 bg-black/85 backdrop-blur-xs rounded-2xl flex flex-col items-center justify-center gap-3 z-20">
              <p className="text-xl font-black">Paused</p>
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="px-6 min-h-[44px] rounded-xl bg-amber-400 text-slate-950 font-black text-sm"
              >
                Resume
              </button>
            </div>
          )}
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="w-full max-w-2xl shrink-0 flex items-center gap-2.5 pb-1">
          <button
            type="button"
            onClick={handleHint}
            disabled={busy || paused || status !== 'playing'}
            className="flex-1 min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
          >
            <Lightbulb className="w-4 h-4" />
            <span>Hint ({hintsAvailable})</span>
          </button>
          <button
            type="button"
            onClick={() => initStage(level)}
            className="flex-1 min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 font-bold text-xs flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restart</span>
          </button>
        </div>
      </main>

      {showStages && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#221008] border border-amber-500/35 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-amber-200">Select Match 3 Stage (1–30)</h2>
              <button
                type="button"
                onClick={() => setShowStages(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-5 gap-2 max-h-[60vh] overflow-y-auto pr-1">
              {Array.from({ length: 30 }, (_, i) => i + 1).map((lv) => {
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
                    className={`rounded-xl py-2 border flex flex-col items-center gap-0.5 text-xs font-black ${
                      lv === level
                        ? 'bg-amber-400 text-slate-950 border-amber-200'
                        : open
                          ? 'bg-white/10 border-amber-500/25'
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

      {status !== 'playing' && (
        <div className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#241108] border border-amber-400/40 p-6 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center animate-pop">
              <Trophy className={`w-8 h-8 ${status === 'won' ? 'text-amber-400' : 'text-rose-400'}`} />
            </div>
            <h2 className="text-2xl font-black">{status === 'won' ? `Stage ${level} Cleared!` : 'Out of Moves!'}</h2>
            <p className="text-sm text-amber-100/80 tabular-nums">Score: {score}</p>
            <div className="space-y-2">
              {status === 'won' && level < 30 && (
                <button
                  type="button"
                  onClick={() => setLevel((l) => l + 1)}
                  className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-sm"
                >
                  Next Stage ({level + 1})
                </button>
              )}
              <button
                type="button"
                onClick={() => initStage(level)}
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
