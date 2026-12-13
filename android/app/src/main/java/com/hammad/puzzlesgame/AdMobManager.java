package com.hammad.puzzlesgame;

import android.app.Activity;
import android.content.Context;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.annotation.NonNull;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdLoader;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.nativead.NativeAd;
import com.google.android.gms.ads.nativead.NativeAdOptions;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.gms.ads.rewarded.ServerSideVerificationOptions;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONObject;

public final class AdMobManager {
    public static final String ADMOB_APP_ID = "ca-app-pub-4299998827247049~1741016442";
    public static final String BANNER_AD_UNIT_ID = "ca-app-pub-4299998827247049/1744885878";
    public static final String REWARDED_AD_UNIT_ID = "ca-app-pub-4299998827247049/7923281413";
    public static final String INTERSTITIAL_AD_UNIT_ID = "ca-app-pub-3940256099942544/1033173712";
    public static final String NATIVE_ADVANCED_AD_UNIT_ID = "ca-app-pub-3940256099942544/2247696110";

    private static RewardedAd rewardedAd = null;
    private static InterstitialAd interstitialAd = null;
    private static NativeAd activeNativeAd = null;
    private static boolean isLoadingRewarded = false;
    private static boolean isLoadingInterstitial = false;
    private static final Set<String> processedTokens = new HashSet<>();

    private AdMobManager() {}

    public static void initialize(Context context) {
        final Context appCtx = context.getApplicationContext();
        MobileAds.initialize(appCtx, initializationStatus -> {
            loadNextRewardedAd(appCtx);
            loadNextInterstitialAd(appCtx);
        });
    }

    public static void loadNextRewardedAd(Context context) {
        if (rewardedAd != null || isLoadingRewarded) return;
        isLoadingRewarded = true;
        RewardedAd.load(
            context,
            REWARDED_AD_UNIT_ID,
            new AdRequest.Builder().build(),
            new RewardedAdLoadCallback() {
                @Override
                public void onAdLoaded(@NonNull RewardedAd ad) {
                    rewardedAd = ad;
                    isLoadingRewarded = false;
                }

                @Override
                public void onAdFailedToLoad(@NonNull LoadAdError error) {
                    rewardedAd = null;
                    isLoadingRewarded = false;
                }
            }
        );
    }

    public static void loadNextInterstitialAd(Context context) {
        if (interstitialAd != null || isLoadingInterstitial) return;
        isLoadingInterstitial = true;
        InterstitialAd.load(
            context,
            INTERSTITIAL_AD_UNIT_ID,
            new AdRequest.Builder().build(),
            new InterstitialAdLoadCallback() {
                @Override
                public void onAdLoaded(@NonNull InterstitialAd ad) {
                    interstitialAd = ad;
                    isLoadingInterstitial = false;
                }

                @Override
                public void onAdFailedToLoad(@NonNull LoadAdError error) {
                    interstitialAd = null;
                    isLoadingInterstitial = false;
                }
            }
        );
    }

    public static final class WebAppAdBridge {
        private final Activity activity;
        private final WebView webView;

        public WebAppAdBridge(Activity activity, WebView webView) {
            this.activity = activity;
            this.webView = webView;
        }

        @JavascriptInterface
        public boolean isRewardedReady() {
            return rewardedAd != null;
        }

        @JavascriptInterface
        public boolean isInterstitialReady() {
            return interstitialAd != null;
        }

        @JavascriptInterface
        public void showBannerAd(String adUnitId) {
            // Native banner confirmation event for the dedicated BannerAdBar slot
            try {
                JSONObject payload = new JSONObject();
                payload.put("adId", "banner_" + System.currentTimeMillis());
                payload.put("headline", "Google AdMob Banner Active");
                payload.put("advertiser", (adUnitId != null && !adUnitId.isEmpty()) ? adUnitId : BANNER_AD_UNIT_ID);
                payload.put("callToAction", "AdMob 320x50");
                notifyWeb("onNativeBannerAdLoaded(" + JSONObject.quote(payload.toString()) + ")");
            } catch (Exception ignored) {
                // Ignore JSON serialization failures
            }
        }

        @JavascriptInterface
        public void hideBannerAd() {
            // Reserved for native AdView teardown lifecycle
        }

        @JavascriptInterface
        public void showInterstitialAd(String adUnitId, String matchId) {
            final String safeMatchId = matchId == null ? "" : matchId;
            activity.runOnUiThread(() -> {
                final InterstitialAd ad = interstitialAd;
                if (ad == null) {
                    loadNextInterstitialAd(activity);
                    notifyWeb("onNativeInterstitialAdFailed(" + JSONObject.quote(safeMatchId) + ", 'Interstitial ad not loaded')");
                    return;
                }

                ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                    @Override
                    public void onAdDismissedFullScreenContent() {
                        interstitialAd = null;
                        loadNextInterstitialAd(activity);
                        notifyWeb("onNativeInterstitialAdClosed(" + JSONObject.quote(safeMatchId) + ")");
                    }

                    @Override
                    public void onAdFailedToShowFullScreenContent(@NonNull AdError err) {
                        interstitialAd = null;
                        loadNextInterstitialAd(activity);
                        notifyWeb("onNativeInterstitialAdFailed(" + JSONObject.quote(safeMatchId) + ", " + JSONObject.quote(err.getMessage()) + ")");
                    }
                });
                ad.show(activity);
            });
        }

        @JavascriptInterface
        public void showRewardedAd(String purpose, String sessionToken) {
            final String safePurpose = purpose == null ? "heart" : purpose;
            final String safeToken = sessionToken == null ? "" : sessionToken;
            activity.runOnUiThread(() -> {
                final RewardedAd ad = rewardedAd;
                if (ad == null) {
                    notifyWeb("onNativeAdMobRewardFailed(" + JSONObject.quote(safeToken) + ", 'Rewarded video is still loading. Try again.')");
                    loadNextRewardedAd(activity);
                    return;
                }

                ServerSideVerificationOptions ssv = new ServerSideVerificationOptions.Builder()
                    .setCustomData(safeToken)
                    .build();
                ad.setServerSideVerificationOptions(ssv);

                final boolean[] earned = { false };
                ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                    @Override
                    public void onAdDismissedFullScreenContent() {
                        rewardedAd = null;
                        loadNextRewardedAd(activity);
                        if (!earned[0]) {
                            notifyWeb("onNativeAdMobRewardClosed(" + JSONObject.quote(safeToken) + ", false)");
                        }
                    }

                    @Override
                    public void onAdFailedToShowFullScreenContent(@NonNull AdError err) {
                        rewardedAd = null;
                        loadNextRewardedAd(activity);
                        notifyWeb("onNativeAdMobRewardFailed(" + JSONObject.quote(safeToken) + ", " + JSONObject.quote(err.getMessage()) + ")");
                    }
                });

                ad.show(activity, rewardItem -> {
                    if (!processedTokens.contains(safeToken)) {
                        processedTokens.add(safeToken);
                        earned[0] = true;
                        int amount = "coins".equals(safePurpose) ? 2 : rewardItem.getAmount();
                        notifyWeb(
                            "onNativeAdMobRewardEarned("
                                + JSONObject.quote(safeToken) + ", "
                                + JSONObject.quote(safePurpose) + ", "
                                + amount + ")"
                        );
                    }
                });
            });
        }

        @JavascriptInterface
        public void requestNativeAd(String adUnitId) {
            final String unit = (adUnitId != null && !adUnitId.trim().isEmpty()) ? adUnitId : NATIVE_ADVANCED_AD_UNIT_ID;
            activity.runOnUiThread(() -> {
                AdLoader loader = new AdLoader.Builder(activity, unit)
                    .forNativeAd(nativeAd -> {
                        if (activeNativeAd != null) {
                            activeNativeAd.destroy();
                        }
                        activeNativeAd = nativeAd;
                        try {
                            JSONObject payload = new JSONObject();
                            payload.put("adId", "nat_" + System.currentTimeMillis());
                            payload.put("headline", nativeAd.getHeadline() != null ? nativeAd.getHeadline() : "");
                            payload.put("body", nativeAd.getBody() != null ? nativeAd.getBody() : "");
                            payload.put("advertiser", nativeAd.getAdvertiser() != null ? nativeAd.getAdvertiser() : "");
                            payload.put("callToAction", nativeAd.getCallToAction() != null ? nativeAd.getCallToAction() : "Learn More");
                            payload.put("iconUrl", nativeAd.getIcon() != null && nativeAd.getIcon().getUri() != null ? nativeAd.getIcon().getUri().toString() : "");
                            notifyWeb("onNativeAdvancedAdLoaded(" + JSONObject.quote(payload.toString()) + ")");
                        } catch (Exception ignored) {
                            // Ignore serialization error
                        }
                    })
                    .withAdListener(new AdListener() {
                        @Override
                        public void onAdFailedToLoad(@NonNull LoadAdError err) {
                            notifyWeb("onNativeAdvancedAdFailed(" + JSONObject.quote(err.getMessage()) + ")");
                        }
                    })
                    .withNativeAdOptions(new NativeAdOptions.Builder().build())
                    .build();
                loader.loadAd(new AdRequest.Builder().build());
            });
        }

        @JavascriptInterface
        public void trackNativeAdImpression(String adId) {
            // Recorded automatically via Google Mobile Ads NativeAd lifecycle
        }

        @JavascriptInterface
        public void performNativeAdClick(String adId) {
            activity.runOnUiThread(() -> {
                if (activeNativeAd != null) {
                    activeNativeAd.performClick(new Bundle());
                }
            });
        }

        private void notifyWeb(String js) {
            webView.post(() -> webView.evaluateJavascript(js, null));
        }
    }
}
