import React, { useState } from 'react';
import { ChevronLeft, Heart, Lock, Settings, Star } from 'lucide-react';
import { DifficultyTier, PlayerProgress } from '../types/game';
import { getLevelConfig, TOTAL_ARROW_LEVELS } from '../utils/arrowGenerator';
import { HeartsDisplay } from './HeartsDisplay';

interface ArrowPuzzleLevelsProps {
  progress: PlayerProgress;
  onSelectLevel: (level: number) => void;
  onBack: () => void;
  onOpenSettings: () => void;
  onWatchHeartAd: () => void;
}

export const ArrowPuzzleLevels: React.FC<ArrowPuzzleLevelsProps> = ({
  progress,
  onSelectLevel,
  onBack,
  onOpenSettings,
  onWatchHeartAd,
}) => {
  const [chapter, setChapter] = useState<number>(() =>
    Math.floor((progress.puzzleUnlockedLevel - 1) / 100)
  );
  const [filter, setFilter] = useState<'All' | DifficultyTier>('All');

  const completedCount = Object.keys(progress.puzzleCompleted).length;
  const startLvl = chapter * 100 + 1;
  const endLvl = Math.min(TOTAL_ARROW_LEVELS, startLvl + 99);

  const levels = Array.from({ length: endLvl - startLvl + 1 }, (_, i) => startLvl + i).filter(
    (lvl) => {
      if (filter === 'All') return true;
      return getLevelConfig(lvl).difficulty === filter;
    }
  );

  const filters: ('All' | DifficultyTier)[] = ['All', 'Easy', 'Normal', 'Hard', 'Master'];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Back to Home"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <div>
            <h1 className="text-base font-bold leading-tight">Arrow Puzzle · 1,000 Levels</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {completedCount}/1,000 Completed
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <HeartsDisplay
            hearts={progress.hearts}
            maxStartingHearts={progress.maxStartingHearts}
            onAddHeartClick={onWatchHeartAd}
            compact
          />
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Open Settings"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      <main className="flex-1 w-full px-3 sm:px-6 py-4 space-y-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 flex items-center justify-center shrink-0">
              <Heart className="w-5 h-5 text-rose-500 fill-rose-500" />
            </div>
            <div>
              <h2 className="text-sm font-bold">1,000 Arrow Path Levels</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                Compact boards engineered for instant play. Tap clear arrows to escape; blocked taps cost 1 heart.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectLevel(progress.puzzleUnlockedLevel)}
            className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold whitespace-nowrap shrink-0"
          >
            Play Level {progress.puzzleUnlockedLevel}
          </button>
        </div>

        {/* 100-Level Chapter Selector (1..1000) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {Array.from({ length: 10 }, (_, ch) => {
            const cStart = ch * 100 + 1;
            const cEnd = (ch + 1) * 100;
            const active = chapter === ch;
            return (
              <button
                key={ch}
                type="button"
                onClick={() => setChapter(ch)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-bold tabular-nums whitespace-nowrap shrink-0 border transition-colors ${
                  active
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {cStart}–{cEnd}
              </button>
            );
          })}
        </div>

        {/* Difficulty Filter Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          {filters.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`flex-1 min-w-[60px] min-h-[36px] px-3 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                filter === tab
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Chapter Levels Grid */}
        <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2 pb-6">
          {levels.map((lvl) => {
            const unlocked = lvl <= progress.puzzleUnlockedLevel;
            const stars = progress.puzzleCompleted[lvl] || 0;
            const isCurrent = lvl === progress.puzzleUnlockedLevel;
            const cfg = getLevelConfig(lvl);

            return (
              <button
                key={lvl}
                type="button"
                disabled={!unlocked}
                onClick={() => unlocked && onSelectLevel(lvl)}
                className={`relative min-h-[62px] rounded-2xl border flex flex-col items-center justify-center p-1.5 transition-all active:scale-95 ${
                  !unlocked
                    ? 'bg-slate-100 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800/70 text-slate-400 dark:text-slate-600 cursor-not-allowed'
                    : isCurrent
                      ? 'bg-blue-600 border-blue-500 text-white shadow-md shadow-blue-600/20'
                      : stars > 0
                        ? 'bg-white dark:bg-slate-900 border-emerald-400/60 text-slate-900 dark:text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white'
                }`}
              >
                {unlocked ? (
                  <>
                    <span className="text-sm font-bold tabular-nums leading-none">{lvl}</span>
                    <span className={`text-[10px] mt-1 font-medium ${isCurrent ? 'text-blue-100' : 'text-slate-400'}`}>
                      {cfg.difficulty}
                    </span>
                    {stars > 0 && (
                      <div className="flex items-center gap-0.5 mt-0.5">
                        {[1, 2, 3].map((s) => (
                          <Star
                            key={s}
                            className={`w-2.5 h-2.5 ${
                              s <= stars ? 'text-amber-400 fill-amber-400' : 'text-slate-300 dark:text-slate-700'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 mb-0.5 opacity-70" />
                    <span className="text-[11px] font-semibold tabular-nums">{lvl}</span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </main>
    </div>
  );
};
