import React from 'react';
import { Heart, HeartCrack } from 'lucide-react';

interface HeartsDisplayProps {
  hearts: number;
  maxStartingHearts?: number;
  onAddHeartClick?: () => void;
  compact?: boolean;
}

export const HeartsDisplay: React.FC<HeartsDisplayProps> = ({
  hearts,
  maxStartingHearts = 3,
  onAddHeartClick,
  compact = false,
}) => {
  const displaySlots = Math.max(maxStartingHearts, hearts);

  return (
    <div className="inline-flex items-center gap-1.5" aria-label={`Remaining hearts: ${hearts}`}>
      <div className="flex items-center gap-1">
        {Array.from({ length: displaySlots }).map((_, idx) => {
          const filled = idx < hearts;
          if (filled) {
            return (
              <Heart
                key={idx}
                className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} text-rose-500 fill-rose-500 drop-shadow-[0_1px_2px_rgba(244,63,94,0.3)] transition-transform duration-200`}
              />
            );
          }

          return (
            <button
              key={idx}
              type="button"
              onClick={onAddHeartClick}
              disabled={!onAddHeartClick}
              className="group relative flex items-center justify-center rounded-md active:scale-90 transition-transform"
              title="Broken heart — click to watch Rewarded Ad for +1 Heart"
              aria-label="Broken heart — watch rewarded ad to restore"
            >
              <HeartCrack
                className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} text-rose-400/80 group-hover:text-rose-500 animate-pulse`}
              />
            </button>
          );
        })}
      </div>
      <span className="text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300 ml-0.5">{hearts}</span>
      {onAddHeartClick && hearts < maxStartingHearts && (
        <button
          type="button"
          onClick={onAddHeartClick}
          className="ml-1 min-h-[30px] px-2 py-0.5 text-[11px] font-bold rounded-md bg-rose-500 text-white hover:bg-rose-600 active:scale-95 transition-all whitespace-nowrap shrink-0"
          title="Watch Rewarded Ad to restore +1 Heart"
        >
          Watch Ad
        </button>
      )}
    </div>
  );
};
