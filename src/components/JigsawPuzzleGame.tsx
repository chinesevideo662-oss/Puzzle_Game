import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  Eye,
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

interface JigsawPuzzleGameProps {
  unlockedLevel: number;
  completedLevels: Record<number, number>;
  hintsAvailable: number;
  onBack: () => void;
  onUseHint: () => boolean;
  onRequestHintAd: () => void;
  onLevelComplete: (level: number, moves: number, stars: number, durationSec: number) => void;
}

interface JigsawPiece {
  id: number; // r * N + c
  r: number;
  c: number;
  snapped: boolean;
}

const JIGSAW_THEMES = [
  { name: 'Bluebird Meadow', bg1: '#2563EB', bg2: '#38BDF8', accent1: '#22C55E', accent2: '#FACC15', shape: 'hills' },
  { name: 'Rocket Cosmos', bg1: '#1E1B4B', bg2: '#6D28D9', accent1: '#EC4899', accent2: '#FDE047', shape: 'cosmos' },
  { name: 'Golden Lighthouse', bg1: '#0F766E', bg2: '#14B8A6', accent1: '#F97316', accent2: '#FEF08A', shape: 'lighthouse' },
];

// Deterministic notched edge tab path between two corners in 0..100 coordinates
function buildPieceSvgPath(r: number, c: number, size: number): string {
  const cell = 100 / size;
  const x = c * cell;
  const y = r * cell;
  const tab = cell * 0.22;

  const hTab = (row: number, col: number): number =>
    row === 0 || row === size ? 0 : (row * 7 + col * 13) % 2 === 0 ? 1 : -1;
  const vTab = (row: number, col: number): number =>
    col === 0 || col === size ? 0 : (row * 11 + col * 5) % 2 === 0 ? 1 : -1;

  const topSign = hTab(r, c); // -1 means inward bump, +1 outward
  const rightSign = vTab(r, c + 1);
  const bottomSign = hTab(r + 1, c);
  const leftSign = vTab(r, c);

  let d = `M ${x} ${y} `;

  // Top edge (left -> right)
  if (topSign === 0) {
    d += `L ${x + cell} ${y} `;
  } else {
    const dir = -topSign;
    d += `L ${x + cell * 0.35} ${y} C ${x + cell * 0.35} ${y + dir * tab}, ${x + cell * 0.65} ${y + dir * tab}, ${x + cell * 0.65} ${y} L ${x + cell} ${y} `;
  }

  // Right edge (top -> bottom)
  if (rightSign === 0) {
    d += `L ${x + cell} ${y + cell} `;
  } else {
    const dir = rightSign;
    d += `L ${x + cell} ${y + cell * 0.35} C ${x + cell + dir * tab} ${y + cell * 0.35}, ${x + cell + dir * tab} ${y + cell * 0.65}, ${x + cell} ${y + cell * 0.65} L ${x + cell} ${y + cell} `;
  }

  // Bottom edge (right -> left)
  if (bottomSign === 0) {
    d += `L ${x} ${y + cell} `;
  } else {
    const dir = bottomSign;
    d += `L ${x + cell * 0.65} ${y + cell} C ${x + cell * 0.65} ${y + cell + dir * tab}, ${x + cell * 0.35} ${y + cell + dir * tab}, ${x + cell * 0.35} ${y + cell} L ${x} ${y + cell} `;
  }

  // Left edge (bottom -> top)
  if (leftSign === 0) {
    d += `Z`;
  } else {
    const dir = -leftSign;
    d += `L ${x} ${y + cell * 0.65} C ${x + dir * tab} ${y + cell * 0.65}, ${x + dir * tab} ${y + cell * 0.35}, ${x} ${y + cell * 0.35} Z`;
  }

  return d;
}

const JigsawArtworkLayer: React.FC<{ themeIdx: number }> = ({ themeIdx }) => {
  const th = JIGSAW_THEMES[themeIdx % JIGSAW_THEMES.length];
  return (
    <>
      <defs>
        <linearGradient id={`jg_bg_${themeIdx}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={th.bg1} />
          <stop offset="100%" stopColor={th.bg2} />
        </linearGradient>
      </defs>
      <rect x="-15" y="-15" width="130" height="130" fill={`url(#jg_bg_${themeIdx})`} />
      {th.shape === 'hills' && (
        <>
          <circle cx="76" cy="24" r="13" fill={th.accent2} />
          <circle cx="26" cy="24" r="8" fill="#FFFFFF" opacity="0.85" />
          <circle cx="35" cy="22" r="10" fill="#FFFFFF" opacity="0.9" />
          <polygon points="10,76 38,34 64,76" fill="#1E3A8A" />
          <polygon points="44,76 72,30 98,76" fill="#1D4ED8" />
          <path d="M0 72 Q30 55 62 72 T100 66 L100 105 L0 105 Z" fill={th.accent1} />
        </>
      )}
      {th.shape === 'cosmos' && (
        <>
          <circle cx="22" cy="25" r="12" fill={th.accent1} />
          <ellipse cx="22" cy="25" rx="20" ry="5" fill="none" stroke={th.accent2} strokeWidth="2.5" transform="rotate(-22 22 25)" />
          <circle cx="78" cy="22" r="2.5" fill="#FFFFFF" />
          <circle cx="66" cy="40" r="1.8" fill="#FFFFFF" />
          <circle cx="45" cy="18" r="2.2" fill="#FDE047" />
          <polygon points="55,22 67,56 55,48 43,56" fill="#F8FAFC" />
          <polygon points="55,60 61,76 49,76" fill="#F97316" />
          <circle cx="55" cy="40" r="4" fill="#38BDF8" />
        </>
      )}
      {th.shape === 'lighthouse' && (
        <>
          <circle cx="78" cy="24" r="11" fill={th.accent2} />
          <polygon points="34,76 44,24 54,24 64,76" fill="#F8FAFC" />
          <rect x="42" y="18" width="14" height="8" rx="2" fill={th.accent1} />
          <polygon points="49,22 100,8 100,36" fill={th.accent2} opacity="0.35" />
          <path d="M0 74 Q25 65 50 74 T100 72 L100 105 L0 105 Z" fill="#0284C7" />
        </>
      )}
    </>
  );
};

export const JigsawPuzzleGame: React.FC<JigsawPuzzleGameProps> = ({
  unlockedLevel,
  completedLevels,
  hintsAvailable,
  onBack,
  onUseHint,
  onRequestHintAd,
  onLevelComplete,
}) => {
  const [level, setLevel] = useState(unlockedLevel);
  const gridN = level >= 6 ? 4 : 3;
  const themeIdx = (level - 1) % JIGSAW_THEMES.length;

  const [pieces, setPieces] = useState<JigsawPiece[]>([]);
  const [trayOrder, setTrayOrder] = useState<number[]>([]);
  const [selectedPieceId, setSelectedPieceId] = useState<number | null>(null);
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [showGhost, setShowGhost] = useState(true);
  const [paused, setPaused] = useState(false);
  const [won, setWon] = useState(false);
  const [showStages, setShowStages] = useState(false);
  const [wrongSlotId, setWrongSlotId] = useState<number | null>(null);

  const initStage = useCallback((lvl: number) => {
    const n = lvl >= 6 ? 4 : 3;
    const total = n * n;
    const list: JigsawPiece[] = Array.from({ length: total }, (_, id) => ({
      id,
      r: Math.floor(id / n),
      c: id % n,
      snapped: false,
    }));
    const shuffled = [...list.map((p) => p.id)].sort(() => Math.random() - 0.5);
    setPieces(list);
    setTrayOrder(shuffled);
    setSelectedPieceId(shuffled[0] ?? null);
    setMoves(0);
    setSeconds(0);
    setPaused(false);
    setWon(false);
    setWrongSlotId(null);
  }, []);

  useEffect(() => {
    initStage(level);
  }, [level, initStage]);

  useEffect(() => {
    if (won || paused) return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [won, paused]);

  const snapPieceById = useCallback(
    (pieceId: number) => {
      const nextPieces = pieces.map((p) => (p.id === pieceId ? { ...p, snapped: true } : p));
      setPieces(nextPieces);
      const remaining = trayOrder.filter((id) => id !== pieceId);
      setTrayOrder(remaining);
      setSelectedPieceId(remaining[0] ?? null);

      const nextMoves = moves + 1;
      setMoves(nextMoves);
      soundEngine.playPop(2);

      if (nextPieces.every((p) => p.snapped)) {
        soundEngine.playVictory();
        setWon(true);
        const total = gridN * gridN;
        const stars = nextMoves <= total + 2 ? 3 : nextMoves <= total + 6 ? 2 : 1;
        onLevelComplete(level, nextMoves, stars, seconds);
      }
    },
    [gridN, level, moves, onLevelComplete, pieces, seconds, trayOrder]
  );

  const handleBoardSlotClick = (slotId: number) => {
    if (won || paused || selectedPieceId === null) return;
    const target = pieces.find((p) => p.id === slotId);
    if (!target || target.snapped) return;

    if (selectedPieceId === slotId) {
      snapPieceById(slotId);
    } else {
      soundEngine.playError();
      setMoves((m) => m + 1);
      setWrongSlotId(slotId);
      window.setTimeout(() => setWrongSlotId(null), 350);
    }
  };

  const handleHint = () => {
    if (won || paused) return;
    if (hintsAvailable <= 0) {
      onRequestHintAd();
      return;
    }
    const targetId =
      selectedPieceId !== null && !pieces.find((p) => p.id === selectedPieceId)?.snapped
        ? selectedPieceId
        : trayOrder[0];
    if (targetId !== undefined && onUseHint()) {
      snapPieceById(targetId);
    }
  };

  const snappedCount = useMemo(() => pieces.filter((p) => p.snapped).length, [pieces]);

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-gradient-to-b from-[#2E1E04] via-[#1C1304] to-[#0D0A03] text-white select-none">
      <header className="shrink-0 z-30 bg-black/45 backdrop-blur-md border-b border-amber-400/25 px-3 sm:px-6 h-12 sm:h-14 flex items-center justify-between">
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
            <h1 className="text-base font-black leading-tight">Jigsaw Puzzle</h1>
            <p className="text-[11px] text-amber-200/75">
              Stage {level} · {JIGSAW_THEMES[themeIdx].name} ({gridN}x{gridN})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowStages(true)}
            className="min-h-[36px] px-3 rounded-xl bg-amber-400/20 border border-amber-400/35 text-xs font-bold text-amber-200 flex items-center gap-1"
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
          <div className="rounded-2xl bg-black/35 border border-amber-400/25 py-1.5">
            <p className="text-[10px] text-amber-200/70">Placed</p>
            <p className="text-base sm:text-lg font-black tabular-nums text-emerald-300">
              {snappedCount}/{gridN * gridN}
            </p>
          </div>
          <div className="rounded-2xl bg-black/35 border border-amber-400/25 py-1.5">
            <p className="text-[10px] text-amber-200/70">Attempts</p>
            <p className="text-base sm:text-lg font-black tabular-nums">{moves}</p>
          </div>
          <div className="rounded-2xl bg-black/35 border border-amber-400/25 py-1.5">
            <p className="text-[10px] text-amber-200/70">Time</p>
            <p className="text-base sm:text-lg font-black tabular-nums">{seconds}s</p>
          </div>
        </div>

        {/* Jigsaw Assembling Board */}
        <div className="game-stage">
          <div className="fit-square relative rounded-2xl bg-[#161004] border-[3px] border-amber-400/45 overflow-hidden shadow-2xl">
            <svg viewBox="0 0 100 100" className="w-full h-full block">
            {showGhost && (
              <g opacity="0.16">
                <JigsawArtworkLayer themeIdx={themeIdx} />
              </g>
            )}

            {/* Slot Outlines & Snapped Interlocking Pieces */}
            {pieces.map((p) => {
              const pathD = buildPieceSvgPath(p.r, p.c, gridN);
              const clipId = `jig_clip_${gridN}_${p.id}`;
              const isWrong = wrongSlotId === p.id;
              return (
                <g
                  key={p.id}
                  onClick={() => handleBoardSlotClick(p.id)}
                  className={p.snapped ? '' : 'cursor-pointer'}
                >
                  <defs>
                    <clipPath id={clipId}>
                      <path d={pathD} />
                    </clipPath>
                  </defs>

                  {p.snapped ? (
                    <g clipPath={`url(#${clipId})`}>
                      <JigsawArtworkLayer themeIdx={themeIdx} />
                    </g>
                  ) : null}

                  <path
                    d={pathD}
                    fill={isWrong ? 'rgba(244,63,94,0.35)' : p.snapped ? 'transparent' : 'rgba(255,255,255,0.03)'}
                    stroke={p.snapped ? 'rgba(255,255,255,0.32)' : isWrong ? '#F43F5E' : 'rgba(251,191,36,0.45)'}
                    strokeWidth={p.snapped ? 0.55 : 0.7}
                  />
                </g>
              );
            })}
          </svg>

          {paused && (
            <div className="absolute inset-0 bg-black/85 backdrop-blur-xs flex flex-col items-center justify-center gap-3 z-20">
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

        {/* Piece Selection Tray */}
        <div className="w-full max-w-3xl shrink-0 space-y-1">
          <p className="text-center text-[11px] text-amber-100/75">
            Select a piece below, then tap its matching slot above
          </p>
          <div className="w-full flex items-center gap-2 overflow-x-auto py-1.5 px-1">
            {trayOrder.map((pid) => {
              const p = pieces.find((item) => item.id === pid);
              if (!p || p.snapped) return null;
              const cell = 100 / gridN;
              const pad = cell * 0.28;
              const vx = p.c * cell - pad;
              const vy = p.r * cell - pad;
              const vw = cell + pad * 2;
              const pathD = buildPieceSvgPath(p.r, p.c, gridN);
              const isSel = selectedPieceId === pid;
              const clipId = `tray_clip_${gridN}_${pid}`;

              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => {
                    soundEngine.playTap();
                    setSelectedPieceId(pid);
                  }}
                  className={`w-16 h-16 shrink-0 rounded-xl p-1 transition-all ${
                    isSel
                      ? 'bg-amber-400/25 ring-2 ring-amber-300 scale-105'
                      : 'bg-black/35 border border-white/15 hover:border-amber-400/50'
                  }`}
                >
                  <svg viewBox={`${vx} ${vy} ${vw} ${vw}`} className="w-full h-full block drop-shadow">
                    <defs>
                      <clipPath id={clipId}>
                        <path d={pathD} />
                      </clipPath>
                    </defs>
                    <g clipPath={`url(#${clipId})`}>
                      <JigsawArtworkLayer themeIdx={themeIdx} />
                    </g>
                    <path d={pathD} fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="0.9" />
                  </svg>
                </button>
              );
            })}
          </div>
        </div>

        {/* Controls */}
        <div className="w-full max-w-3xl shrink-0 flex items-center gap-2 pb-1">
          <button
            type="button"
            onClick={() => setShowGhost((g) => !g)}
            className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold flex items-center gap-1.5"
          >
            <Eye className="w-4 h-4 text-amber-300" />
            <span>Guide</span>
          </button>
          <button
            type="button"
            onClick={handleHint}
            disabled={won || paused}
            className="flex-1 min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
          >
            <Lightbulb className="w-4 h-4" />
            <span>Snap Hint ({hintsAvailable})</span>
          </button>
          <button
            type="button"
            onClick={() => initStage(level)}
            className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 font-bold text-xs flex items-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset</span>
          </button>
        </div>
      </main>

      {showStages && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#241904] border border-amber-400/35 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-amber-200">Select Jigsaw Stage (1–15)</h2>
              <button
                type="button"
                onClick={() => setShowStages(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 max-h-[60vh] overflow-y-auto pr-1">
              {Array.from({ length: 15 }, (_, i) => i + 1).map((lv) => {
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
                        ? 'bg-amber-400 text-slate-950 border-amber-200'
                        : open
                          ? 'bg-white/10 border-amber-400/25'
                          : 'bg-black/30 border-white/5 text-white/30'
                    }`}
                  >
                    {open ? (
                      <>
                        <span>Stage {lv}</span>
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
          <div className="w-full max-w-sm rounded-3xl bg-[#241904] border border-amber-400/40 p-6 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center animate-pop">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">Puzzle Complete!</h2>
            <p className="text-sm text-amber-100/80 tabular-nums">
              Stage {level} finished in <strong>{moves}</strong> placements · {seconds}s
            </p>
            <div className="space-y-2">
              {level < 15 && (
                <button
                  type="button"
                  onClick={() => setLevel((l) => l + 1)}
                  className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 font-black text-sm"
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
