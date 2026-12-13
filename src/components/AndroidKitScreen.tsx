import React, { useState } from 'react';
import { Check, ChevronLeft, Copy } from 'lucide-react';
import {
  ADMOB_APP_ID,
  ADMOB_BANNER_AD_UNIT_ID,
  ADMOB_INTERSTITIAL_TEST_UNIT_ID,
  ADMOB_NATIVE_ADVANCED_TEST_UNIT_ID,
  ADMOB_REWARDED_AD_UNIT_ID,
} from '../utils/admobConfig';

interface AndroidKitScreenProps {
  onBack: () => void;
}

const SNIPPETS: { title: string; filename: string; code: string }[] = [
  {
    title: '1. Native Android AdMob Manager (Banner, Rewarded & Post-Match Interstitial)',
    filename: 'android/app/src/main/java/com/hammad/puzzlesgame/AdMobManager.kt',
    code: `package com.hammad.puzzlesgame

import android.app.Activity
import android.content.Context
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.google.android.gms.ads.*
import com.google.android.gms.ads.interstitial.InterstitialAd
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback
import com.google.android.gms.ads.nativead.NativeAd
import com.google.android.gms.ads.nativead.NativeAdOptions
import com.google.android.gms.ads.rewarded.RewardedAd
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback
import com.google.android.gms.ads.rewarded.ServerSideVerificationOptions
import org.json.JSONObject

object AdMobManager {
    const val ADMOB_APP_ID = "${ADMOB_APP_ID}"
    const val BANNER_AD_UNIT_ID = "${ADMOB_BANNER_AD_UNIT_ID}"
    const val REWARDED_AD_UNIT_ID = "${ADMOB_REWARDED_AD_UNIT_ID}"
    const val INTERSTITIAL_AD_UNIT_ID = "${ADMOB_INTERSTITIAL_TEST_UNIT_ID}"
    const val NATIVE_ADVANCED_AD_UNIT_ID = "${ADMOB_NATIVE_ADVANCED_TEST_UNIT_ID}"

    private var rewardedAd: RewardedAd? = null
    private var interstitialAd: InterstitialAd? = null
    private var activeNativeAd: NativeAd? = null
    private var isLoadingRewarded = false
    private var isLoadingInterstitial = false
    private val processedTokens = mutableSetOf<String>()

    fun initialize(context: Context) {
        MobileAds.initialize(context) {
            loadNextRewardedAd(context)
            loadNextInterstitialAd(context)
        }
    }

    fun loadNextRewardedAd(context: Context) {
        if (rewardedAd != null || isLoadingRewarded) return
        isLoadingRewarded = true
        RewardedAd.load(
            context,
            REWARDED_AD_UNIT_ID,
            AdRequest.Builder().build(),
            object : RewardedAdLoadCallback() {
                override fun onAdLoaded(ad: RewardedAd) {
                    rewardedAd = ad
                    isLoadingRewarded = false
                }
                override fun onAdFailedToLoad(error: LoadAdError) {
                    rewardedAd = null
                    isLoadingRewarded = false
                }
            }
        )
    }

    fun loadNextInterstitialAd(context: Context) {
        if (interstitialAd != null || isLoadingInterstitial) return
        isLoadingInterstitial = true
        InterstitialAd.load(
            context,
            INTERSTITIAL_AD_UNIT_ID,
            AdRequest.Builder().build(),
            object : InterstitialAdLoadCallback() {
                override fun onAdLoaded(ad: InterstitialAd) {
                    interstitialAd = ad
                    isLoadingInterstitial = false
                }
                override fun onAdFailedToLoad(error: LoadAdError) {
                    interstitialAd = null
                    isLoadingInterstitial = false
                }
            }
        )
    }

    class WebAppAdBridge(
        private val activity: Activity,
        private val webView: WebView
    ) {
        @JavascriptInterface
        fun isRewardedReady(): Boolean = rewardedAd != null

        @JavascriptInterface
        fun isInterstitialReady(): Boolean = interstitialAd != null

        @JavascriptInterface
        fun showInterstitialAd(@Suppress("UNUSED_PARAMETER") adUnitId: String, matchId: String) {
            activity.runOnUiThread {
                val ad = interstitialAd
                if (ad == null) {
                    loadNextInterstitialAd(activity)
                    notifyWeb("onNativeInterstitialAdFailed('$matchId', 'Interstitial not loaded')")
                    return@runOnUiThread
                }
                ad.fullScreenContentCallback = object : FullScreenContentCallback() {
                    override fun onAdDismissedFullScreenContent() {
                        interstitialAd = null
                        loadNextInterstitialAd(activity)
                        notifyWeb("onNativeInterstitialAdClosed('$matchId')")
                    }
                    override fun onAdFailedToShowFullScreenContent(err: AdError) {
                        interstitialAd = null
                        loadNextInterstitialAd(activity)
                        notifyWeb("onNativeInterstitialAdFailed('$matchId', '\${err.message}')")
                    }
                }
                ad.show(activity)
            }
        }

        @JavascriptInterface
        fun showRewardedAd(purpose: String, sessionToken: String) {
            activity.runOnUiThread {
                val ad = rewardedAd
                if (ad == null) {
                    notifyWeb("onNativeAdMobRewardFailed('$sessionToken', 'Rewarded video is still loading. Try again.')")
                    loadNextRewardedAd(activity)
                    return@runOnUiThread
                }

                val ssv = ServerSideVerificationOptions.Builder()
                    .setCustomData(sessionToken)
                    .build()
                ad.setServerSideVerificationOptions(ssv)

                var earned = false
                ad.fullScreenContentCallback = object : FullScreenContentCallback() {
                    override fun onAdDismissedFullScreenContent() {
                        rewardedAd = null
                        loadNextRewardedAd(activity)
                        if (!earned) {
                            notifyWeb("onNativeAdMobRewardClosed('$sessionToken', false)")
                        }
                    }
                    override fun onAdFailedToShowFullScreenContent(err: AdError) {
                        rewardedAd = null
                        loadNextRewardedAd(activity)
                        notifyWeb("onNativeAdMobRewardFailed('$sessionToken', '\${err.message}')")
                    }
                }

                ad.show(activity) { rewardItem ->
                    if (!processedTokens.contains(sessionToken)) {
                        processedTokens.add(sessionToken)
                        earned = true
                        val amount = if (purpose == "coins") 2 else rewardItem.amount
                        notifyWeb("onNativeAdMobRewardEarned('$sessionToken', '$purpose', $amount)")
                    }
                }
            }
        }

        @JavascriptInterface
        fun requestNativeAd(adUnitId: String) {
            val unit = if (adUnitId.isNotBlank()) adUnitId else NATIVE_ADVANCED_AD_UNIT_ID
            activity.runOnUiThread {
                val loader = AdLoader.Builder(activity, unit)
                    .forNativeAd { nativeAd ->
                        activeNativeAd?.destroy()
                        activeNativeAd = nativeAd
                        val payload = JSONObject().apply {
                            put("adId", "nat_" + System.currentTimeMillis())
                            put("headline", nativeAd.headline ?: "")
                            put("body", nativeAd.body ?: "")
                            put("advertiser", nativeAd.advertiser ?: "")
                            put("callToAction", nativeAd.callToAction ?: "Learn More")
                            put("iconUrl", nativeAd.icon?.uri?.toString() ?: "")
                        }
                        notifyWeb("onNativeAdvancedAdLoaded(\${JSONObject.quote(payload.toString())})")
                    }
                    .withAdListener(object : AdListener() {
                        override fun onAdFailedToLoad(err: LoadAdError) {
                            notifyWeb("onNativeAdvancedAdFailed(\${JSONObject.quote(err.message)})")
                        }
                    })
                    .withNativeAdOptions(NativeAdOptions.Builder().build())
                    .build()
                loader.loadAd(AdRequest.Builder().build())
            }
        }

        @JavascriptInterface
        fun trackNativeAdImpression(@Suppress("UNUSED_PARAMETER") adId: String) {}

        @JavascriptInterface
        fun performNativeAdClick(@Suppress("UNUSED_PARAMETER") adId: String) {
            activity.runOnUiThread {
                activeNativeAd?.performClick(android.os.Bundle())
            }
        }

        private fun notifyWeb(js: String) {
            webView.post { webView.evaluateJavascript(js, null) }
        }
    }
}`,
  },
  {
    title: '2. Capacitor MainActivity WebView Bridge',
    filename: 'android/app/src/main/java/com/hammad/puzzlesgame/MainActivity.kt',
    code: `// Registered inside Capacitor BridgeActivity:
this.bridge.webView.addJavascriptInterface(
    AdMobManager.WebAppAdBridge(this, this.bridge.webView),
    "AndroidAdMobBridge"
)
AdMobManager.initialize(this)`,
  },
  {
    title: '3. AndroidManifest.xml (Play Store, Uptodown, APKPure & Aptoide TV)',
    filename: 'android/app/src/main/AndroidManifest.xml',
    code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="com.google.android.gms.permission.AD_ID" />

    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />
    <uses-feature android:name="android.software.leanback" android:required="false" />

    <application
        android:allowBackup="false"
        android:banner="@drawable/tv_banner"
        android:icon="@mipmap/ic_launcher"
        android:label="Multiple Puzzle Game"
        android:supportsRtl="true"
        android:usesCleartextTraffic="false">

        <meta-data
            android:name="com.google.android.gms.ads.APPLICATION_ID"
            android:value="${ADMOB_APP_ID}" />
    </application>
</manifest>`,
  },
  {
    title: '4. Build & Package Signed Android APK / AAB',
    filename: 'Release Commands',
    code: `# 1. Build Production Web Bundle with Live Cloud API Origin
VITE_API_BASE_URL=https://ais-pre-r2l44dxxjedrjvfqcdjri6-1030213297061.asia-east1.run.app npm run build

# 2. Sync Web Assets to Capacitor Android Project
npx cap sync android

# 3. Build Release APK & Play Store App Bundle in android/
cd android
./gradlew clean assembleRelease bundleRelease`,
  },
];

export const AndroidKitScreen: React.FC<AndroidKitScreenProps> = ({ onBack }) => {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const handleCopy = async (idx: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx(null), 1600);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 h-14 flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Back"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="text-base font-bold">Android, TV &amp; Store Release Kit</h1>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-6 space-y-5">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h2 className="text-base font-bold">Store Distribution Rules Configured</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-600 dark:text-slate-300">
            <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
              <p className="font-bold text-slate-900 dark:text-white">Google Play Store</p>
              <p className="mt-0.5">Signed AAB, targetSdk 35+, AdMob AD_ID declaration, Data Safety &amp; account deletion ready.</p>
            </div>
            <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
              <p className="font-bold text-slate-900 dark:text-white">Uptodown</p>
              <p className="mt-0.5">Clean signed APK, HTTPS-only traffic, minimal permissions, verified package signature.</p>
            </div>
            <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
              <p className="font-bold text-slate-900 dark:text-white">APKPure</p>
              <p className="mt-0.5">Consistent developer keystore, standalone universal APK, offline-capable core gameplay.</p>
            </div>
            <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
              <p className="font-bold text-slate-900 dark:text-white">Aptoide TV</p>
              <p className="mt-0.5">Android TV Leanback launcher, optional touchscreen feature, D-Pad focus rings &amp; Back key support.</p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2.5">
          <h2 className="text-base font-bold">Google AdMob Android Units Configured</h2>
          <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 leading-relaxed">
            <p>
              <strong>AdMob App ID:</strong>{' '}
              <code className="font-mono font-bold text-amber-500">{ADMOB_APP_ID}</code>
            </p>
            <p>
              <strong>Banner Ad Unit ID:</strong>{' '}
              <code className="font-mono font-bold text-emerald-500">{ADMOB_BANNER_AD_UNIT_ID}</code>
            </p>
            <p>
              <strong>Rewarded Video Unit ID:</strong>{' '}
              <code className="font-mono font-bold text-blue-500">{ADMOB_REWARDED_AD_UNIT_ID}</code>
            </p>
            <p>
              The Banner Ad stays active across all screens, broken hearts trigger the Rewarded Video Ad, and game completion automatically plays the post-game ad.
            </p>
          </div>
        </div>

        {SNIPPETS.map((item, idx) => (
          <section key={item.filename} className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden text-slate-100">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold">{item.title}</h3>
                <p className="text-xs font-mono text-slate-400">{item.filename}</p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(idx, item.code)}
                className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5"
              >
                {copiedIdx === idx ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedIdx === idx ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-4 text-xs font-mono overflow-x-auto leading-relaxed text-slate-200">
              <code>{item.code}</code>
            </pre>
          </section>
        ))}
      </main>
    </div>
  );
};
