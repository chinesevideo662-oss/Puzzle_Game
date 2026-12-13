import React, { useEffect, useState } from 'react';
import { ShieldCheck, Tv, X } from 'lucide-react';
import { ADMOB_APP_ID, ADMOB_INTERSTITIAL_TEST_UNIT_ID } from '../utils/admobConfig';

interface InterstitialAdModalProps {
  isOpen: boolean;
  matchId: string;
  gameTitle?: string;
  onClose: () => void;
}

export const InterstitialAdModal: React.FC<InterstitialAdModalProps> = ({
  isOpen,
  matchId,
  gameTitle,
  onClose,
}) => {
  const [countdown, setCountdown] = useState(3);
  const [nativeActive, setNativeActive] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const bridge = typeof window !== 'undefined' ? window.AndroidAdMobBridge : undefined;
    if (bridge && typeof bridge.showInterstitialAd === 'function') {
      if (typeof bridge.isInterstitialReady === 'function' && !bridge.isInterstitialReady()) {
        onClose();
        return;
      }
      setNativeActive(true);
      window.onNativeInterstitialAdClosed = () => {
        setNativeActive(false);
        onClose();
      };
      window.onNativeInterstitialAdFailed = () => {
        setNativeActive(false);
        onClose();
      };
      try {
        bridge.showInterstitialAd(ADMOB_INTERSTITIAL_TEST_UNIT_ID, matchId);
      } catch {
        setNativeActive(false);
        onClose();
      }
      return () => {
        delete window.onNativeInterstitialAdClosed;
        delete window.onNativeInterstitialAdFailed;
      };
    }

    setNativeActive(false);
    setCountdown(3);
    return undefined;
  }, [isOpen, matchId, onClose]);

  useEffect(() => {
    if (!isOpen || nativeActive || countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [isOpen, nativeActive, countdown]);

  if (!isOpen || nativeActive) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Post-match Interstitial Advertisement"
    >
      <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-700 text-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
            <ShieldCheck className="w-4 h-4" />
            <span>POST-MATCH SPONSORED AD</span>
          </div>
          {countdown <= 0 ? (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-slate-800 hover:bg-slate-700"
              aria-label="Close interstitial ad"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <span className="px-2.5 py-1 rounded-full bg-slate-800 text-[11px] font-bold text-slate-300 tabular-nums">
              {countdown}s
            </span>
          )}
        </div>

        <div className="p-6 text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center">
            <Tv className="w-8 h-8 text-sky-400" />
          </div>

          <div>
            <h2 className="text-lg font-extrabold text-white">
              {gameTitle ? `${gameTitle} Complete` : 'Match Complete'}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {countdown > 0
                ? `Interstitial break ends in ${countdown}s...`
                : 'Ready to continue!'}
            </p>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${Math.round(((3 - countdown) / 3) * 100)}%` }}
            />
          </div>

          <p className="text-[10px] font-mono text-slate-500 truncate">
            {ADMOB_APP_ID} · {ADMOB_INTERSTITIAL_TEST_UNIT_ID}
          </p>

          <button
            type="button"
            disabled={countdown > 0}
            onClick={onClose}
            className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-400 text-slate-950 font-black text-sm transition-colors"
          >
            {countdown > 0 ? `Please wait (${countdown}s)` : 'Continue'}
          </button>
        </div>
      </div>
    </div>
  );
};
