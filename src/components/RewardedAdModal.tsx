import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  HeartCrack,
  Lightbulb,
  Loader2,
  Play,
  ShieldCheck,
  Tv,
  X,
} from 'lucide-react';
import { RewardPurpose } from '../types/game';
import { ADMOB_APP_ID, ADMOB_REWARDED_AD_UNIT_ID } from '../utils/admobConfig';

export { ADMOB_REWARDED_AD_UNIT_ID as ADMOB_REWARDED_TEST_UNIT_ID };

interface RewardedAdModalProps {
  isOpen: boolean;
  purpose: RewardPurpose;
  coins: number;
  isAutoAd?: boolean;
  onClose: () => void;
  onNativeRewardVerified: (sessionToken: string, purpose: RewardPurpose, amount: number) => void;
  onSpendCoinsForUtility?: (purpose: RewardPurpose, cost: number) => void;
}

export const RewardedAdModal: React.FC<RewardedAdModalProps> = ({
  isOpen,
  purpose,
  coins,
  isAutoAd = false,
  onClose,
  onNativeRewardVerified,
  onSpendCoinsForUtility,
}) => {
  const [status, setStatus] = useState<'ready' | 'playing' | 'loading' | 'success' | 'error'>('ready');
  const [message, setMessage] = useState('');
  const [countdown, setCountdown] = useState(5);

  const hasNativeAndroidSdk =
    typeof window !== 'undefined' && typeof window.AndroidAdMobBridge?.showRewardedAd === 'function';

  const rewardLabel =
    purpose === 'coins'
      ? '2 FREE COINS'
      : purpose === 'heart'
        ? 'RESTORE +1 HEART'
        : purpose === 'hint'
          ? '1 FREE HINT'
          : '1 EXTRA CHANCE';

  const coinCost = purpose === 'heart' ? 50 : 30;

  useEffect(() => {
    if (!isOpen) return;
    setMessage('');

    if (isAutoAd) {
      if (hasNativeAndroidSdk) {
        const sessionToken = `auto_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        setStatus('loading');
        try {
          window.AndroidAdMobBridge?.showRewardedAd?.('autoad', sessionToken);
        } catch {
          setCountdown(4);
          setStatus('playing');
        }
      } else {
        setCountdown(4);
        setStatus('playing');
      }
    } else {
      setCountdown(5);
      setStatus('ready');
    }
  }, [isOpen, isAutoAd, hasNativeAndroidSdk, purpose]);

  useEffect(() => {
    if (!isOpen) return;

    window.onNativeAdMobRewardEarned = (token, earnedPurpose, amount) => {
      if (isAutoAd) {
        setStatus('success');
        setMessage('Ad completed! Continue playing.');
        return;
      }
      setStatus('success');
      setMessage(`Reward credited (${rewardLabel})!`);
      onNativeRewardVerified(token, (earnedPurpose as RewardPurpose) || purpose, amount || 1);
    };

    window.onNativeAdMobRewardClosed = (_token, earned) => {
      if (isAutoAd) {
        onClose();
        return;
      }
      if (!earned) {
        setStatus('error');
        setMessage('Ad was closed before completion. No reward was granted.');
      }
    };

    window.onNativeAdMobRewardFailed = (_token, reason) => {
      if (isAutoAd) {
        onClose();
        return;
      }
      setStatus('error');
      setMessage(reason || 'Rewarded video failed to load. Please try again.');
    };

    return () => {
      delete window.onNativeAdMobRewardEarned;
      delete window.onNativeAdMobRewardClosed;
      delete window.onNativeAdMobRewardFailed;
    };
  }, [isOpen, isAutoAd, onClose, onNativeRewardVerified, purpose, rewardLabel]);

  // Countdown player for web/preview Rewarded & Automatic Post-Game Ads
  useEffect(() => {
    if (!isOpen || status !== 'playing') return;

    if (countdown <= 0) {
      if (isAutoAd) {
        setStatus('success');
        setMessage('Ad finished — tap Continue to proceed.');
      } else {
        const token = `rw_web_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        setStatus('success');
        setMessage(`Verified reward credited (${rewardLabel})!`);
        onNativeRewardVerified(token, purpose, purpose === 'coins' ? 2 : 1);
      }
      return;
    }

    const timer = window.setTimeout(() => {
      setCountdown((c) => c - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [isOpen, status, countdown, isAutoAd, onNativeRewardVerified, purpose, rewardLabel]);

  if (!isOpen) return null;

  const handleWatchRewardedAd = () => {
    if (!hasNativeAndroidSdk) {
      setCountdown(5);
      setStatus('playing');
      return;
    }

    const sessionToken = `rw_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setStatus('loading');
    try {
      window.AndroidAdMobBridge?.showRewardedAd?.(purpose, sessionToken);
    } catch {
      setStatus('error');
      setMessage('Unable to launch Google Mobile Ads SDK.');
    }
  };

  const totalSecs = isAutoAd ? 4 : 5;
  const progressPct = Math.min(100, Math.round(((totalSecs - countdown) / totalSecs) * 100));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-700 text-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
            <ShieldCheck className="w-4 h-4" />
            <span>{isAutoAd ? 'SPONSORED BREAK · ADMOB' : 'WATCH REWARDED AD'}</span>
          </div>
          {(!isAutoAd || status === 'success' || status === 'error') && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-slate-800 hover:bg-slate-700"
              aria-label="Close popup"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-6 text-center space-y-4">
          {status === 'ready' && (
            <>
              <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center animate-pop">
                {purpose === 'coins' ? (
                  <Coins className="w-8 h-8 text-amber-400" />
                ) : purpose === 'heart' ? (
                  <HeartCrack className="w-8 h-8 text-rose-400" />
                ) : (
                  <Lightbulb className="w-8 h-8 text-cyan-400" />
                )}
              </div>

              <div>
                <h2 className="text-xl font-extrabold text-white">{rewardLabel}</h2>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                  {purpose === 'heart'
                    ? 'Heart broke! Watch this short Rewarded Ad to restore +1 Heart immediately.'
                    : 'Watch a short Rewarded Video Ad to receive your reward.'}
                </p>
                <p className="text-[10px] font-mono text-slate-500 mt-1">{ADMOB_REWARDED_AD_UNIT_ID}</p>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleWatchRewardedAd}
                  className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2"
                >
                  <Play className="w-4 h-4 fill-slate-950" />
                  <span>WATCH REWARDED AD</span>
                </button>

                {purpose !== 'coins' && onSpendCoinsForUtility && (
                  <button
                    type="button"
                    disabled={coins < coinCost}
                    onClick={() => {
                      onSpendCoinsForUtility(purpose, coinCost);
                      onClose();
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 border border-amber-500/30 text-amber-300 font-bold text-xs"
                  >
                    Use {coinCost} Gameplay Coins Instead (Balance: {coins})
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="w-full min-h-[42px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs"
                >
                  MAYBE LATER
                </button>
              </div>
            </>
          )}

          {status === 'playing' && (
            <div className="py-4 space-y-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center">
                <Tv className="w-8 h-8 text-sky-400 animate-pulse" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-white">
                  {isAutoAd ? 'Game Completed · Ad Playing' : 'Playing Rewarded Video Ad'}
                </p>
                <p className="text-xs text-slate-400 mt-1 tabular-nums">
                  {countdown > 0 ? `Ends in ${countdown}s...` : 'Completing...'}
                </p>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden border border-slate-700">
                <div
                  className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="text-[10px] font-mono text-slate-500 space-y-0.5">
                <p>App: {ADMOB_APP_ID}</p>
                <p>Unit: {ADMOB_REWARDED_AD_UNIT_ID}</p>
              </div>
            </div>
          )}

          {status === 'loading' && (
            <div className="py-8 space-y-3">
              <Loader2 className="w-10 h-10 text-cyan-400 animate-spin mx-auto" />
              <p className="text-sm font-bold">Loading Google AdMob Video...</p>
              <p className="text-xs font-mono text-slate-400">{ADMOB_REWARDED_AD_UNIT_ID}</p>
            </div>
          )}

          {status === 'success' && (
            <div className="py-4 space-y-4">
              <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto animate-pop" />
              <div>
                <h3 className="text-lg font-extrabold">{isAutoAd ? 'Thanks for Watching!' : 'Reward Unlocked!'}</h3>
                <p className="text-sm text-emerald-300 mt-1">{message}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm"
              >
                Continue
              </button>
            </div>
          )}

          {status === 'error' && (
            <div className="py-3 space-y-4">
              <AlertCircle className="w-11 h-11 text-amber-400 mx-auto" />
              <div>
                <h3 className="text-base font-bold">Ad Unavailable</h3>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{message}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm"
              >
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
