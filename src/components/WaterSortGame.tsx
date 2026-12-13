import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  Lightbulb,
  RotateCcw,
  Settings,
  Star,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PlayerProgress, WaterTube } from '../types/game';
import { soundEngine } from '../utils/sound';
import {
  applyPour,
  canPour,
  findWaterSortHint,
  generateWaterSortLevel,
  isTubeComplete,
  isWaterSortSolved,
  LIQUID_COLORS,
  TUBE_CAPACITY,
} from '../utils/waterSortGenerator';

interface WaterSortGameProps {
  level: number;
  progress: PlayerProgress;
  onCompleteLevel: (level: number, stars: number) => void;
  onSelectLevel: (level: number) => void;
  onOpenLevelGrid: () => void;
  onOpenSettings: () => void;
  onToggleSound: () => void;
  onConsumeHint: () => void;
  onRequestHintAd: () => void;
}

interface PourAnimationState {
  from: number;
  to: number;
  colorHex: string;
}

export const WaterSortGame: React.FC<WaterSortGameProps> = ({
  level,
  progress,
  onCompleteLevel,
  onSelectLevel,
  onOpenLevelGrid,
  onOpenSettings,
  onToggleSound,
  onConsumeHint,
  onRequestHintAd,
}) => {
  const levelData = useMemo(() => generateWaterSortLevel(level), [level]);

  const [tubes, setTubes] = useState<WaterTube[]>(() =>
    levelData.initialTubes.map((t) => [...t])
  );
  const [history, setHistory] = useState<WaterTube[][]>([]);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [pouring, setPouring] = useState<PourAnimationState | null>(null);
  const [hintPair, setHintPair] = useState<{ from: number; to: number } | null>(null);
  const [moves, setMoves] = useState(0);
  const [isVictory, setIsVictory] = useState(false);

  useEffect(() => {
    setTubes(levelData.initialTubes.map((t) => [...t]));
    setHistory([]);
    setSelectedIdx(null);
    setPouring(null);
    setHintPair(null);
    setMoves(0);
    setIsVictory(false);
  }, [levelData]);

  const handleTubeClick = (idx: number) => {
    if (pouring || isVictory) return;

    if (selectedIdx === null) {
      if (tubes[idx].length === 0) return;
      soundEngine.playTap();
      setSelectedIdx(idx);
      setHintPair(null);
      return;
    }

    if (selectedIdx === idx) {
      soundEngine.playTap();
      setSelectedIdx(null);
      return;
    }

    const fromIdx = selectedIdx;
    const toIdx = idx;

    if (!canPour(tubes[fromIdx], tubes[toIdx])) {
      if (tubes[toIdx].length > 0) {
        soundEngine.playTap();
        setSelectedIdx(toIdx);
      } else {
        soundEngine.playError();
        setSelectedIdx(null);
      }
      return;
    }

    const result = applyPour(tubes, fromIdx, toIdx);
    if (!result) {
      setSelectedIdx(null);
      return;
    }

    const colorSpec = LIQUID_COLORS[result.color];
    setHintPair(null);
    setSelectedIdx(null);
    setPouring({ from: fromIdx, to: toIdx, colorHex: colorSpec.fill });
    soundEngine.playPour();

    window.setTimeout(() => {
      setHistory((prev) => [...prev, tubes.map((t) => [...t])]);
      setTubes(result.nextTubes);
      setMoves((m) => m + 1);
      setPouring(null);

      if (isTubeComplete(result.nextTubes[toIdx])) {
        soundEngine.playTubeComplete();
      }

      if (isWaterSortSolved(result.nextTubes)) {
        const nextMoves = moves + 1;
        const stars = nextMoves <= levelData.parMoves ? 3 : nextMoves <= levelData.parMoves + 6 ? 2 : 1;
        window.setTimeout(() => {
          soundEngine.playVictory();
          setIsVictory(true);
          onCompleteLevel(level, stars);
        }, 250);
      }
    }, 340);
  };

  const handleUndo = () => {
    if (pouring || isVictory || history.length === 0) return;
    soundEngine.playTap();
    const previous = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setTubes(previous);
    setSelectedIdx(null);
    setHintPair(null);
    setMoves((m) => Math.max(0, m - 1));
  };

  const handleRestart = () => {
    if (pouring) return;
    soundEngine.playTap();
    setTubes(levelData.initialTubes.map((t) => [...t]));
    setHistory([]);
    setSelectedIdx(null);
    setHintPair(null);
    setMoves(0);
    setIsVictory(false);
  };

  const handleHint = () => {
    if (pouring || isVictory) return;
    if (progress.waterSortHints <= 0) {
      onRequestHintAd();
      return;
    }
    const move = findWaterSortHint(tubes);
    if (move) {
      soundEngine.playTap();
      onConsumeHint();
      setHintPair(move);
      setSelectedIdx(move.from);
    }
  };

  const progressRatio = Math.max(0.2, Math.min(1, 1 - Math.max(0, moves - levelData.parMoves) / 14));
  const currentStars = moves <= levelData.parMoves ? 3 : moves <= levelData.parMoves + 6 ? 2 : 1;

  const tubeCount = tubes.length;
  const gridColsClass =
    tubeCount <= 5
      ? 'grid-cols-3 sm:grid-cols-5'
      : tubeCount <= 8
        ? 'grid-cols-4'
        : tubeCount <= 10
          ? 'grid-cols-5'
          : 'grid-cols-4 sm:grid-cols-6';

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-[#161922] text-white">
      <header className="shrink-0 z-30 bg-[#1B1F2B]/95 backdrop-blur-md border-b border-slate-800 px-3 sm:px-6 h-12 sm:h-14 flex items-center justify-between">
        <button
          type="button"
          onClick={onOpenLevelGrid}
          className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-200 hover:bg-slate-800"
          aria-label="Back to Water Sort Levels"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>

        <div className="text-center">
          <h1 className="text-base font-bold text-white leading-tight tabular-nums">Level {level}</h1>
          <p className="text-[11px] text-slate-400">{levelData.difficulty}</p>
        </div>

        <div className="flex items-center gap-1 -mr-2">
          <button
            type="button"
            onClick={onToggleSound}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800"
            aria-label="Toggle Sound"
          >
            {progress.settings.soundEnabled ? (
              <Volume2 className="w-5 h-5 text-cyan-400" />
            ) : (
              <VolumeX className="w-5 h-5 text-slate-500" />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800"
            aria-label="Open Settings"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      <div className="w-full px-3 sm:px-6 pt-2 pb-1 shrink-0 flex flex-col items-center">
        <div className="flex items-center gap-3 mb-1">
          <span className="text-xs font-bold tracking-wide text-slate-200 tabular-nums">MOVES: {moves}</span>
          <span className="text-xs text-slate-500 tabular-nums">· Par {levelData.parMoves}</span>
        </div>
        <div className="w-52 h-2 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 transition-all duration-300"
            style={{ width: `${Math.round(progressRatio * 100)}%` }}
          />
        </div>
        <div className="flex items-center gap-1.5 mt-1">
          {[1, 2, 3].map((s) => (
            <Star
              key={s}
              className={`w-4 h-4 ${s <= currentStars ? 'text-amber-400 fill-amber-400' : 'text-slate-700'}`}
            />
          ))}
        </div>
      </div>

      <main className="flex-1 min-h-0 w-full flex flex-col items-center justify-between px-3 sm:px-6 py-2">
        <div className="flex-1 min-h-0 w-full flex items-center justify-center">
          <div className={`w-full max-w-4xl grid ${gridColsClass} gap-x-4 sm:gap-x-6 gap-y-6 place-items-center py-2`}>
          {tubes.map((tube, idx) => {
            const isSelected = selectedIdx === idx;
            const isPourSource = pouring?.from === idx;
            const isPourTarget = pouring?.to === idx;
            const isComplete = isTubeComplete(tube);
            const isHintSource = hintPair?.from === idx;
            const isHintTarget = hintPair?.to === idx;
            const isValidTarget = selectedIdx !== null && selectedIdx !== idx && canPour(tubes[selectedIdx], tube);

            const tiltDeg =
              isPourSource && pouring ? (pouring.to > pouring.from ? 'rotate-[22deg]' : '-rotate-[22deg]') : 'rotate-0';

            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleTubeClick(idx)}
                className={`relative flex flex-col items-center focus:outline-none transition-transform duration-300 ease-out ${
                  isSelected || isPourSource ? '-translate-y-4' : 'translate-y-0'
                } ${tiltDeg}`}
                aria-label={`Tube ${idx + 1}, ${tube.length} of ${TUBE_CAPACITY}`}
              >
                {isPourTarget && pouring && (
                  <div
                    className="absolute -top-8 w-1.5 h-10 rounded-full animate-pulse z-20"
                    style={{ backgroundColor: pouring.colorHex }}
                  />
                )}

                {(isHintSource || isHintTarget) && (
                  <span
                    className={`absolute -top-6 px-2 py-0.5 rounded text-[10px] font-bold ${
                      isHintSource ? 'bg-amber-400 text-slate-950' : 'bg-cyan-400 text-slate-950'
                    }`}
                  >
                    {isHintSource ? 'From' : 'Here'}
                  </span>
                )}

                <div
                  className={`w-14 sm:w-20 h-2.5 rounded-full border-2 z-10 ${
                    isSelected
                      ? 'border-cyan-300 bg-cyan-200/30'
                      : isComplete
                        ? 'border-emerald-300 bg-emerald-200/20'
                        : isValidTarget
                          ? 'border-sky-300/80 bg-white/15'
                          : 'border-slate-300/70 bg-white/15'
                  }`}
                />

                <div
                  className={`relative -mt-1 w-12 sm:w-18 h-36 sm:h-48 rounded-b-3xl border-2 border-t-0 overflow-hidden flex flex-col-reverse p-1 gap-0.5 ${
                    isSelected
                      ? 'border-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.35)] bg-white/10'
                      : isComplete
                        ? 'border-emerald-400/80 bg-emerald-500/5'
                        : isValidTarget
                          ? 'border-sky-400/70 bg-white/5'
                          : 'border-slate-300/60 bg-white/[0.04]'
                  }`}
                >
                  <div className="pointer-events-none absolute inset-y-2 left-1.5 w-1.5 rounded-full bg-white/20 z-10" />
                  {tube.map((colorId, segIdx) => {
                    const spec = LIQUID_COLORS[colorId];
                    const isTop = segIdx === tube.length - 1;
                    return (
                      <div
                        key={segIdx}
                        className={`w-full h-[23%] transition-all duration-300 relative ${
                          segIdx === 0 ? 'rounded-b-2xl' : 'rounded-xs'
                        } ${isTop ? 'rounded-t-md' : ''}`}
                        style={{
                          background: `linear-gradient(180deg, ${spec.highlight} 0%, ${spec.fill} 22%, ${spec.dark} 100%)`,
                        }}
                      />
                    );
                  })}
                </div>
              </button>
            );
          })}
          </div>
        </div>

        <div className="w-full max-w-2xl shrink-0 flex items-center justify-center gap-3 pt-2 pb-3">
          <button
            type="button"
            onClick={handleUndo}
            disabled={history.length === 0 || Boolean(pouring) || isVictory}
            className="min-h-[48px] flex-1 max-w-[120px] rounded-2xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2"
          >
            <Undo2 className="w-4 h-4" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={handleRestart}
            disabled={Boolean(pouring)}
            className="min-h-[48px] flex-1 max-w-[120px] rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm flex items-center justify-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restart</span>
          </button>
          <button
            type="button"
            onClick={handleHint}
            disabled={Boolean(pouring) || isVictory}
            className="min-h-[48px] flex-1 max-w-[130px] rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-1.5"
          >
            <Lightbulb className="w-4 h-4" />
            <span>{progress.waterSortHints > 0 ? 'Hint' : 'Get Hint'}</span>
            <span className="px-1.5 py-0.5 rounded bg-slate-950/15 text-[11px] tabular-nums">
              {progress.waterSortHints}
            </span>
          </button>
        </div>
      </main>

      {isVictory && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-700 p-6 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-cyan-500/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-cyan-400" />
            </div>
            <h2 className="text-xl font-bold text-white">Level {level} Complete!</h2>
            <p className="text-sm text-slate-400 tabular-nums">Sorted cleanly in {moves} moves</p>
            <div className="space-y-2.5">
              {level < 60 && (
                <button
                  type="button"
                  onClick={() => onSelectLevel(level + 1)}
                  className="w-full min-h-[48px] rounded-xl bg-cyan-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2"
                >
                  <span>Next Level ({level + 1})</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onOpenLevelGrid}
                className="w-full min-h-[44px] rounded-xl bg-slate-800 text-slate-200 font-semibold text-sm"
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
