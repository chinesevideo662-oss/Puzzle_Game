import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Crown, Lightbulb, Pause, Play, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import {
  BlockShape,
  canPlaceShape,
  createEmptyGrid,
  createTutorialBoardAndTray,
  findBestBlockyHint,
  generateBlockTray,
  hasAnyValidMove,
  placeShapeAndClear,
  previewPlacementClear,
} from '../utils/blockyEngine';
import { soundEngine } from '../utils/sound';

interface BlockyBlastGameProps {
  bestScore: number;
  hintsAvailable: number;
  onBack: () => void;
  onUseHint: () => boolean;
  onRequestHintAd: () => void;
  onScoreUpdate: (score: number, isGameOver: boolean) => void;
}

const FINGER_LIFT_PX = 56;

const glossyStyle = (color: string, extra?: React.CSSProperties): React.CSSProperties => ({
  backgroundColor: color,
  boxShadow:
    'inset 0 2px 0 rgba(255,255,255,0.45), inset 2px 0 0 rgba(255,255,255,0.22), inset 0 -3px 0 rgba(0,0,0,0.32), inset -2px 0 0 rgba(0,0,0,0.2)',
  ...extra,
});

export const BlockyBlastGame: React.FC<BlockyBlastGameProps> = ({
  bestScore,
  hintsAvailable,
  onBack,
  onUseHint,
  onRequestHintAd,
  onScoreUpdate,
}) => {
  const [boardSize, setBoardSize] = useState<8 | 10>(8);
  const [tutorialActive, setTutorialActive] = useState<boolean>(() => {
    try {
      return localStorage.getItem('puzzles_blocky_tut_done') !== '1';
    } catch {
      return true;
    }
  });

  const [grid, setGrid] = useState<(string | null)[][]>(() =>
    tutorialActive ? createTutorialBoardAndTray().grid : createEmptyGrid(8)
  );
  const [tray, setTray] = useState<(BlockShape | null)[]>(() =>
    tutorialActive ? createTutorialBoardAndTray().tray : generateBlockTray()
  );

  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [hoverCell, setHoverCell] = useState<[number, number] | null>(null);
  const [dragState, setDragState] = useState<{
    idx: number;
    clientX: number;
    clientY: number;
  } | null>(null);

  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [paused, setPaused] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [clearingFlash, setClearingFlash] = useState<Set<string>>(new Set());
  const [hintTarget, setHintTarget] = useState<{ trayIdx: number; r: number; c: number } | null>(null);
  const [comboBanner, setComboBanner] = useState<string | null>(null);

  const boardRef = useRef<HTMLDivElement | null>(null);

  // Refs synced so global pointer handlers always read latest state without rebinding listeners
  const stateRef = useRef({
    grid,
    tray,
    score,
    combo,
    paused,
    gameOver,
    boardSize,
    tutorialActive,
  });
  stateRef.current = { grid, tray, score, combo, paused, gameOver, boardSize, tutorialActive };

  const dragMetaRef = useRef<{
    idx: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  const localBest = Math.max(bestScore, score);

  const startFreshGame = useCallback(
    (size: 8 | 10, withTutorial = false) => {
      soundEngine.playTap();
      if (withTutorial && size === 8) {
        const tut = createTutorialBoardAndTray();
        setGrid(tut.grid);
        setTray(tut.tray);
        setTutorialActive(true);
      } else {
        const empty = createEmptyGrid(size);
        setGrid(empty);
        setTray(generateBlockTray(empty));
        setTutorialActive(false);
      }
      setSelectedIdx(null);
      setHoverCell(null);
      setDragState(null);
      setScore(0);
      setCombo(0);
      setPaused(false);
      setGameOver(false);
      setHintTarget(null);
      setComboBanner(null);
    },
    []
  );

  const skipTutorial = () => {
    soundEngine.playTap();
    try {
      localStorage.setItem('puzzles_blocky_tut_done', '1');
    } catch {
      // ignore
    }
    startFreshGame(boardSize, false);
  };

  const commitPlacement = useCallback(
    (trayIdx: number, anchorR: number, anchorC: number) => {
      const s = stateRef.current;
      if (s.paused || s.gameOver) return;
      const shape = s.tray[trayIdx];
      if (!shape) return;

      const result = placeShapeAndClear(s.grid, shape, anchorR, anchorC, s.combo);
      if (!result) {
        soundEngine.playError();
        return;
      }

      if (s.tutorialActive) {
        try {
          localStorage.setItem('puzzles_blocky_tut_done', '1');
        } catch {
          // ignore
        }
        setTutorialActive(false);
      }

      const nextScore = s.score + result.pointsEarned;
      setScore(nextScore);
      setCombo(result.nextCombo);
      setHintTarget(null);
      setSelectedIdx(null);
      setHoverCell(null);

      if (result.linesCleared > 0) {
        soundEngine.playPop(result.nextCombo);
        const flashKeys = new Set(result.clearedCells.map(([r, c]) => `${r},${c}`));
        setClearingFlash(flashKeys);
        setComboBanner(
          result.linesCleared >= 3
            ? `UNBELIEVABLE! ${result.linesCleared}x BLAST! +${result.pointsEarned}`
            : result.linesCleared === 2
              ? `DOUBLE CLEAR! +${result.pointsEarned}`
              : result.nextCombo > 1
                ? `COMBO x${result.nextCombo}! +${result.pointsEarned}`
                : `NICE! +${result.pointsEarned}`
        );
        window.setTimeout(() => setClearingFlash(new Set()), 280);
        window.setTimeout(() => setComboBanner(null), 1300);
      } else {
        soundEngine.playTap();
      }

      setGrid(result.nextGrid);

      const updatedTray = s.tray.map((item, i) => (i === trayIdx ? null : item));
      const finalTray = updatedTray.every((item) => item === null)
        ? generateBlockTray(result.nextGrid)
        : updatedTray;
      setTray(finalTray);

      if (!hasAnyValidMove(result.nextGrid, finalTray)) {
        soundEngine.playError();
        setGameOver(true);
        onScoreUpdate(nextScore, true);
      } else {
        onScoreUpdate(nextScore, false);
      }
    },
    [onScoreUpdate]
  );

  // Convert floating piece center point (with upward finger-lift) to top-left [anchorR, anchorC]
  const getAnchorFromPointer = useCallback(
    (clientX: number, clientY: number, shape: BlockShape, applyLift: boolean): [number, number] | null => {
      const el = boardRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const size = stateRef.current.boardSize;
      const cellPx = rect.width / size;

      const liftedY = applyLift ? clientY - FINGER_LIFT_PX : clientY;
      const maxR = Math.max(...shape.cells.map(([r]) => r)) + 1;
      const maxC = Math.max(...shape.cells.map(([, c]) => c)) + 1;

      const topLeftX = clientX - (maxC * cellPx) / 2;
      const topLeftY = liftedY - (maxR * cellPx) / 2;

      const c = Math.round((topLeftX - rect.left) / cellPx);
      const r = Math.round((topLeftY - rect.top) / cellPx);

      // Snap only if within generous board margin
      if (r < -1 || r >= size + 1 || c < -1 || c >= size + 1) return null;
      return [r, c];
    },
    []
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta) return;
      if (!meta.moved && Math.hypot(e.clientX - meta.startX, e.clientY - meta.startY) > 6) {
        meta.moved = true;
      }
      setDragState({ idx: meta.idx, clientX: e.clientX, clientY: e.clientY });
      const shape = stateRef.current.tray[meta.idx];
      if (shape) {
        const anchor = getAnchorFromPointer(e.clientX, e.clientY, shape, true);
        setHoverCell(anchor);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const meta = dragMetaRef.current;
      if (!meta) return;
      dragMetaRef.current = null;
      setDragState(null);

      const shape = stateRef.current.tray[meta.idx];
      if (meta.moved && shape) {
        const anchor = getAnchorFromPointer(e.clientX, e.clientY, shape, true);
        if (anchor && canPlaceShape(stateRef.current.grid, shape, anchor[0], anchor[1])) {
          commitPlacement(meta.idx, anchor[0], anchor[1]);
        } else {
          setHoverCell(null);
        }
      } else {
        // Pure tap selects/deselects the piece for tap-to-place accessibility
        setSelectedIdx((prev) => (prev === meta.idx ? null : meta.idx));
        setHoverCell(null);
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
  }, [commitPlacement, getAnchorFromPointer]);

  const handleHint = () => {
    if (paused || gameOver) return;
    if (hintsAvailable <= 0) {
      onRequestHintAd();
      return;
    }
    const best = findBestBlockyHint(grid, tray);
    if (best && onUseHint()) {
      soundEngine.playTap();
      setHintTarget(best);
      setSelectedIdx(best.trayIdx);
    }
  };

  const activeDragShape = dragState ? tray[dragState.idx] : null;
  const previewShape = activeDragShape || (selectedIdx !== null ? tray[selectedIdx] : null);
  const previewValid =
    previewShape && hoverCell ? canPlaceShape(grid, previewShape, hoverCell[0], hoverCell[1]) : false;

  const previewSet = new Set<string>();
  const predictedClearSet =
    previewShape && hoverCell && previewValid
      ? previewPlacementClear(grid, previewShape, hoverCell[0], hoverCell[1])
      : new Set<string>();

  if (previewShape && hoverCell && previewValid) {
    for (const [dr, dc] of previewShape.cells) {
      previewSet.add(`${hoverCell[0] + dr},${hoverCell[1] + dc}`);
    }
  }

  const hintSet = new Set<string>();
  if (hintTarget) {
    const hs = tray[hintTarget.trayIdx];
    if (hs) {
      for (const [dr, dc] of hs.cells) {
        hintSet.add(`${hintTarget.r + dr},${hintTarget.c + dc}`);
      }
    }
  } else if (tutorialActive && boardSize === 8) {
    // Highlight the classic Poki row-3 tutorial placement
    for (let c = 2; c <= 5; c++) hintSet.add(`3,${c}`);
  }

  // Compute drag tile pixel size dynamically from board width
  const boardCellPx = boardRef.current ? boardRef.current.getBoundingClientRect().width / boardSize : 38;

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-gradient-to-b from-[#172B60] via-[#1C3678] to-[#13234E] text-white select-none">
      {/* Top Poki Navy Header Strip */}
      <header className="sticky top-0 z-30 bg-[#12224B]/95 backdrop-blur-md border-b border-blue-400/20 px-3 sm:px-5 h-14 flex items-center justify-between">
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
            <h1 className="text-sm sm:text-base font-black tracking-tight">Blocky Blast</h1>
          </div>
        </div>

        {/* 8x8 / 10x10 Grid Size Switcher */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0D1938] border border-blue-400/20">
          {([8, 10] as const).map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => {
                if (sz !== boardSize) {
                  setBoardSize(sz);
                  startFreshGame(sz, false);
                }
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all ${
                boardSize === sz ? 'bg-blue-500 text-white shadow' : 'text-blue-200/70 hover:text-white'
              }`}
            >
              {sz}x{sz}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
            aria-label={paused ? 'Resume' : 'Pause'}
          >
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => startFreshGame(boardSize, false)}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
            aria-label="Restart"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 w-full px-3 sm:px-6 py-2 flex flex-col items-center justify-between gap-2">
        {/* Top Prompt / Score Strip */}
        {tutorialActive && boardSize === 8 ? (
          <div className="w-full text-center py-1">
            <p className="text-lg font-black italic tracking-tight text-white drop-shadow">
              Place the blocks!
            </p>
            <p className="text-[11px] text-blue-200/80">
              Drag the blue bar into row 4 to clear 4 columns at once
            </p>
          </div>
        ) : (
          <div className="w-full flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 rounded-2xl bg-[#101C3F]/85 border border-amber-400/30 px-3.5 py-1.5">
              <Crown className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <p className="text-[10px] font-bold uppercase text-blue-200/70 leading-none">Best</p>
                <p className="text-lg font-black tabular-nums text-amber-300 leading-tight">{localBest}</p>
              </div>
            </div>

            <div className="flex-1 text-center">
              {comboBanner ? (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black animate-pop shadow-lg">
                  <Sparkles className="w-3.5 h-3.5" />
                  {comboBanner}
                </span>
              ) : (
                <p className="text-3xl font-black tabular-nums tracking-tight text-white drop-shadow">
                  {score}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={handleHint}
              disabled={paused || gameOver}
              className="min-h-[42px] px-3 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 font-black text-xs flex items-center gap-1 shadow-md active:scale-95 transition-transform"
              aria-label="Use Hint"
            >
              <Lightbulb className="w-4 h-4" />
              <span>{hintsAvailable}</span>
            </button>
          </div>
        )}

        {/* Royal Dark Indigo Board */}
        <div className="game-stage">
          <div
            ref={boardRef}
            className="relative fit-square rounded-2xl bg-[#111933] border-[3px] border-[#2C4484] shadow-[0_14px_40px_rgba(0,0,0,0.45)] p-2 grid gap-[3px] touch-none"
            style={{
              gridTemplateColumns: `repeat(${boardSize}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${boardSize}, minmax(0, 1fr))`,
            }}
          >
          {grid.map((row, r) =>
            row.map((cellColor, c) => {
              const key = `${r},${c}`;
              const isPreview = previewSet.has(key);
              const willClear = predictedClearSet.has(key);
              const isHint = hintSet.has(key);
              const isFlashing = clearingFlash.has(key);

              return (
                <button
                  key={key}
                  type="button"
                  onMouseEnter={() => {
                    if (selectedIdx !== null && !dragState) setHoverCell([r, c]);
                  }}
                  onClick={() => {
                    if (selectedIdx !== null && !dragState) {
                      commitPlacement(selectedIdx, r, c);
                    }
                  }}
                  className={`rounded-[5px] transition-all duration-100 ${
                    isFlashing
                      ? 'bg-white scale-110 brightness-150'
                      : willClear && cellColor
                        ? 'ring-2 ring-amber-300 brightness-125 animate-pulse'
                        : isPreview && previewShape
                          ? 'opacity-90 scale-[0.96] ring-2 ring-white/80'
                          : isHint && !cellColor
                            ? 'bg-blue-400/25 ring-1 ring-blue-300/70 animate-pulse'
                            : !cellColor
                              ? 'bg-[#1D284C] shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)]'
                              : ''
                  }`}
                  style={
                    isFlashing
                      ? undefined
                      : isPreview && previewShape
                        ? glossyStyle(previewShape.color)
                        : cellColor
                          ? glossyStyle(cellColor)
                          : undefined
                  }
                  aria-label={`Cell ${r + 1},${c + 1}`}
                />
              );
            })
          )}

          {paused && (
            <div className="absolute inset-0 rounded-2xl bg-[#0B1228]/90 backdrop-blur-xs flex flex-col items-center justify-center gap-3 z-20">
              <p className="text-xl font-black">Game Paused</p>
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="px-7 min-h-[44px] rounded-xl bg-blue-500 hover:bg-blue-400 text-white font-bold text-sm"
              >
                Resume
              </button>
            </div>
          )}
          </div>
        </div>

        {/* Bottom 3-Piece Tray (plus Skip >> button during Tutorial) */}
        <div className="w-full max-w-3xl relative pt-1 pb-1 shrink-0">
          <div className="grid grid-cols-3 gap-2.5">
            {tray.map((shape, idx) => {
              if (!shape) {
                return <div key={idx} className="h-24 rounded-2xl" />;
              }
              const maxR = Math.max(...shape.cells.map(([r]) => r)) + 1;
              const maxC = Math.max(...shape.cells.map(([, c]) => c)) + 1;
              const isSel = selectedIdx === idx;
              const isDraggingThis = dragState?.idx === idx;
              const tileSize = Math.max(12, Math.min(20, Math.floor(66 / Math.max(maxR, maxC))));

              return (
                <div
                  key={shape.id}
                  onPointerDown={(e) => {
                    if (paused || gameOver) return;
                    e.preventDefault();
                    dragMetaRef.current = {
                      idx,
                      startX: e.clientX,
                      startY: e.clientY,
                      moved: false,
                    };
                    setDragState({ idx, clientX: e.clientX, clientY: e.clientY });
                  }}
                  className={`h-24 rounded-2xl flex items-center justify-center cursor-grab active:cursor-grabbing touch-none transition-all ${
                    isDraggingThis
                      ? 'opacity-25 scale-90'
                      : isSel
                        ? 'bg-blue-500/20 border-2 border-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.3)]'
                        : 'bg-[#121D3D]/60 border border-blue-400/15 hover:border-blue-400/40'
                  }`}
                >
                  <div
                    className="grid gap-[2px] pointer-events-none"
                    style={{
                      gridTemplateRows: `repeat(${maxR}, ${tileSize}px)`,
                      gridTemplateColumns: `repeat(${maxC}, ${tileSize}px)`,
                    }}
                  >
                    {Array.from({ length: maxR }).map((_, rr) =>
                      Array.from({ length: maxC }).map((__, cc) => {
                        const filled = shape.cells.some(([sr, sc]) => sr === rr && sc === cc);
                        return (
                          <div
                            key={`${rr}-${cc}`}
                            className={`rounded-[3px] ${filled ? '' : 'opacity-0'}`}
                            style={filled ? glossyStyle(shape.color) : undefined}
                          />
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {tutorialActive && boardSize === 8 && (
            <button
              type="button"
              onClick={skipTutorial}
              className="mt-2 ml-1 text-xs font-extrabold italic text-white/85 hover:text-white underline underline-offset-4"
            >
              Skip &gt;&gt;
            </button>
          )}
        </div>
      </main>

      {/* Floating Lifted Drag Ghost (positioned 56px above finger so mobile thumbs never block drop cells) */}
      {dragState && activeDragShape && dragMetaRef.current?.moved && (
        <div
          className="fixed z-50 pointer-events-none"
          style={{
            left: dragState.clientX,
            top: dragState.clientY - FINGER_LIFT_PX,
            transform: 'translate(-50%, -50%) scale(0.95)',
          }}
        >
          {(() => {
            const maxR = Math.max(...activeDragShape.cells.map(([r]) => r)) + 1;
            const maxC = Math.max(...activeDragShape.cells.map(([, c]) => c)) + 1;
            return (
              <div
                className="grid gap-[2px] drop-shadow-[0_12px_20px_rgba(0,0,0,0.55)]"
                style={{
                  gridTemplateRows: `repeat(${maxR}, ${boardCellPx - 2}px)`,
                  gridTemplateColumns: `repeat(${maxC}, ${boardCellPx - 2}px)`,
                }}
              >
                {Array.from({ length: maxR }).map((_, rr) =>
                  Array.from({ length: maxC }).map((__, cc) => {
                    const filled = activeDragShape.cells.some(([sr, sc]) => sr === rr && sc === cc);
                    return (
                      <div
                        key={`${rr}-${cc}`}
                        className={`rounded-[5px] ${filled ? '' : 'opacity-0'}`}
                        style={filled ? glossyStyle(activeDragShape.color) : undefined}
                      />
                    );
                  })
                )}
              </div>
            );
          })()}
        </div>
      )}

      {gameOver && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#091024]/85 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#13224A] border border-blue-400/30 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center animate-pop">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">No More Moves!</h2>
            <p className="text-sm text-blue-100 tabular-nums">
              Score: <strong className="text-white text-base">{score}</strong> · Best:{' '}
              <strong className="text-amber-300 text-base">{localBest}</strong>
            </p>
            <button
              type="button"
              onClick={() => startFreshGame(boardSize, false)}
              className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-sm shadow-lg"
            >
              Play Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
