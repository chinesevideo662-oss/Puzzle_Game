import React, { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import {
  ADMOB_NATIVE_ADVANCED_TEST_UNIT_ID,
  NativeAdvancedAdPayload,
} from '../utils/admobConfig';

/**
 * Policy-compliant Native Advanced AdMob container.
 * Strictly renders ONLY when compiled Android WebView SDK (`AndroidAdMobBridge.requestNativeAd`)
 * delivers a verified Google Mobile Ads NativeAd payload from ADMOB_NATIVE_ADVANCED_TEST_UNIT_ID.
 * Returns null cleanly in standard web browsers (no mock or simulated ads).
 */
export const NativeAdCard: React.FC = () => {
  const [nativeAd, setNativeAd] = useState<NativeAdvancedAdPayload | null>(null);

  useEffect(() => {
    const bridge = typeof window !== 'undefined' ? window.AndroidAdMobBridge : undefined;
    if (!bridge || typeof bridge.requestNativeAd !== 'function') {
      return;
    }

    window.onNativeAdvancedAdLoaded = (payloadJson: string) => {
      try {
        const parsed = JSON.parse(payloadJson) as NativeAdvancedAdPayload;
        if (parsed && parsed.headline && parsed.callToAction) {
          setNativeAd(parsed);
          bridge.trackNativeAdImpression?.(parsed.adId);
        }
      } catch {
        setNativeAd(null);
      }
    };

    window.onNativeAdvancedAdFailed = () => {
      setNativeAd(null);
    };

    try {
      bridge.requestNativeAd(ADMOB_NATIVE_ADVANCED_TEST_UNIT_ID);
    } catch {
      setNativeAd(null);
    }

    return () => {
      delete window.onNativeAdvancedAdLoaded;
      delete window.onNativeAdvancedAdFailed;
    };
  }, []);

  if (!nativeAd) return null;

  return (
    <aside
      aria-label="Sponsored Native Advertisement"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs"
    >
      <div className="flex items-start gap-3 min-w-0">
        {nativeAd.iconUrl && (
          <img
            src={nativeAd.iconUrl}
            alt={nativeAd.advertiser || 'Sponsor icon'}
            className="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
          />
        )}
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300 text-[10px] font-black uppercase tracking-wider">
              Ad
            </span>
            {nativeAd.advertiser && (
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {nativeAd.advertiser}
              </span>
            )}
          </div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
            {nativeAd.headline}
          </h3>
          {nativeAd.body && (
            <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
              {nativeAd.body}
            </p>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={() => window.AndroidAdMobBridge?.performNativeAdClick?.(nativeAd.adId)}
        className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
      >
        <span>{nativeAd.callToAction}</span>
        <ExternalLink className="w-3.5 h-3.5" />
      </button>
    </aside>
  );
};
