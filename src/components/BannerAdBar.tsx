import React, { useEffect, useState } from 'react';
import {
  ADMOB_APP_ID,
  ADMOB_BANNER_AD_UNIT_ID,
  BannerAdPayload,
} from '../utils/admobConfig';

/**
 * Persistent Google AdMob Banner Ad anchored at the bottom across all screens.
 * Attaches to native Android AdView via `AndroidAdMobBridge.showBannerAd` when packaged in Android WebView,
 * and renders the standard 50px AdMob Banner slot in web preview.
 */
export const BannerAdBar: React.FC = () => {
  const [nativeBanner, setNativeBanner] = useState<BannerAdPayload | null>(null);

  useEffect(() => {
    const bridge = typeof window !== 'undefined' ? window.AndroidAdMobBridge : undefined;
    if (!bridge || typeof bridge.showBannerAd !== 'function') {
      return;
    }

    window.onNativeBannerAdLoaded = (payloadJson: string) => {
      try {
        const parsed = JSON.parse(payloadJson) as BannerAdPayload;
        if (parsed && parsed.headline) {
          setNativeBanner(parsed);
        }
      } catch {
        setNativeBanner(null);
      }
    };

    window.onNativeBannerAdFailed = () => {
      setNativeBanner(null);
    };

    try {
      bridge.showBannerAd(ADMOB_BANNER_AD_UNIT_ID);
    } catch {
      // Ignore bridge call error cleanly
    }

    return () => {
      delete window.onNativeBannerAdLoaded;
      delete window.onNativeBannerAdFailed;
      try {
        bridge.hideBannerAd?.();
      } catch {
        // Ignore
      }
    };
  }, []);

  return (
    <aside
      aria-label="AdMob Banner Advertisement"
      data-admob-app-id={ADMOB_APP_ID}
      data-admob-banner-unit={ADMOB_BANNER_AD_UNIT_ID}
      className="shrink-0 z-40 w-full min-h-[60px] bg-[#060A14] border-t-2 border-slate-700/80 pt-1.5 pb-[max(6px,env(safe-area-inset-bottom))] px-3 flex items-center justify-center select-none shadow-[0_-4px_16px_rgba(0,0,0,0.45)]"
    >
      <div className="w-full max-w-3xl h-[48px] rounded-xl bg-slate-900/95 border border-slate-700/80 px-3 flex items-center justify-between gap-2.5 overflow-hidden">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider shrink-0">
            AD
          </span>
          <div className="min-w-0 leading-tight">
            <p className="text-xs font-bold text-white truncate">
              {nativeBanner?.headline || 'Google AdMob Banner Ad Active'}
            </p>
            <p className="text-[10px] font-mono text-slate-400 truncate">
              {nativeBanner?.advertiser || ADMOB_BANNER_AD_UNIT_ID}
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-extrabold text-emerald-300 shrink-0">
          {nativeBanner?.callToAction || 'Banner 320×50'}
        </span>
      </div>
    </aside>
  );
};
