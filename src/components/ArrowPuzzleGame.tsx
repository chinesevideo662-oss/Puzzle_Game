import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  Clock,
  Grid3X3,
  HeartCrack,
  Lightbulb,
  RotateCcw,
  Settings,
  Star,
  Trophy,
} from 'lucide-react';
import { ArrowPiece, PlayerProgress } from '../types/game';
import {
  canArrowEscape,
  dirDelta,
  findHintArrow,
  generatePuzzleLevel,
  TOTAL_ARROW_LEVELS,
} from '../utils/arrowGenerator';
import { soundEngine } from '../utils/sound';
import { HeartsDisplay } from './HeartsDisplay';

interface ArrowPuzzleGameProps {
  level: number;
  progress: PlayerProgress;
  onCompleteLevel: (level: number, stars: number) => void;
  onDeductHeart: () => number;
  onSelectLevel: (level: number) => void;
  onOpenLevelGrid: () => void;
  onBackHome: () => void;
  onOpenSettings: () => void;
  onRequestHeartAd: () => void;
  onRequestHintAd: () => void;
  onConsumeHint: () => void;
  onWaitHeartRefill: () => void;
}

const CELL_SIZE = 38;
const PADDING = 16;

export const ArrowPuzzleGame: React.FC<ArrowPuzzleGameProps> = ({
  level,
  progress,
  onCompleteLevel,
  onDeductHeart,
  onSelectLevel,
  onOpenLevelGrid,
  onBackHome,
  onOpenSettings,
  onRequestHeartAd,
  onRequestHintAd,
  onConsumeHint,
  onWaitHeartRefill,
}) => {
  const levelData = useMemo(() => generatePuzzleLevel(level), [level]);

  const [arrows, setArrows] = useState<ArrowPiece[]>(() =>
    levelData.arrows.map((a) => ({ ...a, removed: false }))
  );
  const [exitingId, setExitingId] = useState<string | null>(null);
  const [errorId, setErrorId] = useState<string | null>(null);
  const [hintArrowId, setHintArrowId] = useState<string | null>(null);
  const [mistakesInLevel, setMistakesInLevel] = useState(0);
  const [isVictory, setIsVictory] = useState(false);
  const [boardShake, setBoardShake] = useState(false);

  useEffect(() => {
    setArrows(levelData.arrows.map((a) => ({ ...a, removed: false })));
    setExitingId(null);
    setErrorId(null);
    setHintArrowId(null);
    setMistakesInLevel(0);
    setIsVictory(false);
    setBoardShake(false);
  }, [levelData]);

  const remainingArrows = useMemo(() => arrows.filter((a) => !a.removed).length, [arrows]);
  const outOfHearts = progress.hearts <= 0 && !isVictory;

  const handleRestartLevel = () => {
    soundEngine.playTap();
    setArrows(levelData.arrows.map((a) => ({ ...a, removed: false })));
    setExitingId(null);
    setErrorId(null);
    setHintArrowId(null);
    setMistakesInLevel(0);
    setIsVictory(false);
  };

  const handleArrowTap = (arrow: ArrowPiece) => {
    if (outOfHearts || isVictory || exitingId === arrow.id || arrow.removed) return;

    const free = canArrowEscape(arrow, arrows, levelData.cols, levelData.rows);
    if (free) {
      soundEngine.playArrowSlide();
      setHintArrowId(null);
      setExitingId(arrow.id);

      window.setTimeout(() => {
        setArrows((prev) => {
          const next = prev.map((a) => (a.id === arrow.id ? { ...a, removed: true } : a));
          const left = next.filter((a) => !a.removed).length;
          if (left === 0) {
            const stars = mistakesInLevel === 0 ? 3 : mistakesInLevel === 1 ? 2 : 1;
            soundEngine.playVictory();
            setIsVictory(true);
            onCompleteLevel(level, stars);
          }
          return next;
        });
        setExitingId(null);
      }, 210);
    } else {
      soundEngine.playError();
      setErrorId(arrow.id);
      setBoardShake(true);
      setMistakesInLevel((m) => m + 1);
      onDeductHeart();

      window.setTimeout(() => {
        setErrorId(null);
        setBoardShake(false);
      }, 340);
    }
  };

  const handleUseHint = () => {
    if (outOfHearts || isVictory) return;
    if (progress.puzzleHints <= 0) {
      onRequestHintAd();
      return;
    }
    const target = findHintArrow(arrows, levelData.cols, levelData.rows);
    if (target) {
      soundEngine.playTap();
      onConsumeHint();
      setHintArrowId(target.id);
    }
  };

  const svgWidth = levelData.cols * CELL_SIZE + PADDING * 2;
  const svgHeight = levelData.rows * CELL_SIZE + PADDING * 2;

  const cellCenter = (x: number, y: number) => ({
    cx: PADDING + x * CELL_SIZE + CELL_SIZE / 2,
    cy: PADDING + y * CELL_SIZE + CELL_SIZE / 2,
  });

  const earnedStars = mistakesInLevel === 0 ? 3 : mistakesInLevel === 1 ? 2 : 1;

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-100 dark:border-slate-800 px-3 sm:px-6 h-14 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={onOpenLevelGrid}
          className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Back to Level Selection"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>

        <div className="text-center">
          <h1 className="text-base font-bold leading-tight tabular-nums">
            Level {level} / {TOTAL_ARROW_LEVELS}
          </h1>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {levelData.shapeLabel}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Open Settings"
        >
          <Settings className="w-5 h-5" />
        </button>
      </header>

      <div className="w-full px-3 sm:px-6 pt-2 pb-1 flex items-center justify-between shrink-0">
        <div className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 text-xs font-bold tabular-nums">
          Arrows: {remainingArrows}
        </div>

        <HeartsDisplay
          hearts={progress.hearts}
          maxStartingHearts={progress.maxStartingHearts}
          onAddHeartClick={onRequestHeartAd}
        />

        <div className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 text-xs font-semibold">
          {levelData.difficulty}
        </div>
      </div>

      {/* Full-Screen Puzzle Board */}
      <main className="flex-1 min-h-0 flex flex-col items-center justify-between px-3 sm:px-6 py-2">
        <div className="game-stage">
          <div
            className={`fit-square flex items-center justify-center rounded-3xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-2 ${
              boardShake ? 'animate-shake' : ''
            }`}
          >
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-full select-none touch-manipulation"
              role="img"
              aria-label={`Arrow puzzle grid for level ${level}`}
            >
            {Array.from({ length: levelData.rows }).map((_, y) =>
              Array.from({ length: levelData.cols }).map((__, x) => {
                const { cx, cy } = cellCenter(x, y);
                return <circle key={`dot-${x}-${y}`} cx={cx} cy={cy} r={1.6} fill="#94A3B8" opacity={0.45} />;
              })
            )}

            {arrows.map((arrow) => {
              if (arrow.removed) return null;

              const isExiting = exitingId === arrow.id;
              const isError = errorId === arrow.id;
              const isHinted = hintArrowId === arrow.id;

              const d = dirDelta(arrow.direction);
              const centers = arrow.points.map((pt) => cellCenter(pt.x, pt.y));
              const tip = centers[centers.length - 1];

              const linePoints = centers.map((c, idx) =>
                idx === centers.length - 1
                  ? `${c.cx - d.x * 5},${c.cy - d.y * 5}`
                  : `${c.cx},${c.cy}`
              );

              const tipApex = { x: tip.cx + d.x * 9, y: tip.cy + d.y * 9 };
              const baseCenter = { x: tip.cx - d.x * 5, y: tip.cy - d.y * 5 };
              const perp = { x: -d.y, y: d.x };
              const halfW = 6.5;
              const p1 = `${tipApex.x},${tipApex.y}`;
              const p2 = `${baseCenter.x + perp.x * halfW},${baseCenter.y + perp.y * halfW}`;
              const p3 = `${baseCenter.x - perp.x * halfW},${baseCenter.y - perp.y * halfW}`;

              const strokeColor = isError
                ? '#EF4444'
                : isExiting
                  ? '#3B82F6'
                  : isHinted
                    ? '#06B6D4'
                    : progress.settings.theme === 'dark'
                      ? '#E2E8F0'
                      : '#13274B';

              const exitTransform = isExiting
                ? `translate(${d.x * 240}px, ${d.y * 240}px)`
                : 'translate(0px, 0px)';

              return (
                <g
                  key={arrow.id}
                  onClick={() => handleArrowTap(arrow)}
                  style={{
                    transform: exitTransform,
                    opacity: isExiting ? 0 : 1,
                    transition: 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1), opacity 180ms ease-out',
                    cursor: outOfHearts ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isHinted && (
                    <circle
                      cx={tip.cx}
                      cy={tip.cy}
                      r={16}
                      fill="rgba(6, 182, 212, 0.16)"
                      stroke="#06B6D4"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                    />
                  )}

                  <polyline
                    points={linePoints.join(' ')}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={3.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  <polygon points={`${p1} ${p2} ${p3}`} fill={strokeColor} />

                  <polyline
                    points={centers.map((c) => `${c.cx},${c.cy}`).join(' ')}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={28}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              );
            })}
            </svg>
          </div>
        </div>

        <div className="w-full max-w-2xl flex items-center justify-center gap-3 pt-2 pb-3 shrink-0">
          <button
            type="button"
            onClick={handleUseHint}
            disabled={outOfHearts || isVictory}
            className="min-h-[48px] px-5 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center gap-2 transition-colors active:scale-95"
          >
            <Lightbulb className="w-4 h-4" />
            <span>{progress.puzzleHints > 0 ? 'Hint' : 'Get Hint'}</span>
            <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-md bg-white/20 tabular-nums">
              {progress.puzzleHints}
            </span>
          </button>

          <button
            type="button"
            onClick={handleRestartLevel}
            className="min-h-[48px] px-4 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-semibold text-sm flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            onClick={onOpenLevelGrid}
            className="min-h-[48px] min-w-[48px] rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center"
            aria-label="1000 Levels Grid"
          >
            <Grid3X3 className="w-5 h-5" />
          </button>
        </div>
      </main>

      {/* Out of Hearts Modal */}
      {outOfHearts && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 p-6 text-center shadow-2xl border border-slate-200 dark:border-slate-800">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-500/15 flex items-center justify-center mb-4">
              <HeartCrack className="w-8 h-8 text-rose-500 animate-pulse" />
            </div>
            <h2 className="text-xl font-bold">HEART BROKE!</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
              Watch a Rewarded Ad to restore +1 Heart and keep playing.
            </p>

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={onRequestHeartAd}
                className="w-full min-h-[48px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm flex items-center justify-center gap-2"
              >
                <HeartCrack className="w-4 h-4" />
                <span>Watch Rewarded Ad (+1 Heart)</span>
              </button>

              <button
                type="button"
                onClick={onWaitHeartRefill}
                className="w-full min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold text-sm flex items-center justify-center gap-2"
              >
                <Clock className="w-4 h-4" />
                <span>Wait for Hearts to Refill (Use 50 Coins)</span>
              </button>

              <button
                type="button"
                onClick={onBackHome}
                className="w-full min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold text-sm"
              >
                Return to Home
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory Modal */}
      {isVictory && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 p-6 text-center shadow-2xl border border-slate-200 dark:border-slate-800">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 flex items-center justify-center mb-3">
              <Trophy className="w-8 h-8 text-emerald-500" />
            </div>
            <h2 className="text-xl font-bold">Level {level} Cleared!</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {mistakesInLevel === 0 ? 'Flawless solve!' : `Solved with ${mistakesInLevel} mistake(s)`}
            </p>
            <div className="flex items-center justify-center gap-2 my-4">
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`w-8 h-8 ${
                    s <= earnedStars ? 'text-amber-400 fill-amber-400' : 'text-slate-300 dark:text-slate-700'
                  }`}
                />
              ))}
            </div>
            <div className="space-y-2.5">
              {level < TOTAL_ARROW_LEVELS && (
                <button
                  type="button"
                  onClick={() => onSelectLevel(level + 1)}
                  className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2"
                >
                  <span>Next Level ({level + 1})</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onOpenLevelGrid}
                className="w-full min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold text-sm"
              >
                All Levels
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
