export const ADMOB_APP_ID = 'ca-app-pub-4299998827247049~1741016442';
export const ADMOB_BANNER_AD_UNIT_ID = 'ca-app-pub-4299998827247049/1744885878';
export const ADMOB_REWARDED_AD_UNIT_ID = 'ca-app-pub-4299998827247049/7923281413';

export const ADMOB_NATIVE_ADVANCED_TEST_UNIT_ID = 'ca-app-pub-3940256099942544/2247696110';
export const ADMOB_INTERSTITIAL_TEST_UNIT_ID = 'ca-app-pub-3940256099942544/1033173712';
export const ADMOB_REWARDED_TEST_UNIT_ID = ADMOB_REWARDED_AD_UNIT_ID;

export interface NativeAdvancedAdPayload {
  adId: string;
  headline: string;
  body: string;
  advertiser?: string;
  callToAction: string;
  iconUrl?: string;
  mediaUrl?: string;
}

export interface BannerAdPayload {
  adId: string;
  headline: string;
  advertiser?: string;
  callToAction?: string;
}

export interface AndroidAdMobBridge {
  isRewardedReady?: () => boolean;
  showRewardedAd?: (purpose: string, sessionToken: string) => void;
  isInterstitialReady?: () => boolean;
  showInterstitialAd?: (adUnitId: string, matchId: string) => void;
  showBannerAd?: (adUnitId: string) => void;
  hideBannerAd?: () => void;
  requestNativeAd?: (adUnitId: string) => void;
  trackNativeAdImpression?: (adId: string) => void;
  performNativeAdClick?: (adId: string) => void;
}

declare global {
  interface Window {
    AndroidAdMobBridge?: AndroidAdMobBridge;
    onNativeAdMobRewardEarned?: (sessionToken: string, purpose: string, amount: number) => void;
    onNativeAdMobRewardClosed?: (sessionToken: string, earned: boolean) => void;
    onNativeAdMobRewardFailed?: (sessionToken: string, reason: string) => void;
    onNativeInterstitialAdClosed?: (matchId: string) => void;
    onNativeInterstitialAdFailed?: (matchId: string, reason: string) => void;
    onNativeBannerAdLoaded?: (payloadJson: string) => void;
    onNativeBannerAdFailed?: (reason: string) => void;
    onNativeAdvancedAdLoaded?: (payloadJson: string) => void;
    onNativeAdvancedAdFailed?: (reason: string) => void;
  }
}
