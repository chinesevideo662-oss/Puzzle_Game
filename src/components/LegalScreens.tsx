import React from 'react';
import { ChevronLeft } from 'lucide-react';

interface LegalScreenProps {
  mode: 'privacy' | 'terms';
  onBack: () => void;
}

export const LegalScreen: React.FC<LegalScreenProps> = ({ mode, onBack }) => {
  const isPrivacy = mode === 'privacy';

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
        <h1 className="text-base font-bold">
          {isPrivacy ? 'Privacy Policy' : 'Terms & Conditions'}
        </h1>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-6">
        <article className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
              {isPrivacy ? 'Privacy Policy — Multiple Puzzle Game' : 'Terms & Conditions — Multiple Puzzle Game'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Studio: Lord Studio (made by Hammad) · Distribution: Google Play Store, Uptodown, APKPure &amp; Aptoide TV · Effective: December 2026
            </p>
          </div>

          {isPrivacy ? (
            <>
              <section className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">1. Data Collection &amp; Google Play Data Safety</h3>
                <p>
                  You can play offline puzzle and arcade modes without creating an account. When you sign in with Google or Email to unlock Friends and Online Multiplayer, we store your permanent Player UID (PGxxxxxx), username, avatar, XP, coins, match stats, and (in an isolated private record) your email address solely for account sync and friend matchmaking.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">2. Minimal Permissions &amp; Transparent Analytics</h3>
                <p>
                  The Android &amp; Android TV package uses only standard network permissions (INTERNET, ACCESS_NETWORK_STATE, and Google Advertising ID for AdMob). We never request GPS location, camera, microphone, SMS, contacts, or external storage permissions, and never sell personal data. When analytics consent is enabled in Settings, we log pseudonymous match events and server-derived country metrics.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">3. Google AdMob Advertising Disclosure</h3>
                <p>
                  This app displays Google AdMob banner ads, optional rewarded video ads (to restore hearts, earn coins, or unlock hints), and automatic post-match ads on supported screens. Ad personalization and consent choices follow Google Play, Uptodown, APKPure, and Aptoide TV advertising guidelines.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">4. Children&apos;s Privacy, Account Deletion &amp; Contact</h3>
                <p>
                  This game is intended for general audiences (13+) and does not knowingly collect personal data from children under 13 without verified parental consent. You can opt out of analytics or submit a full data/account deletion request anytime in Settings, or email hammad.puzzles.support@gmail.com.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">1. Licensed Distribution &amp; Catalog</h3>
                <p>
                  Multiple Puzzle Game by Lord Studio offers 39 puzzle, board, sports, and arcade mini-games—including 28 online multiplayer &amp; Play With Friends titles—distributed officially for Android mobile and Android TV via Google Play Store, Uptodown, APKPure, and Aptoide TV.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">2. Virtual Coins, Hearts, Hints &amp; Fair Play</h3>
                <p>
                  Coins, Hearts, XP, and Hints are virtual in-game items with zero monetary or real-money gambling value. Players agree not to tamper with ad verification, manipulate match rooms, or abuse friend invitations.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">3. Intellectual Property &amp; Signed Builds</h3>
                <p>
                  All original game code, graphics, and Lord Studio branding belong to made by Hammad (Dwebd Hamad). Official releases are cryptographically signed with the same developer certificate across Google Play Store (AAB), Uptodown, APKPure, and Aptoide TV (APK).
                </p>
              </section>
            </>
          )}
        </article>
      </main>
    </div>
  );
};
