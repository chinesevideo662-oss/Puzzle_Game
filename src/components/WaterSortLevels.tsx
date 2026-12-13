import React, { useState } from 'react';
import { ChevronLeft, Droplets, Lock, Settings, Star } from 'lucide-react';
import { DifficultyTier, PlayerProgress } from '../types/game';
import { generateWaterSortLevel } from '../utils/waterSortGenerator';

interface WaterSortLevelsProps {
  progress: PlayerProgress;
  onSelectLevel: (level: number) => void;
  onBack: () => void;
  onOpenSettings: () => void;
}

export const WaterSortLevels: React.FC<WaterSortLevelsProps> = ({
  progress,
  onSelectLevel,
  onBack,
  onOpenSettings,
}) => {
  const [filter, setFilter] = useState<'All' | DifficultyTier>('All');
  const completedCount = Object.keys(progress.waterSortCompleted).length;

  const levels = Array.from({ length: 60 }, (_, i) => i + 1).filter((lvl) => {
    if (filter === 'All') return true;
    return generateWaterSortLevel(lvl).difficulty === filter;
  });

  const filters: ('All' | DifficultyTier)[] = ['All', 'Easy', 'Normal', 'Hard', 'Master'];

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-200 hover:bg-slate-800"
            aria-label="Back to Home"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <div>
            <h1 className="text-base font-bold text-white leading-tight">Water Sort Puzzle</h1>
            <p className="text-xs text-slate-400 tabular-nums">{completedCount}/60 Completed</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800"
          aria-label="Open Settings"
        >
          <Settings className="w-5 h-5" />
        </button>
      </header>

      <main className="flex-1 w-full px-3 sm:px-6 py-4 space-y-4">
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 flex items-center justify-center shrink-0">
              <Droplets className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Colored Water Sort</h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                Sort colored liquids until each glass tube holds one pure color.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectLevel(progress.waterSortUnlockedLevel)}
            className="min-h-[44px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0"
          >
            Play Level {progress.waterSortUnlockedLevel}
          </button>
        </div>

        <div className="flex items-center gap-1.5 p-1 bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
          {filters.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`flex-1 min-w-[64px] min-h-[38px] px-3 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                filter === tab ? 'bg-slate-800 text-white' : 'text-slate-400'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2.5 pb-6">
          {levels.map((lvl) => {
            const unlocked = lvl <= progress.waterSortUnlockedLevel;
            const stars = progress.waterSortCompleted[lvl] || 0;
            const isCurrent = lvl === progress.waterSortUnlockedLevel;
            const info = generateWaterSortLevel(lvl);

            return (
              <button
                key={lvl}
                type="button"
                disabled={!unlocked}
                onClick={() => unlocked && onSelectLevel(lvl)}
                className={`relative min-h-[68px] rounded-2xl border flex flex-col items-center justify-center p-2 transition-all active:scale-95 ${
                  !unlocked
                    ? 'bg-slate-900/50 border-slate-800/80 text-slate-600 cursor-not-allowed'
                    : isCurrent
                      ? 'bg-cyan-500 border-cyan-400 text-slate-950'
                      : stars > 0
                        ? 'bg-slate-900 border-emerald-500/40 text-white'
                        : 'bg-slate-900 border-slate-800 text-white'
                }`}
              >
                {unlocked ? (
                  <>
                    <span className="text-base font-bold tabular-nums leading-none">{lvl}</span>
                    <span className={`text-[10px] mt-1 font-medium ${isCurrent ? 'text-slate-900/80' : 'text-slate-400'}`}>
                      {info.difficulty}
                    </span>
                    {stars > 0 && (
                      <div className="flex items-center gap-0.5 mt-1">
                        {[1, 2, 3].map((s) => (
                          <Star
                            key={s}
                            className={`w-2.5 h-2.5 ${
                              s <= stars ? 'text-amber-400 fill-amber-400' : 'text-slate-700'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4 text-slate-600 mb-1" />
                    <span className="text-xs font-semibold tabular-nums">{lvl}</span>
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
