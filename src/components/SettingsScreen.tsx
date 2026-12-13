import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  FileText,
  Globe,
  Info,
  Mail,
  Moon,
  Music,
  Shield,
  Smartphone,
  Sun,
  Trash2,
  Volume2,
} from 'lucide-react';
import { LanguageCode, PlayerProgress, ThemeMode } from '../types/game';

interface SettingsScreenProps {
  progress: PlayerProgress;
  onBack: () => void;
  onToggleSound: () => void;
  onToggleMusic: () => void;
  onToggleVibration: () => void;
  onChangeLanguage: (lang: LanguageCode) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onToggleAnalyticsConsent: () => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
  onOpenAndroidKit: () => void;
  onResetProgress: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  progress,
  onBack,
  onToggleSound,
  onToggleMusic,
  onToggleVibration,
  onChangeLanguage,
  onChangeTheme,
  onToggleAnalyticsConsent,
  onOpenPrivacy,
  onOpenTerms,
  onOpenAndroidKit,
  onResetProgress,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Back"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <h1 className="text-base font-bold">Settings</h1>
        </div>
        <span className="text-xs font-medium text-slate-500 tabular-nums">v2.0.0</span>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-6 space-y-5">
        {/* Audio, Vibration & Display */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-xs font-bold text-slate-500 dark:text-slate-400">Audio, Haptics &amp; Display</h2>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Volume2 className="w-5 h-5 text-blue-500" />
                <div>
                  <p className="text-sm font-semibold">Sound Effects</p>
                  <p className="text-xs text-slate-500">Tap, pour, pop, and victory chimes</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={progress.settings.soundEnabled}
                onClick={onToggleSound}
                className={`w-12 h-7 rounded-full p-1 transition-colors ${
                  progress.settings.soundEnabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    progress.settings.soundEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Music className="w-5 h-5 text-indigo-500" />
                <div>
                  <p className="text-sm font-semibold">Music</p>
                  <p className="text-xs text-slate-500">Calm ambient puzzle melody</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={progress.settings.musicEnabled}
                onClick={onToggleMusic}
                className={`w-12 h-7 rounded-full p-1 transition-colors ${
                  progress.settings.musicEnabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    progress.settings.musicEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Smartphone className="w-5 h-5 text-emerald-500" />
                <div>
                  <p className="text-sm font-semibold">Vibration</p>
                  <p className="text-xs text-slate-500">Haptic feedback on mobile devices</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={progress.settings.vibrationEnabled}
                onClick={onToggleVibration}
                className={`w-12 h-7 rounded-full p-1 transition-colors ${
                  progress.settings.vibrationEnabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    progress.settings.vibrationEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {progress.settings.theme === 'dark' ? (
                  <Moon className="w-5 h-5 text-cyan-400" />
                ) : (
                  <Sun className="w-5 h-5 text-amber-500" />
                )}
                <div>
                  <p className="text-sm font-semibold">Theme</p>
                  <p className="text-xs text-slate-500">Dark gaming or Light mode</p>
                </div>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                {(['dark', 'light'] as ThemeMode[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onChangeTheme(t)}
                    className={`px-3 py-1 text-xs font-bold rounded-lg capitalize ${
                      progress.settings.theme === t
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Globe className="w-5 h-5 text-sky-500" />
                <div>
                  <p className="text-sm font-semibold">Language</p>
                  <p className="text-xs text-slate-500">Interface display language</p>
                </div>
              </div>
              <select
                value={progress.settings.language}
                onChange={(e) => onChangeLanguage(e.target.value as LanguageCode)}
                className="min-h-[36px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
                aria-label="Language selection"
              >
                <option value="en">English</option>
                <option value="es">Español</option>
                <option value="ur">اردو (Urdu)</option>
                <option value="ar">العربية (Arabic)</option>
              </select>
            </div>
          </div>
        </section>

        {/* Privacy, Consent & Legal */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-xs font-bold text-slate-500 dark:text-slate-400">Privacy &amp; Legal</h2>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Gameplay Analytics Consent</p>
                <p className="text-xs text-slate-500">Allow pseudonymous session &amp; country stats</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={progress.settings.analyticsConsent}
                onClick={onToggleAnalyticsConsent}
                className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 ${
                  progress.settings.analyticsConsent ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    progress.settings.analyticsConsent ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenPrivacy}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left"
            >
              <div className="flex items-center gap-3">
                <Shield className="w-5 h-5 text-emerald-500" />
                <span className="text-sm font-semibold">Privacy Policy</span>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={onOpenTerms}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left"
            >
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-amber-500" />
                <span className="text-sm font-semibold">Terms &amp; Conditions</span>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          </div>
        </section>

        {/* About & Native Mobile Build Kit */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <div className="px-4 py-3.5 flex items-start gap-3">
              <Info className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold">About the App</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Multiple Puzzle Game by Lord Studio (made by Hammad) — 39 puzzle, board, sports &amp; arcade games with 28 online multiplayer &amp; Friends modes.
                </p>
              </div>
            </div>

            <div className="px-4 py-3.5 flex items-start gap-3">
              <Mail className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold">Support Contact</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  hammad.puzzles.support@gmail.com
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenAndroidKit}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left"
            >
              <div className="flex items-center gap-3">
                <Code2 className="w-5 h-5 text-blue-500" />
                <div>
                  <p className="text-sm font-semibold">Store Release &amp; AdMob SDK Kit</p>
                  <p className="text-xs text-slate-500">
                    Google Play Store, Uptodown, APKPure &amp; Aptoide TV compliance + Kotlin bridge
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </button>
          </div>
        </section>

        {/* Reset Progress */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-rose-500/30 p-4">
          {!confirmReset ? (
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold">Reset Progress &amp; Data</p>
                <p className="text-xs text-slate-500">Erase local scores, coins, and submit deletion request if signed in.</p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-[40px] px-3.5 rounded-xl bg-rose-500/15 text-rose-500 text-xs font-bold flex items-center gap-1.5 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs font-semibold text-rose-500">
                Confirm resetting all local progress and stats?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onResetProgress();
                    setConfirmReset(false);
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[40px] px-4 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
