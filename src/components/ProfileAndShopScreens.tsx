import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  Award,
  Check,
  ChevronLeft,
  Coins,
  Copy,
  Edit3,
  Heart,
  History,
  Lightbulb,
  LogOut,
  Play,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { GameKey, PlayerProgress, RewardPurpose } from '../types/game';
import { computeCompletedLevelsCount, computeTotalScore } from '../utils/storage';
import { PlayerDirectoryEntry } from '../lib/multiplayerService';
import { EditProfileModal, PlayerAuthCard } from './FriendsAndNotificationsScreens';

interface ProfileScreenProps {
  progress: PlayerProgress;
  cloudUser: User | null;
  playerIdentity: PlayerDirectoryEntry | null;
  friendsCount: number;
  isAdminUser?: boolean;
  googleLoading?: boolean;
  googleError?: string;
  onBack: () => void;
  onOpenFriends: () => void;
  onOpenSettings: () => void;
  onOpenAdminPanel?: () => void;
  onGoogleSignIn: () => void;
  onSignOut: () => void;
  onProfileUpdated: (name: string, avatarUrl: string) => void;
}

const ACHIEVEMENTS_CATALOG: { id: string; title: string; desc: string }[] = [
  { id: 'first_win', title: 'First Victory', desc: 'Complete or win your first puzzle match' },
  { id: 'arrow_10', title: 'Pathfinder', desc: 'Clear 10 Arrow Puzzle levels' },
  { id: 'blocky_500', title: 'Block Blaster', desc: 'Score 500+ in Block Puzzle' },
  { id: 'chess_win', title: 'Grand Tactician', desc: 'Win a game of Chess Pro' },
  { id: 'panda_stage5', title: 'Bubble Master', desc: 'Reach Stage 5 in Bubble Shooter' },
  { id: 'match3_5', title: 'Gem Collector', desc: 'Clear Stage 5 in Match 3 Gems' },
  { id: 'memory_5', title: 'Sharp Mind', desc: 'Clear Stage 5 in Memory Match' },
];

const GAME_NAMES: Record<GameKey, string> = {
  arrow: 'Arrow Puzzle',
  chess: 'Chess Pro',
  tictactoe: 'Tik Tak Toe',
  blocky: 'Block Puzzle',
  freekey: 'Free the Key',
  panda: 'Bubble Shooter',
  watersort: 'Water Sort',
  match3: 'Match 3 Gems',
  sliding: 'Sliding Puzzle',
  jigsaw: 'Jigsaw Puzzle',
  memory: 'Memory Match',
  slingpuck: '2 Player Sling Puck',
  cornhole: '2 Player Cornhole',
  carrom: 'Carrom',
  dotsboxes: 'Dots and Boxes',
  tennis: '2 Player Tennis',
  airhockey: 'Air Hockey',
  fruitmerge: 'Fruit Merge',
  slotcars: 'Slot Cars',
  basketball: '2 Player Basketball',
  snooker: 'Snooker',
  snakes: 'Snakes',
  pinball: 'Pinball',
  racingcars: 'Racing Cars',
  tanks: 'Tanks',
  fourinarow: '4 in a Row',
  trafficjam: 'Traffic Jam',
  handslap: 'Hand Slap',
  pool: 'Pool',
  rps: 'Rock Paper Scissors',
  minigolf: 'Mini Golf',
  shipbattle: 'Ship Battle',
  lastsashimi: 'The Last Sashimi',
  starcatcher: 'Star Catcher',
  seabattle: 'Sea Battle',
  pingpong: 'Ping Pong',
  spinwar: 'Spin War',
  knifethrower: 'Knife Thrower',
  pulltherope: 'Pull the Rope',
};

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  progress,
  cloudUser,
  playerIdentity,
  friendsCount,
  isAdminUser = false,
  googleLoading = false,
  googleError = '',
  onBack,
  onOpenFriends,
  onOpenSettings,
  onOpenAdminPanel,
  onGoogleSignIn,
  onSignOut,
  onProfileUpdated,
}) => {
  const [copiedUid, setCopiedUid] = useState(false);
  const [editing, setEditing] = useState(false);

  const playerLevel = Math.floor(progress.xp / 250) + 1;
  const xpIntoLevel = progress.xp % 250;

  const totalPlayedLocal = (Object.values(progress.gameStats) as { matchesPlayed: number }[]).reduce(
    (sum, s) => sum + (s?.matchesPlayed || 0),
    0
  );
  const totalWonLocal = (Object.values(progress.gameStats) as { matchesWon: number }[]).reduce(
    (sum, s) => sum + (s?.matchesWon || 0),
    0
  );
  const totalLostLocal = Math.max(0, totalPlayedLocal - totalWonLocal);

  const handleCopyUid = () => {
    if (!playerIdentity?.playerUid) return;
    navigator.clipboard?.writeText(playerIdentity.playerUid).catch(() => {});
    setCopiedUid(true);
    window.setTimeout(() => setCopiedUid(false), 1800);
  };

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
          <h1 className="text-base font-bold">Player Profile &amp; Stats</h1>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="min-h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold flex items-center gap-1.5"
        >
          <Settings className="w-4 h-4" />
          <span>Settings</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-5 space-y-5">
        {!cloudUser && (
          <PlayerAuthCard
            onGoogleSignIn={onGoogleSignIn}
            googleLoading={googleLoading}
            googleError={googleError}
            title="Login / Sign Up for Player UID"
          />
        )}

        {/* Account, Avatar & Permanent Player UID Card */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                <img
                  src={
                    playerIdentity?.avatarUrl ||
                    cloudUser?.photoURL ||
                    'https://api.dicebear.com/9.x/bottts-neutral/svg?seed=Player'
                  }
                  alt="Player avatar"
                  className="w-16 h-16 rounded-2xl bg-slate-200 dark:bg-slate-800 object-cover border-2 border-blue-500/40"
                />
                <span
                  className={`absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase border-2 border-white dark:border-slate-900 ${
                    cloudUser ? 'bg-emerald-500 text-slate-950' : 'bg-slate-400 text-slate-950'
                  }`}
                >
                  {cloudUser ? 'Online' : 'Guest'}
                </span>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-bold text-blue-600 dark:text-cyan-400">
                  Level {playerLevel} · {progress.xp} XP
                </p>
                <h2 className="text-xl font-extrabold">
                  {playerIdentity?.displayName || cloudUser?.displayName || progress.displayName}
                </h2>
                {playerIdentity ? (
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-500 dark:text-amber-300 font-mono text-xs font-black">
                      UID: {playerIdentity.playerUid}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyUid}
                      className="text-xs font-bold text-blue-500 hover:underline flex items-center gap-1"
                    >
                      {copiedUid ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedUid ? 'Copied!' : 'Copy My UID'}</span>
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sign in above to claim your permanent PGxxxxxx UID
                  </p>
                )}
                <div className="w-48 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden mt-1">
                  <div
                    className="h-full bg-blue-600 rounded-full"
                    style={{ width: `${Math.round((xpIntoLevel / 250) * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            {cloudUser && (
              <div className="flex flex-wrap items-center gap-2">
                {playerIdentity && (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Profile</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSignOut}
                  className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logout</span>
                </button>
              </div>
            )}
          </div>

          {/* Summary Stat Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-center">
            <div className="rounded-2xl bg-slate-100 dark:bg-slate-950 p-3">
              <p className="text-[11px] text-slate-500">Games Played</p>
              <p className="text-lg font-black tabular-nums">{totalPlayedLocal}</p>
            </div>
            <div className="rounded-2xl bg-slate-100 dark:bg-slate-950 p-3">
              <p className="text-[11px] text-slate-500">Wins / Losses</p>
              <p className="text-lg font-black tabular-nums text-emerald-500">
                {totalWonLocal} <span className="text-rose-400 text-sm">/ {totalLostLocal}</span>
              </p>
            </div>
            <div className="rounded-2xl bg-slate-100 dark:bg-slate-950 p-3">
              <p className="text-[11px] text-slate-500">Total Score</p>
              <p className="text-lg font-black tabular-nums text-amber-500">
                {computeTotalScore(progress).toLocaleString()}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-100 dark:bg-slate-950 p-3">
              <p className="text-[11px] text-slate-500">Friends</p>
              <p className="text-lg font-black tabular-nums text-blue-500">{friendsCount}</p>
            </div>
          </div>

          {/* Quick Friends & Invite Action Row */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenFriends}
              className="flex-1 min-h-[42px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold flex items-center justify-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              <span>Invite Friend / Add by UID</span>
            </button>
            <button
              type="button"
              onClick={onOpenFriends}
              className="flex-1 min-h-[42px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-extrabold flex items-center justify-center gap-2"
            >
              <Users className="w-4 h-4 text-sky-500" />
              <span>My Friends ({friendsCount})</span>
            </button>
            {isAdminUser && onOpenAdminPanel && (
              <button
                type="button"
                onClick={onOpenAdminPanel}
                className="w-full min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 text-slate-950 text-xs font-black flex items-center justify-center gap-2 shadow-md"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Admin Panel</span>
              </button>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Completed Puzzle Levels: {computeCompletedLevelsCount(progress)}
          </p>
        </section>

        {/* Achievements */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold">Achievement Badges</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {ACHIEVEMENTS_CATALOG.map((ach) => {
              const unlocked = progress.achievements.includes(ach.id);
              return (
                <div
                  key={ach.id}
                  className={`rounded-xl p-3 border ${
                    unlocked
                      ? 'bg-amber-500/10 border-amber-500/40'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 opacity-60'
                  }`}
                >
                  <p className="text-xs font-bold">{ach.title}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{ach.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Per-Game Statistics */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-bold">All 39 Games Statistics</h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-96 overflow-y-auto pr-1">
            {(Object.keys(GAME_NAMES) as GameKey[]).map((gk) => {
              const st = progress.gameStats[gk] || { matchesPlayed: 0, matchesWon: 0, bestScore: 0 };
              return (
                <div key={gk} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="font-semibold">{GAME_NAMES[gk]}</span>
                  <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{st.matchesPlayed} played</span>
                    <span>{st.matchesWon} won</span>
                    <span className="font-bold text-slate-900 dark:text-white">Best {st.bestScore}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Recent History */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-400" />
            <h3 className="text-sm font-bold">Recent Game History</h3>
          </div>
          {progress.gameHistory.length === 0 ? (
            <p className="text-xs text-slate-500">No completed matches recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {progress.gameHistory.slice(0, 12).map((h) => (
                <div key={h.id} className="py-2 flex items-center justify-between">
                  <div>
                    <span className="font-semibold">{h.title}</span>
                    <span className="text-slate-400 ml-2 capitalize">· {h.result}</span>
                  </div>
                  <span className="font-bold tabular-nums">{h.score} pts</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {editing && cloudUser && playerIdentity && (
        <EditProfileModal
          cloudUser={cloudUser}
          playerIdentity={playerIdentity}
          onClose={() => setEditing(false)}
          onSaved={onProfileUpdated}
        />
      )}
    </div>
  );
};

interface CoinShopScreenProps {
  coins: number;
  hearts: number;
  hints: number;
  onBack: () => void;
  onOpenRewardedAd: (purpose: RewardPurpose) => void;
  onBuyUtilityWithCoins: (item: 'heart' | 'hint', cost: number) => void;
}

export const CoinShopScreen: React.FC<CoinShopScreenProps> = ({
  coins,
  hearts,
  hints,
  onBack,
  onOpenRewardedAd,
  onBuyUtilityWithCoins,
}) => {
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
          <h1 className="text-base font-bold">Coin Shop &amp; Free Rewards</h1>
        </div>
        <div className="px-3 py-1 rounded-xl bg-amber-500/15 text-amber-500 text-xs font-extrabold tabular-nums flex items-center gap-1.5">
          <Coins className="w-4 h-4" />
          <span>{coins}</span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-5 space-y-5">
        <section className="rounded-3xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
          <div>
            <p className="text-xs font-semibold text-emerald-100">Optional Rewarded Video (Android AdMob)</p>
            <h2 className="text-xl font-extrabold mt-0.5">WATCH AD &amp; GET 2 FREE COINS</h2>
            <p className="text-xs text-emerald-50/90 mt-1">
              100% optional. Rewards are credited strictly after AdMob confirms completion.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenRewardedAd('coins')}
            className="min-h-[46px] px-5 rounded-xl bg-white text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 shrink-0"
          >
            <Play className="w-4 h-4 fill-slate-950" />
            <span>WATCH AD</span>
          </button>
        </section>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-blue-500" />
            <h3 className="text-sm font-bold">Exchange Earned Coins</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Heart className="w-6 h-6 text-rose-500 fill-rose-500" />
                <div>
                  <p className="text-sm font-bold">+1 Heart</p>
                  <p className="text-xs text-slate-500">Current: {hearts}/5</p>
                </div>
              </div>
              <button
                type="button"
                disabled={coins < 50 || hearts >= 5}
                onClick={() => onBuyUtilityWithCoins('heart', 50)}
                className="min-h-[38px] px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-bold"
              >
                50 Coins
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Lightbulb className="w-6 h-6 text-amber-400" />
                <div>
                  <p className="text-sm font-bold">+1 Hint</p>
                  <p className="text-xs text-slate-500">Current: {hints}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={coins < 30}
                onClick={() => onBuyUtilityWithCoins('hint', 30)}
                className="min-h-[38px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-bold"
              >
                30 Coins
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
