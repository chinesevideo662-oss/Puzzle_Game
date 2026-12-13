import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronLeft,
  Grid3X3,
  KeyRound,
  Lightbulb,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Star,
  Trophy,
  Undo2,
  X,
} from 'lucide-react';
import {
  findFreeKeyHint,
  FREE_KEY_BOARD_SIZE,
  FREE_KEY_LEVELS,
  getSlideBounds,
  isKeyEscaped,
  KEY_EXIT_ROW,
  KeyBlock,
} from '../utils/freeKeyLevels';
import { soundEngine } from '../utils/sound';

interface FreeKeyGameProps {
  unlockedLevel: number;
  completedLevels: Record<number, number>;
  hintsAvailable: number;
  onBack: () => void;
  onUseHint: () => boolean;
  onRequestHintAd: () => void;
  onCompleteLevel: (level: number, moves: number, durationSec: number) => void;
}

export const FreeKeyGame: React.FC<FreeKeyGameProps> = ({
  unlockedLevel,
  completedLevels,
  hintsAvailable,
  onBack,
  onUseHint,
  onRequestHintAd,
  onCompleteLevel,
}) => {
  const [levelNum, setLevelNum] = useState(unlockedLevel);
  const levelObj = useMemo(
    () => FREE_KEY_LEVELS.find((l) => l.level === levelNum) || FREE_KEY_LEVELS[0],
    [levelNum]
  );

  const [blocks, setBlocks] = useState<KeyBlock[]>(() => levelObj.blocks.map((b) => ({ ...b })));
  const [history, setHistory] = useState<KeyBlock[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(levelObj.blocks[0]?.id || null);
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hintMove, setHintMove] = useState<{ blockId: string; toPos: number } | null>(null);
  const [won, setWon] = useState(false);
  const [keyExitedVisual, setKeyExitedVisual] = useState(false);
  const [showLevelGrid, setShowLevelGrid] = useState(false);

  const boardRef = useRef<HTMLDivElement | null>(null);
  const blocksRef = useRef<KeyBlock[]>(blocks);
  blocksRef.current = blocks;

  const stateMetaRef = useRef({ levelNum, moves, seconds, won, paused });
  stateMetaRef.current = { levelNum, moves, seconds, won, paused };

  const dragInfoRef = useRef<{
    blockId: string;
    startClient: number;
    startPos: number;
    snapshot: KeyBlock[];
    bounds: { min: number; max: number };
    orientation: 'H' | 'V';
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const initial = levelObj.blocks.map((b) => ({ ...b }));
    blocksRef.current = initial;
    setBlocks(initial);
    setHistory([]);
    setSelectedId(initial[0]?.id || null);
    setMoves(0);
    setSeconds(0);
    setPaused(false);
    setHintMove(null);
    setWon(false);
    setKeyExitedVisual(false);
  }, [levelObj]);

  useEffect(() => {
    if (won || paused) return;
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [won, paused]);

  const triggerWin = useCallback(
    (finalMoves: number) => {
      const { levelNum: lvl, seconds: secs, won: alreadyWon } = stateMetaRef.current;
      if (alreadyWon) return;
      setKeyExitedVisual(true);
      soundEngine.playVictory();
      window.setTimeout(() => {
        setWon(true);
        onCompleteLevel(lvl, finalMoves, secs);
      }, 360);
    },
    [onCompleteLevel]
  );

  const commitMove = useCallback(
    (blockId: string, toPos: number) => {
      const { moves: curMoves, won: isWon, paused: isPaused } = stateMetaRef.current;
      if (isWon || isPaused) return;
      const base = blocksRef.current;
      const target = base.find((b) => b.id === blockId);
      if (!target) return;
      const currentPos = target.orientation === 'H' ? target.col : target.row;
      const bounds = getSlideBounds(base, blockId);
      const clamped = Math.max(bounds.min, Math.min(bounds.max, toPos));
      if (clamped === currentPos) return;

      soundEngine.playTap();
      setHistory((prev) => [...prev, base.map((b) => ({ ...b }))]);
      const nextBlocks = base.map((b) =>
        b.id === blockId
          ? {
              ...b,
              col: b.orientation === 'H' ? clamped : b.col,
              row: b.orientation === 'V' ? clamped : b.row,
            }
          : b
      );
      blocksRef.current = nextBlocks;
      setBlocks(nextBlocks);
      const nextMoves = curMoves + 1;
      setMoves(nextMoves);
      setHintMove(null);

      if (isKeyEscaped(nextBlocks)) {
        triggerWin(nextMoves);
      }
    },
    [triggerWin]
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const info = dragInfoRef.current;
      if (!info || !boardRef.current || stateMetaRef.current.paused || stateMetaRef.current.won) return;
      const cellPx = boardRef.current.getBoundingClientRect().width / FREE_KEY_BOARD_SIZE;
      const deltaPx = (info.orientation === 'H' ? e.clientX : e.clientY) - info.startClient;
      const deltaCells = Math.round(deltaPx / cellPx);
      const nextPos = Math.max(info.bounds.min, Math.min(info.bounds.max, info.startPos + deltaCells));

      if (nextPos !== info.startPos) info.moved = true;

      const updated = info.snapshot.map((b) =>
        b.id === info.blockId
          ? {
              ...b,
              col: b.orientation === 'H' ? nextPos : b.col,
              row: b.orientation === 'V' ? nextPos : b.row,
            }
          : b
      );
      blocksRef.current = updated;
      setBlocks(updated);
    };

    const onPointerUp = () => {
      const info = dragInfoRef.current;
      if (!info) return;
      dragInfoRef.current = null;

      const currentBlocks = blocksRef.current;
      const curTarget = currentBlocks.find((b) => b.id === info.blockId);
      const endPos = curTarget ? (info.orientation === 'H' ? curTarget.col : curTarget.row) : info.startPos;

      if (endPos !== info.startPos) {
        soundEngine.playTap();
        setHistory((prev) => [...prev, info.snapshot]);
        const nextMoves = stateMetaRef.current.moves + 1;
        setMoves(nextMoves);
        setHintMove(null);

        if (isKeyEscaped(currentBlocks)) {
          triggerWin(nextMoves);
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [triggerWin]);

  const handleUndo = () => {
    if (history.length === 0 || won || paused) return;
    soundEngine.playTap();
    const prev = history[history.length - 1];
    blocksRef.current = prev;
    setBlocks(prev);
    setHistory((h) => h.slice(0, -1));
    setMoves((m) => Math.max(0, m - 1));
    setHintMove(null);
  };

  const handleReset = () => {
    soundEngine.playTap();
    const fresh = levelObj.blocks.map((b) => ({ ...b }));
    blocksRef.current = fresh;
    setBlocks(fresh);
    setHistory([]);
    setMoves(0);
    setSeconds(0);
    setPaused(false);
    setHintMove(null);
    setWon(false);
    setKeyExitedVisual(false);
  };

  const handleHint = () => {
    if (won || paused) return;
    if (hintsAvailable <= 0) {
      onRequestHintAd();
      return;
    }
    const move = findFreeKeyHint(blocks);
    if (move && onUseHint()) {
      soundEngine.playTap();
      setHintMove(move);
      setSelectedId(move.blockId);
    }
  };

  const selectedBlock = blocks.find((b) => b.id === selectedId) || null;
  const nudgeBlock = (delta: number) => {
    if (!selectedBlock || won || paused) return;
    const cur = selectedBlock.orientation === 'H' ? selectedBlock.col : selectedBlock.row;
    commitMove(selectedBlock.id, cur + delta);
  };

  const maxUnlocked = Math.max(unlockedLevel, Object.keys(completedLevels).length + 1);
  const earnedStars = moves <= levelObj.parMoves + 2 ? 3 : moves <= levelObj.parMoves + 8 ? 2 : 1;

  // Render hint destination ghost outline
  const hintBlockObj = hintMove ? blocks.find((b) => b.id === hintMove.blockId) : null;

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-gradient-to-b from-[#1C120E] via-[#130D0B] to-[#0B090A] text-white select-none">
      <header className="sticky top-0 z-30 bg-[#1B120D]/95 backdrop-blur-md border-b border-amber-500/20 px-3 sm:px-5 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/15"
            aria-label="Back to Home"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-base font-extrabold leading-tight flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-amber-400" />
              <span>Free the Key</span>
            </h1>
            <p className="text-[11px] text-amber-200/70">
              Stage {levelNum} · {levelObj.difficulty}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowLevelGrid(true)}
            className="min-h-[36px] px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-bold text-amber-300 flex items-center gap-1.5"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>Levels</span>
          </button>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/15"
            aria-label={paused ? 'Resume' : 'Pause'}
          >
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 w-full px-3 sm:px-6 py-2 flex flex-col items-center justify-between gap-2">
        {/* Mahogany HUD */}
        <div className="w-full grid grid-cols-3 gap-2 text-center shrink-0">
          <div className="rounded-2xl bg-[#241813] border border-amber-500/20 py-1.5">
            <p className="text-[10px] font-bold uppercase text-amber-200/60">Moves</p>
            <p className="text-lg font-black tabular-nums text-white">{moves}</p>
          </div>
          <div className="rounded-2xl bg-[#241813] border border-amber-500/20 py-1.5">
            <p className="text-[10px] font-bold uppercase text-amber-200/60">Par Target</p>
            <p className="text-lg font-black tabular-nums text-amber-400">{levelObj.parMoves}</p>
          </div>
          <div className="rounded-2xl bg-[#241813] border border-amber-500/20 py-1.5">
            <p className="text-[10px] font-bold uppercase text-amber-200/60">Timer</p>
            <p className="text-lg font-black tabular-nums text-amber-100">{seconds}s</p>
          </div>
        </div>

        {/* 6x6 Lockbox Board */}
        <div className="game-stage pr-5">
          <div className="relative fit-square">
            {/* Brass Keyhole Escape Gate */}
            <div
              className="absolute -right-5 w-5 bg-gradient-to-r from-emerald-500 to-amber-400 rounded-r-xl flex items-center justify-center shadow-[0_0_18px_rgba(245,158,11,0.75)] z-10 border border-amber-200/50"
              style={{
                top: `${(KEY_EXIT_ROW / FREE_KEY_BOARD_SIZE) * 100 + 1.5}%`,
                height: `${(1 / FREE_KEY_BOARD_SIZE) * 100 - 3}%`,
              }}
              title="Key Escape Gate"
            >
              <ArrowRight className="w-3.5 h-3.5 text-slate-950 font-black" />
            </div>

            <div
              ref={boardRef}
              className="relative w-full h-full rounded-2xl bg-[#1A110C] border-[6px] border-[#4A2C1D] shadow-[0_14px_40px_rgba(0,0,0,0.65),inset_0_2px_12px_rgba(0,0,0,0.8)] overflow-hidden select-none touch-none"
            >
            {/* Carved 6x6 Recessed Slots */}
            <div className="absolute inset-0 grid grid-cols-6 grid-rows-6">
              {Array.from({ length: 36 }).map((_, i) => {
                const r = Math.floor(i / 6);
                const isExitTrack = r === KEY_EXIT_ROW;
                return (
                  <div
                    key={i}
                    className={`border border-[#2C1B13]/90 ${
                      isExitTrack ? 'bg-amber-500/[0.04]' : ''
                    }`}
                  />
                );
              })}
            </div>

            {/* Hint Target Ghost Cell */}
            {hintBlockObj && hintMove && (
              <div
                className="absolute p-1 pointer-events-none z-10 animate-pulse"
                style={{
                  left: `${((hintBlockObj.orientation === 'H' ? hintMove.toPos : hintBlockObj.col) / FREE_KEY_BOARD_SIZE) * 100}%`,
                  top: `${((hintBlockObj.orientation === 'V' ? hintMove.toPos : hintBlockObj.row) / FREE_KEY_BOARD_SIZE) * 100}%`,
                  width: `${((hintBlockObj.orientation === 'H' ? hintBlockObj.length : 1) / FREE_KEY_BOARD_SIZE) * 100}%`,
                  height: `${((hintBlockObj.orientation === 'V' ? hintBlockObj.length : 1) / FREE_KEY_BOARD_SIZE) * 100}%`,
                }}
              >
                <div className="w-full h-full rounded-xl border-2 border-dashed border-cyan-300 bg-cyan-400/20" />
              </div>
            )}

            {/* Sliding Blocks */}
            {blocks.map((blk) => {
              const isSelected = selectedId === blk.id;
              const isHint = hintMove?.blockId === blk.id;
              const extraSlideCols = blk.isKey && keyExitedVisual ? 1.5 : 0;
              const leftPct = ((blk.col + extraSlideCols) / FREE_KEY_BOARD_SIZE) * 100;
              const topPct = (blk.row / FREE_KEY_BOARD_SIZE) * 100;
              const widthPct = ((blk.orientation === 'H' ? blk.length : 1) / FREE_KEY_BOARD_SIZE) * 100;
              const heightPct = ((blk.orientation === 'V' ? blk.length : 1) / FREE_KEY_BOARD_SIZE) * 100;

              return (
                <div
                  key={blk.id}
                  onPointerDown={(e) => {
                    if (won || paused) return;
                    e.preventDefault();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore unsupported capture
                    }
                    setSelectedId(blk.id);
                    const snapshot = blocksRef.current.map((b) => ({ ...b }));
                    dragInfoRef.current = {
                      blockId: blk.id,
                      startClient: blk.orientation === 'H' ? e.clientX : e.clientY,
                      startPos: blk.orientation === 'H' ? blk.col : blk.row,
                      snapshot,
                      bounds: getSlideBounds(snapshot, blk.id),
                      orientation: blk.orientation,
                      moved: false,
                    };
                  }}
                  className={`absolute p-[3px] cursor-grab active:cursor-grabbing z-20 ${
                    extraSlideCols > 0 ? 'transition-[left] duration-300 ease-in' : 'transition-[left,top] duration-75 ease-out'
                  }`}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                  }}
                >
                  <div
                    className={`w-full h-full rounded-xl flex items-center justify-center relative overflow-hidden ${
                      isHint
                        ? 'ring-2 ring-cyan-300 animate-pulse'
                        : isSelected
                          ? 'ring-2 ring-white/80'
                          : ''
                    }`}
                    style={{
                      background: blk.isKey
                        ? 'linear-gradient(135deg, #FDE047 0%, #F59E0B 55%, #B45309 100%)'
                        : blk.color,
                      boxShadow:
                        'inset 0 2px 0 rgba(255,255,255,0.42), inset 0 -3px 0 rgba(0,0,0,0.38), 0 4px 10px rgba(0,0,0,0.45)',
                    }}
                  >
                    {blk.isKey ? (
                      <div className="flex items-center gap-1.5 text-slate-950 font-black">
                        <KeyRound className="w-6 h-6 drop-shadow-xs" />
                        <ArrowRight className="w-4 h-4 opacity-75" />
                      </div>
                    ) : (
                      <div
                        className={`rounded-full bg-white/25 ${
                          blk.orientation === 'H' ? 'w-6 h-1.5' : 'w-1.5 h-6'
                        }`}
                      />
                    )}
                  </div>
                </div>
              );
            })}

            {paused && (
              <div className="absolute inset-0 bg-black/85 backdrop-blur-xs z-30 flex flex-col items-center justify-center gap-3">
                <p className="text-xl font-black">Paused</p>
                <button
                  type="button"
                  onClick={() => setPaused(false)}
                  className="px-6 min-h-[44px] rounded-xl bg-amber-500 text-slate-950 font-black text-sm"
                >
                  Resume
                </button>
              </div>
            )}
            </div>
          </div>
        </div>

        {/* Nudge Accessibility Controls + Primary Toolbar */}
        <div className="w-full max-w-2xl space-y-2 shrink-0">
          {selectedBlock && (
            <div className="flex items-center justify-center gap-2.5">
              {selectedBlock.orientation === 'H' ? (
                <>
                  <button
                    type="button"
                    onClick={() => nudgeBlock(-1)}
                    className="min-h-[42px] px-5 rounded-xl bg-[#2A1B15] hover:bg-[#3A261E] border border-amber-500/20 text-xs font-bold flex items-center gap-1"
                  >
                    <ArrowLeft className="w-4 h-4 text-amber-400" />
                    <span>Left</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeBlock(1)}
                    className="min-h-[42px] px-5 rounded-xl bg-[#2A1B15] hover:bg-[#3A261E] border border-amber-500/20 text-xs font-bold flex items-center gap-1"
                  >
                    <span>Right</span>
                    <ArrowRight className="w-4 h-4 text-amber-400" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => nudgeBlock(-1)}
                    className="min-h-[42px] px-5 rounded-xl bg-[#2A1B15] hover:bg-[#3A261E] border border-amber-500/20 text-xs font-bold flex items-center gap-1"
                  >
                    <ArrowUp className="w-4 h-4 text-amber-400" />
                    <span>Up</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeBlock(1)}
                    className="min-h-[42px] px-5 rounded-xl bg-[#2A1B15] hover:bg-[#3A261E] border border-amber-500/20 text-xs font-bold flex items-center gap-1"
                  >
                    <span>Down</span>
                    <ArrowDown className="w-4 h-4 text-amber-400" />
                  </button>
                </>
              )}
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0 || won || paused}
              className="flex-1 min-h-[44px] rounded-xl bg-[#241813] border border-amber-500/20 disabled:opacity-40 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Undo2 className="w-4 h-4" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={handleHint}
              disabled={won || paused}
              className="flex-1 min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-md"
            >
              <Lightbulb className="w-4 h-4" />
              <span>Hint ({hintsAvailable})</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="flex-1 min-h-[44px] rounded-xl bg-[#241813] border border-amber-500/20 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </main>

      {/* Level Selector Grid Modal (Stages 1–20) */}
      {showLevelGrid && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#1F1410] border border-amber-500/30 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-amber-200">Select Lock Stage (1–20)</h2>
              <button
                type="button"
                onClick={() => setShowLevelGrid(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2 max-h-[60vh] overflow-y-auto pr-1">
              {FREE_KEY_LEVELS.map((l) => {
                const unlocked = l.level <= maxUnlocked;
                const stars = completedLevels[l.level] || 0;
                const active = l.level === levelNum;
                return (
                  <button
                    key={l.level}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => {
                      soundEngine.playTap();
                      setLevelNum(l.level);
                      setShowLevelGrid(false);
                    }}
                    className={`rounded-2xl py-2.5 px-1 border flex flex-col items-center gap-1 transition-all ${
                      active
                        ? 'bg-amber-500 text-slate-950 border-amber-300 font-black'
                        : unlocked
                          ? 'bg-[#2B1D17] hover:bg-[#3A271F] border-amber-500/25 text-white'
                          : 'bg-black/30 border-white/5 text-white/30'
                    }`}
                  >
                    {unlocked ? (
                      <>
                        <span className="text-sm font-black">{l.level}</span>
                        <div className="flex gap-0.5">
                          {[1, 2, 3].map((s) => (
                            <Star
                              key={s}
                              className={`w-2.5 h-2.5 ${
                                s <= stars
                                  ? active
                                    ? 'text-slate-950 fill-slate-950'
                                    : 'text-amber-400 fill-amber-400'
                                  : 'opacity-25'
                              }`}
                            />
                          ))}
                        </div>
                      </>
                    ) : (
                      <Lock className="w-4 h-4 my-1" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Win Modal */}
      {won && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#211510] border border-amber-400/40 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center animate-pop">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black text-amber-100">Key Freed!</h2>
            <div className="flex justify-center gap-2">
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`w-7 h-7 ${
                    s <= earnedStars ? 'text-amber-400 fill-amber-400' : 'text-white/20'
                  }`}
                />
              ))}
            </div>
            <p className="text-sm text-amber-100/80 tabular-nums">
              Stage {levelNum} cleared in <strong>{moves}</strong> moves (Par {levelObj.parMoves}) · {seconds}s
            </p>
            <div className="space-y-2">
              {levelNum < FREE_KEY_LEVELS.length ? (
                <button
                  type="button"
                  onClick={() => setLevelNum((l) => l + 1)}
                  className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-sm shadow-lg"
                >
                  Next Level ({levelNum + 1})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleReset}
                  className="w-full min-h-[48px] rounded-2xl bg-emerald-400 text-slate-950 font-black text-sm"
                >
                  All 20 Mastered! Replay
                </button>
              )}
              <button
                type="button"
                onClick={handleReset}
                className="w-full min-h-[42px] rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold"
              >
                Replay Stage
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
