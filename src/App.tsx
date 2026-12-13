import { useCallback, useEffect, useRef, useState } from 'react';
import { getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut, User } from 'firebase/auth';
import { AdminDashboard } from './components/AdminDashboard';
import { AirHockeyGame } from './components/AirHockeyGame';
import { AndroidKitScreen } from './components/AndroidKitScreen';
import { ArrowPuzzleGame } from './components/ArrowPuzzleGame';
import { ArrowPuzzleLevels } from './components/ArrowPuzzleLevels';
import { BannerAdBar } from './components/BannerAdBar';
import { BasketballGame } from './components/BasketballGame';
import { BlockyBlastGame } from './components/BlockyBlastGame';
import { buildInitialCarromRoomPayload, CarromGame } from './components/CarromGame';
import { ChessProGame } from './components/ChessProGame';
import { CornholeGame } from './components/CornholeGame';
import { DotsAndBoxesGame } from './components/DotsAndBoxesGame';
import { FourInARowGame } from './components/FourInARowGame';
import { FreeKeyGame } from './components/FreeKeyGame';
import { FriendsScreen, NotificationsScreen } from './components/FriendsAndNotificationsScreens';
import { FruitMergeGame } from './components/FruitMergeGame';
import { HandSlapGame } from './components/HandSlapGame';
import { HomeScreen } from './components/HomeScreen';
import { InterstitialAdModal } from './components/InterstitialAdModal';
import { JigsawPuzzleGame } from './components/JigsawPuzzleGame';
import { KnifeThrowerGame } from './components/KnifeThrowerGame';
import { LastSashimiGame } from './components/LastSashimiGame';
import { LegalScreen } from './components/LegalScreens';
import { Match3Game } from './components/Match3Game';
import { MemoryMatchGame } from './components/MemoryMatchGame';
import { MiniGolfGame } from './components/MiniGolfGame';
import { PandaBubbleGame } from './components/PandaBubbleGame';
import { PinballGame } from './components/PinballGame';
import { PingPongGame } from './components/PingPongGame';
import { PoolGame } from './components/PoolGame';
import { CoinShopScreen, ProfileScreen } from './components/ProfileAndShopScreens';
import { PullTheRopeGame } from './components/PullTheRopeGame';
import { RacingCarsGame } from './components/RacingCarsGame';
import { ADMOB_REWARDED_TEST_UNIT_ID, RewardedAdModal } from './components/RewardedAdModal';
import { RockPaperScissorsGame } from './components/RockPaperScissorsGame';
import { SeaBattleGame } from './components/SeaBattleGame';
import { SettingsScreen } from './components/SettingsScreen';
import { ShipBattleGame } from './components/ShipBattleGame';
import { SlidingPuzzleGame } from './components/SlidingPuzzleGame';
import { SlingPuckGame } from './components/SlingPuckGame';
import { SlotCarsGame } from './components/SlotCarsGame';
import { SnakesGame } from './components/SnakesGame';
import { buildInitialSnookerRoomPayload, SnookerGame } from './components/SnookerGame';
import { SpinWarGame } from './components/SpinWarGame';
import { SplashScreen } from './components/SplashScreen';
import { StarCatcherGame } from './components/StarCatcherGame';
import { TanksGame } from './components/TanksGame';
import { TennisGame } from './components/TennisGame';
import { TicTacToeGame } from './components/TicTacToeGame';
import { TrafficJamGame } from './components/TrafficJamGame';
import { WaterSortGame } from './components/WaterSortGame';
import { WaterSortLevels } from './components/WaterSortLevels';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  EventType,
  GameId,
  heartbeatCloudSession,
  logCloudGameEvent,
  recordRewardTransaction,
  startCloudSession,
  submitDeletionRequest,
  syncUserProfileToCloud,
} from './lib/firestoreService';
import {
  createMatchRoomAndInvite,
  ensurePermanentPlayerIdentity,
  fetchActiveRoomsForUser,
  FriendRequestRecord,
  FriendshipRecord,
  GameInvitationRecord,
  GameRoomRecord,
  lookupPlayerByUid,
  PlayerDirectoryEntry,
  PlayerNotificationRecord,
  recordOnlineMatchStats,
  respondToGameInvite,
  setMyOnlineStatus,
  subscribeIncomingFriendRequests,
  subscribeIncomingGameInvites,
  subscribeMyFriendships,
  subscribeNotifications,
  subscribeOutgoingFriendRequests,
} from './lib/multiplayerService';
import { GlobalGameInvitePopup, PlayWithFriendsModal } from './components/OnlineRoomShell';
import { isMultiplayerGame } from './utils/gamesCatalog';
import {
  AppScreen,
  GameKey,
  LanguageCode,
  OnlineMultiplayerProps,
  PlayerProgress,
  RewardPurpose,
  ThemeMode,
} from './types/game';
import { TOTAL_ARROW_LEVELS } from './utils/arrowGenerator';
import { InterstitialPolicyController, isInterstitialAdReady } from './utils/adPolicy';
import { apiUrl } from './utils/apiBase';
import { soundEngine } from './utils/sound';
import {
  clearAllProgress,
  computeCompletedLevelsCount,
  computeTotalScore,
  loadProgress,
  saveProgress,
} from './utils/storage';

function detectAdminPortalRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return path === '/admin' || path.startsWith('/admin/') || params.get('portal') === 'admin';
}

function screenToGameId(s: AppScreen): GameId | null {
  switch (s) {
    case 'puzzle-levels':
    case 'puzzle-play':
      return 'arrow';
    case 'watersort-levels':
    case 'watersort-play':
      return 'watersort';
    case 'chess':
    case 'tictactoe':
    case 'blocky':
    case 'freekey':
    case 'panda':
    case 'match3':
    case 'sliding':
    case 'jigsaw':
    case 'memory':
    case 'slingpuck':
    case 'cornhole':
    case 'carrom':
    case 'dotsboxes':
    case 'tennis':
    case 'airhockey':
    case 'fruitmerge':
    case 'slotcars':
    case 'basketball':
    case 'snooker':
    case 'snakes':
    case 'pinball':
    case 'racingcars':
    case 'tanks':
    case 'fourinarow':
    case 'trafficjam':
    case 'handslap':
    case 'pool':
    case 'rps':
    case 'minigolf':
    case 'shipbattle':
    case 'lastsashimi':
    case 'starcatcher':
    case 'seabattle':
    case 'pingpong':
    case 'spinwar':
    case 'knifethrower':
    case 'pulltherope':
      return s;
    default:
      return null;
  }
}

function gameKeyToScreen(gameType: GameKey): AppScreen {
  if (gameType === 'arrow') return 'puzzle-levels';
  if (gameType === 'watersort') return 'watersort-levels';
  return gameType;
}

function computeAchievements(p: PlayerProgress, anyWin: boolean): string[] {
  const next = new Set(p.achievements);
  if (anyWin) next.add('first_win');
  if (Object.keys(p.puzzleCompleted).length >= 10) next.add('arrow_10');
  if (p.blockyBestScore >= 500) next.add('blocky_500');
  if (p.gameStats.chess.matchesWon >= 1) next.add('chess_win');
  if (p.pandaUnlockedLevel >= 5) next.add('panda_stage5');
  if (p.match3UnlockedLevel >= 5) next.add('match3_5');
  if (p.memoryUnlockedLevel >= 5) next.add('memory_5');
  return Array.from(next);
}

export default function App() {
  const [isAdminRoute] = useState<boolean>(() => detectAdminPortalRoute());
  if (isAdminRoute) {
    return <AdminDashboard />;
  }
  return <PlayerApplication />;
}

function PlayerApplication() {
  const [progress, setProgress] = useState<PlayerProgress>(() => loadProgress());
  const [screen, setScreen] = useState<AppScreen>('splash');
  const [previousScreen, setPreviousScreen] = useState<AppScreen>('home');
  const [activePuzzleLevel, setActivePuzzleLevel] = useState<number>(() => loadProgress().puzzleUnlockedLevel);
  const [activeWaterLevel, setActiveWaterLevel] = useState<number>(() => loadProgress().waterSortUnlockedLevel);

  // Firebase Auth & Social/Multiplayer State
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [playerIdentity, setPlayerIdentity] = useState<PlayerDirectoryEntry | null>(null);
  const [googleAuthLoading, setGoogleAuthLoading] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState('');
  const [identityLoading, setIdentityLoading] = useState(false);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestRecord[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestRecord[]>([]);
  const [friendships, setFriendships] = useState<FriendshipRecord[]>([]);
  const [notifications, setNotifications] = useState<PlayerNotificationRecord[]>([]);
  const [incomingGameInvites, setIncomingGameInvites] = useState<GameInvitationRecord[]>([]);
  const [activeRooms, setActiveRooms] = useState<GameRoomRecord[]>([]);
  const [activeOnlineRoom, setActiveOnlineRoom] = useState<GameRoomRecord | null>(null);
  const activeOnlineRoomRef = useRef<GameRoomRecord | null>(null);
  activeOnlineRoomRef.current = activeOnlineRoom;
  const [friendStatuses, setFriendStatuses] = useState<Record<string, PlayerDirectoryEntry>>({});
  const [playWithFriendsOpen, setPlayWithFriendsOpen] = useState(false);
  const [playWithFriendsPreselectedGame, setPlayWithFriendsPreselectedGame] = useState<GameKey | null>(null);
  const playerIdentityRef = useRef<PlayerDirectoryEntry | null>(null);
  playerIdentityRef.current = playerIdentity;
  const progressRef = useRef<PlayerProgress>(progress);
  progressRef.current = progress;

  const countryRef = useRef<string>(progress.detectedCountry || 'Global');
  const serverTimeAnchorRef = useRef<{ serverMs: number; perfMs: number }>({
    serverMs: Date.now(),
    perfMs: typeof performance !== 'undefined' ? performance.now() : 0,
  });
  const getServerNowMs = useCallback(() => {
    const perfNow = typeof performance !== 'undefined' ? performance.now() : 0;
    return serverTimeAnchorRef.current.serverMs + Math.max(0, perfNow - serverTimeAnchorRef.current.perfMs);
  }, []);
  const sessionIdRef = useRef<string>(`sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const sessionStartMsRef = useRef<number>(Date.now());
  const sessionCountersRef = useRef({ played: 0, completed: 0, abandoned: 0 });
  const screenRef = useRef<AppScreen>(screen);
  const activeGameRef = useRef<GameId | null>(null);
  const matchEnteredAtRef = useRef<number>(Date.now());
  const matchCompletedInViewRef = useRef<boolean>(false);
  const lastCompletedTitleRef = useRef<string>('');

  // Rewarded & Safe Post-Result Interstitial Ad Modals
  const [rewardAdOpen, setRewardAdOpen] = useState(false);
  const [rewardPurpose, setRewardPurpose] = useState<RewardPurpose>('heart');
  const [interstitialState, setInterstitialState] = useState<{ open: boolean; matchId: string; title: string }>({
    open: false,
    matchId: '',
    title: '',
  });
  const interstitialPolicyRef = useRef<InterstitialPolicyController>(new InterstitialPolicyController());
  const claimedAdTokensRef = useRef<Set<string>>(new Set());

  const flushInterstitialOnSafeTransition = useCallback(
    (opts?: { leavingActiveGame?: boolean; nextIsOnlineRoom?: GameRoomRecord | null }) => {
      const nextRoom = opts?.nextIsOnlineRoom !== undefined ? opts.nextIsOnlineRoom : activeOnlineRoomRef.current;
      const inActiveOnlineMatch = Boolean(
        nextRoom && (nextRoom.status === 'playing' || nextRoom.status === 'waiting')
      );
      const inActiveGameplay = Boolean(
        opts?.leavingActiveGame === false ||
          (activeGameRef.current !== null && !matchCompletedInViewRef.current && opts?.leavingActiveGame !== true)
      );

      const decision = interstitialPolicyRef.current.tryConsumeOnSafeTransition({
        inActiveGameplay,
        inActiveTurn: inActiveOnlineMatch || inActiveGameplay,
        inActiveOnlineMatch,
        adLoaded: isInterstitialAdReady(),
        nowMs: Date.now(),
      });

      if (decision.shouldShow && decision.matchId) {
        setInterstitialState({
          open: true,
          matchId: decision.matchId,
          title: lastCompletedTitleRef.current || decision.gameId || 'Match',
        });
      }
    },
    []
  );

  useEffect(() => {
    saveProgress(progress);
    soundEngine.setSoundEnabled(progress.settings.soundEnabled);
    soundEngine.setMusicEnabled(progress.settings.musicEnabled);
    soundEngine.setVibrationEnabled(progress.settings.vibrationEnabled);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', progress.settings.theme === 'dark');
    }
  }, [progress]);

  useEffect(() => {
    testConnection();
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    fetch(apiUrl(`/api/geo?tz=${encodeURIComponent(tz)}`))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { countryName?: string; timezone?: string; serverUtcMs?: number } | null) => {
        if (!data) return;
        if (typeof data.serverUtcMs === 'number' && data.serverUtcMs > 0) {
          serverTimeAnchorRef.current = {
            serverMs: data.serverUtcMs,
            perfMs: typeof performance !== 'undefined' ? performance.now() : 0,
          };
        }
        if (data.countryName) {
          countryRef.current = data.countryName;
          setProgress((prev) => ({
            ...prev,
            detectedCountry: data.countryName || prev.detectedCountry,
            detectedTimezone: data.timezone || tz || prev.detectedTimezone,
          }));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!cloudUser || friendships.length === 0) {
      setFriendStatuses({});
      return;
    }
    let active = true;
    Promise.all(
      friendships.map(async (f) => {
        const isU1Me = f.user1Uid === cloudUser.uid;
        const fPuid = isU1Me ? f.user2PlayerUid : f.user1PlayerUid;
        const entry = await lookupPlayerByUid(fPuid);
        return entry ? ([fPuid, entry] as const) : null;
      })
    ).then((pairs) => {
      if (!active) return;
      const map: Record<string, PlayerDirectoryEntry> = {};
      pairs.forEach((p) => {
        if (p) map[p[0]] = p[1];
      });
      setFriendStatuses(map);
    });
    return () => {
      active = false;
    };
  }, [cloudUser, friendships]);

  const syncAuthenticatedPlayer = useCallback(async (u: User, incrementSession: boolean) => {
    setIdentityLoading(true);
    const snap = progressRef.current;

    try {
      const identity = await ensurePermanentPlayerIdentity(u, snap.displayName);
      setPlayerIdentity(identity);
      setMyOnlineStatus(u, identity.playerUid, 'online').catch(() => {});
      fetchActiveRoomsForUser(u.uid).then(setActiveRooms).catch(() => {});
    } catch {
      // Allow retry from UI if offline
    } finally {
      setIdentityLoading(false);
    }

    try {
      await syncUserProfileToCloud(u, {
        xp: snap.xp,
        coins: snap.coins,
        hearts: snap.hearts,
        completedLevelsCount: computeCompletedLevelsCount(snap),
        totalScore: computeTotalScore(snap),
        country: countryRef.current,
        analyticsConsent: snap.settings.analyticsConsent,
        incrementSession,
      });
    } catch {
      // Non-blocking cloud profile sync
    }

    if (incrementSession) {
      try {
        await startCloudSession(u, sessionIdRef.current, countryRef.current, 'web');
      } catch {
        // Non-blocking analytics session start
      }
    }
  }, []);

  // Auth + Permanent Player UID + Real-Time Social Subscriptions
  useEffect(() => {
    let unsubIn: (() => void) | null = null;
    let unsubOut: (() => void) | null = null;
    let unsubFriends: (() => void) | null = null;
    let unsubNotifs: (() => void) | null = null;
    let unsubInvites: (() => void) | null = null;

    getRedirectResult(auth).catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg && !msg.includes('popup-closed-by-user')) {
        setGoogleAuthError('Google sign-in redirect could not complete. Please try again.');
      }
    });

    const unsubAuth = onAuthStateChanged(auth, async (u) => {
      setCloudUser(u);
      setGoogleAuthLoading(false);
      unsubIn?.();
      unsubOut?.();
      unsubFriends?.();
      unsubNotifs?.();
      unsubInvites?.();

      if (!u) {
        setPlayerIdentity(null);
        setIdentityLoading(false);
        setIncomingRequests([]);
        setOutgoingRequests([]);
        setFriendships([]);
        setNotifications([]);
        setIncomingGameInvites([]);
        setActiveRooms([]);
        return;
      }

      setGoogleAuthError('');
      await syncAuthenticatedPlayer(u, true);

      unsubIn = subscribeIncomingFriendRequests(u.uid, setIncomingRequests);
      unsubOut = subscribeOutgoingFriendRequests(u.uid, setOutgoingRequests);
      unsubFriends = subscribeMyFriendships(u.uid, setFriendships);
      unsubNotifs = subscribeNotifications(u.uid, setNotifications);
      unsubInvites = subscribeIncomingGameInvites(u.uid, setIncomingGameInvites);
    });

    return () => {
      unsubAuth();
      unsubIn?.();
      unsubOut?.();
      unsubFriends?.();
      unsubNotifs?.();
      unsubInvites?.();
    };
  }, [syncAuthenticatedPlayer]);

  // Periodic Cloud Session Heartbeat (30s) & Online Status
  useEffect(() => {
    if (!cloudUser) return;

    const sendHeartbeat = (status: 'active' | 'ended' = 'active', isEstimatedEnd = false) => {
      const dur = Math.round((Date.now() - sessionStartMsRef.current) / 1000);
      heartbeatCloudSession(cloudUser, sessionIdRef.current, {
        activeGameId: screenToGameId(screenRef.current) || screenRef.current,
        gamesPlayedCount: sessionCountersRef.current.played,
        completedGamesCount: sessionCountersRef.current.completed,
        abandonedGamesCount: sessionCountersRef.current.abandoned,
        durationSec: dur,
        status,
        isEstimatedEnd,
      }).catch(() => {});
    };

    const interval = window.setInterval(() => sendHeartbeat('active', false), 30000);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        sendHeartbeat('ended', true);
        setMyOnlineStatus(cloudUser, playerIdentityRef.current?.playerUid, 'offline').catch(() => {});
      } else {
        sendHeartbeat('active', false);
        setMyOnlineStatus(cloudUser, playerIdentityRef.current?.playerUid, 'online').catch(() => {});
      }
    };
    const onPageHide = () => {
      sendHeartbeat('ended', true);
      setMyOnlineStatus(cloudUser, playerIdentityRef.current?.playerUid, 'offline').catch(() => {});
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [cloudUser]);

  const emitCloudEvent = useCallback(
    (gameId: GameId, eventType: EventType, level = 1, score = 0, durationSec = 0) => {
      if (!cloudUser || !progress.settings.analyticsConsent) return;
      const eventId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      logCloudGameEvent(cloudUser, {
        eventId,
        sessionId: sessionIdRef.current,
        gameId,
        eventType,
        level,
        score,
        durationSec,
        country: countryRef.current,
        consentGranted: progress.settings.analyticsConsent,
      }).catch(() => {});
    },
    [cloudUser, progress.settings.analyticsConsent]
  );

  const navigateTo = useCallback(
    (next: AppScreen) => {
      if (next === screen) return;

      const prevGame = activeGameRef.current;
      const nextGame = screenToGameId(next);

      if (prevGame && prevGame !== nextGame) {
        if (!matchCompletedInViewRef.current) {
          const dur = Math.max(1, Math.round((Date.now() - matchEnteredAtRef.current) / 1000));
          if (dur >= 5) {
            sessionCountersRef.current.abandoned++;
            emitCloudEvent(prevGame, 'match_abandon', 1, 0, dur);
          }
          // Leaving mid-game must discard any pending ad rather than interrupting
          interstitialPolicyRef.current.clearPending();
        } else {
          // Completed game -> safe exit / menu transition can flush queued interstitial
          flushInterstitialOnSafeTransition({ leavingActiveGame: true, nextIsOnlineRoom: null });
        }
      }

      if (nextGame && nextGame !== prevGame) {
        activeGameRef.current = nextGame;
        matchEnteredAtRef.current = Date.now();
        matchCompletedInViewRef.current = false;
        sessionCountersRef.current.played++;
        emitCloudEvent(nextGame, 'game_view', 1, 0, 0);
        emitCloudEvent(nextGame, 'match_start', 1, 0, 0);
      } else if (!nextGame) {
        activeGameRef.current = null;
        if (!isMultiplayerGame(next as GameKey)) {
          setActiveOnlineRoom(null);
        }
      }

      if (
        next === 'settings' ||
        next === 'privacy' ||
        next === 'terms' ||
        next === 'profile' ||
        next === 'shop' ||
        next === 'friends' ||
        next === 'notifications'
      ) {
        if (
          screen !== 'settings' &&
          screen !== 'privacy' &&
          screen !== 'terms' &&
          screen !== 'android-kit' &&
          screen !== 'profile' &&
          screen !== 'shop' &&
          screen !== 'friends' &&
          screen !== 'notifications'
        ) {
          setPreviousScreen(screen);
        }
      }

      screenRef.current = next;
      setScreen(next);
      try {
        window.history.pushState({ screen: next }, '');
      } catch {
        // Ignore iframe history constraints
      }
    },
    [screen, emitCloudEvent]
  );

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const target = e.state?.screen as AppScreen | undefined;
      const next = target && target !== 'splash' ? target : 'home';
      screenRef.current = next;
      setScreen(next);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'GoBack' && e.key !== 'BrowserBack') return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (screenRef.current !== 'home' && screenRef.current !== 'splash') {
        e.preventDefault();
        navigateTo('home');
      }
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [navigateTo]);

  const recordGameOutcome = useCallback(
    (
      gameId: GameKey,
      title: string,
      result: 'win' | 'loss' | 'draw' | 'completed',
      score: number,
      earnedXp: number,
      earnedCoins: number,
      durationSec = 30,
      level = 1,
      extraUpdate?: (prev: PlayerProgress) => Partial<PlayerProgress>
    ) => {
      const isWinOrDone = result === 'win' || result === 'completed';
      matchCompletedInViewRef.current = true;
      lastCompletedTitleRef.current = title;
      if (isWinOrDone) {
        sessionCountersRef.current.completed++;
        emitCloudEvent(gameId, 'match_complete', level, score, durationSec);
      }

      if (cloudUser && (result === 'win' || result === 'loss' || result === 'draw')) {
        recordOnlineMatchStats(cloudUser, playerIdentityRef.current?.playerUid, result).catch(() => {});
      }

      // Queue post-game interstitial cleanly — shown ONLY on safe post-result transitions (Exit / Menu / Next / Play Again)
      const roomSnapshot = activeOnlineRoomRef.current;
      const matchId = roomSnapshot?.roomId
        ? `online_${roomSnapshot.roomId}_${roomSnapshot.turnNumber}`
        : `local_${gameId}_${level}_${Math.floor(matchEnteredAtRef.current / 1000)}`;
      interstitialPolicyRef.current.queueCompletedMatch({
        matchId,
        gameId,
        isOnline: Boolean(roomSnapshot),
      });

      setProgress((prev) => {
        const curStat = prev.gameStats[gameId] || { matchesPlayed: 0, matchesWon: 0, bestScore: 0, totalTimeSec: 0 };
        const nextStats = {
          ...prev.gameStats,
          [gameId]: {
            matchesPlayed: curStat.matchesPlayed + 1,
            matchesWon: curStat.matchesWon + (isWinOrDone ? 1 : 0),
            bestScore: Math.max(curStat.bestScore, score),
            totalTimeSec: curStat.totalTimeSec + Math.max(0, durationSec),
          },
        };

        const nextChallenges = prev.dailyChallenges.map((dc) => {
          if (dc.id === 'dc_arrow_3' && gameId === 'arrow' && isWinOrDone) {
            return { ...dc, progress: Math.min(dc.target, dc.progress + 1) };
          }
          if (dc.id === 'dc_blocky_300' && gameId === 'blocky') {
            return { ...dc, progress: Math.max(dc.progress, Math.min(dc.target, score)) };
          }
          if (dc.id === 'dc_chess_or_ttt' && (gameId === 'chess' || gameId === 'tictactoe') && result === 'win') {
            return { ...dc, progress: Math.min(dc.target, dc.progress + 1) };
          }
          return dc;
        });

        const nextHistory = [
          {
            id: `h_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            gameId,
            title,
            result,
            score,
            timestamp: new Date().toISOString(),
          },
          ...prev.gameHistory,
        ].slice(0, 40);

        const patched: PlayerProgress = {
          ...prev,
          xp: prev.xp + earnedXp,
          coins: prev.coins + earnedCoins,
          gameStats: nextStats,
          dailyChallenges: nextChallenges,
          gameHistory: nextHistory,
          ...(extraUpdate ? extraUpdate(prev) : {}),
        };

        return {
          ...patched,
          achievements: computeAchievements(patched, isWinOrDone),
        };
      });
    },
    [cloudUser, emitCloudEvent]
  );

  const consumeSharedHint = (): boolean => {
    let consumed = false;
    setProgress((prev) => {
      if (prev.hints <= 0) return prev;
      consumed = true;
      return { ...prev, hints: prev.hints - 1 };
    });
    return consumed;
  };

  const handleOpenRewardedAd = (purpose: RewardPurpose) => {
    setRewardPurpose(purpose);
    setRewardAdOpen(true);
  };

  const handleNativeRewardVerified = async (token: string, purpose: RewardPurpose, amount: number) => {
    if (claimedAdTokensRef.current.has(token)) return;
    claimedAdTokensRef.current.add(token);

    const creditAmount = purpose === 'coins' ? (amount > 0 && amount <= 10 ? amount : 2) : 1;
    setProgress((prev) => {
      if (purpose === 'coins') return { ...prev, coins: prev.coins + creditAmount };
      if (purpose === 'heart') return { ...prev, hearts: Math.min(prev.maxHeartCap, prev.hearts + 1) };
      return {
        ...prev,
        hints: prev.hints + 1,
        puzzleHints: prev.puzzleHints + 1,
        waterSortHints: prev.waterSortHints + 1,
      };
    });

    if (cloudUser) {
      recordRewardTransaction(cloudUser, {
        txId: token.replace(/[^a-zA-Z0-9_-]/g, '_'),
        purpose,
        amount: creditAmount,
        adUnitId: ADMOB_REWARDED_TEST_UNIT_ID,
      }).catch(() => {});
    }
  };

  const handleSpendCoinsForUtility = (item: RewardPurpose | 'heart' | 'hint', cost: number) => {
    setProgress((prev) => {
      if (prev.coins < cost) return prev;
      if (item === 'heart') {
        if (prev.hearts >= prev.maxHeartCap) return prev;
        return { ...prev, coins: prev.coins - cost, hearts: prev.hearts + 1 };
      }
      return {
        ...prev,
        coins: prev.coins - cost,
        hints: prev.hints + 1,
        puzzleHints: prev.puzzleHints + 1,
        waterSortHints: prev.waterSortHints + 1,
      };
    });
  };

  useEffect(() => {
    if (!cloudUser) return;
    const t = window.setTimeout(() => {
      syncUserProfileToCloud(cloudUser, {
        xp: progress.xp,
        coins: progress.coins,
        hearts: progress.hearts,
        completedLevelsCount: computeCompletedLevelsCount(progress),
        totalScore: computeTotalScore(progress),
        country: countryRef.current,
        analyticsConsent: progress.settings.analyticsConsent,
      }).catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
  }, [
    cloudUser,
    progress.xp,
    progress.coins,
    progress.hearts,
    progress.settings.analyticsConsent,
    progress.puzzleCompleted,
    progress.waterSortCompleted,
    progress.freeKeyCompleted,
    progress.pandaCompleted,
    progress.blockyBestScore,
    progress.pandaBestScore,
  ]);

  const handleClaimDailyLogin = async () => {
    let serverNow = getServerNowMs();
    try {
      const resp = await fetch(apiUrl('/api/time'));
      if (resp.ok) {
        const body = (await resp.json()) as { serverUtcMs?: number };
        if (typeof body.serverUtcMs === 'number' && body.serverUtcMs > 0) {
          serverNow = body.serverUtcMs;
          serverTimeAnchorRef.current = {
            serverMs: serverNow,
            perfMs: typeof performance !== 'undefined' ? performance.now() : 0,
          };
        }
      }
    } catch {
      // Offline fallback uses monotonic server anchor
    }

    const dayMs = 86_400_000;
    let granted = false;
    setProgress((prev) => {
      const lastMs = prev.lastDailyCoinClaimServerMs || 0;
      if (lastMs > 0 && serverNow - lastMs < dayMs) return prev;
      granted = true;
      return {
        ...prev,
        lastDailyLoginDate: new Date(serverNow).toISOString().slice(0, 10),
        lastDailyCoinClaimServerMs: serverNow,
        dailyLoginStreak: prev.dailyLoginStreak + 1,
        coins: prev.coins + 1,
        hints: prev.hints + 1,
        puzzleHints: prev.puzzleHints + 1,
        waterSortHints: prev.waterSortHints + 1,
        xp: prev.xp + 50,
      };
    });
    if (granted) soundEngine.playVictory();
  };

  const handleClaimChallenge = (challengeId: string) => {
    setProgress((prev) => {
      const target = prev.dailyChallenges.find((c) => c.id === challengeId);
      if (!target || target.claimed || target.progress < target.target) return prev;
      return {
        ...prev,
        coins: prev.coins + target.rewardCoins,
        xp: prev.xp + target.rewardXp,
        dailyChallenges: prev.dailyChallenges.map((c) => (c.id === challengeId ? { ...c, claimed: true } : c)),
      };
    });
    soundEngine.playVictory();
  };

  const handleDeductHeart = (): number => {
    let nextHearts = 0;
    setProgress((prev) => {
      nextHearts = Math.max(0, prev.hearts - 1);
      return { ...prev, hearts: nextHearts };
    });
    return nextHearts;
  };

  const handleGoogleSignIn = async () => {
    setGoogleAuthError('');
    setGoogleAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string } | null)?.code || '';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirErr: unknown) {
          setGoogleAuthError(
            redirErr instanceof Error ? redirErr.message : 'Unable to start Google Sign-In.'
          );
        }
      } else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        if (code === 'auth/unauthorized-domain') {
          setGoogleAuthError(
            'This domain is not authorized in Firebase Authentication. Add it under Authorized Domains in Firebase Console.'
          );
        } else {
          setGoogleAuthError(
            err instanceof Error ? err.message : 'Google Sign-In failed. Please try again.'
          );
        }
      }
    } finally {
      setGoogleAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (cloudUser) {
      await setMyOnlineStatus(cloudUser, playerIdentityRef.current?.playerUid, 'offline').catch(() => {});
    }
    await signOut(auth);
  };

  const handleInviteFriendToGame = async (
    friendUid: string,
    friendName: string,
    gameType: GameKey,
    friendPlayerUid?: string,
    friendAvatar?: string,
    customInitialPayload?: Record<string, unknown>
  ): Promise<GameRoomRecord | null> => {
    if (!playerIdentity || !cloudUser) return null;
    if (!isMultiplayerGame(gameType)) {
      throw new Error('Selected game does not support online multiplayer.');
    }
    const initialStatePayload =
      customInitialPayload ||
      (gameType === 'snooker'
        ? buildInitialSnookerRoomPayload()
        : gameType === 'carrom'
          ? buildInitialCarromRoomPayload()
          : { started: true });
    const { roomId } = await createMatchRoomAndInvite({
      me: playerIdentity,
      friendUid,
      friendName,
      friendPlayerUid,
      friendAvatar,
      gameType,
      initialStatePayload,
    });
    const roomObj: GameRoomRecord = {
      roomId,
      gameType,
      hostUid: cloudUser.uid,
      guestUid: friendUid,
      player1Name: playerIdentity.displayName,
      player2Name: friendName,
      player1Avatar: playerIdentity.avatarUrl || '',
      player2Avatar: friendAvatar || '',
      currentTurnUid: cloudUser.uid,
      status: 'waiting',
      winnerUid: '',
      turnNumber: 0,
      p1Score: 0,
      p2Score: 0,
      statePayload: initialStatePayload,
      guestState: {},
      lastMoveByUid: cloudUser.uid,
      hostConnected: true,
      guestConnected: false,
      rematchHostReady: false,
      rematchGuestReady: false,
      rematchRoomId: '',
    };
    setActiveOnlineRoom(roomObj);
    navigateTo(gameKeyToScreen(gameType));
    return roomObj;
  };

  const handleAcceptGameInvite = async (inv: GameInvitationRecord) => {
    const myAvatar = playerIdentityRef.current?.avatarUrl || cloudUser?.photoURL || '';
    await respondToGameInvite(inv, true, myAvatar);
    const rooms = cloudUser ? await fetchActiveRoomsForUser(cloudUser.uid) : [];
    const matched = rooms.find((r) => r.roomId === inv.roomId);
    setActiveOnlineRoom(
      matched || {
        roomId: inv.roomId,
        gameType: inv.gameType,
        hostUid: inv.fromUid,
        guestUid: inv.toUid,
        player1Name: inv.fromName,
        player2Name: inv.toName,
        player1Avatar: inv.fromAvatar || '',
        player2Avatar: myAvatar,
        currentTurnUid: inv.fromUid,
        status: 'playing',
        winnerUid: '',
        turnNumber: 0,
        p1Score: 0,
        p2Score: 0,
        statePayload:
          inv.gameType === 'snooker'
            ? buildInitialSnookerRoomPayload()
            : inv.gameType === 'carrom'
              ? buildInitialCarromRoomPayload()
              : { started: true },
        guestState: {},
        lastMoveByUid: inv.fromUid,
        hostConnected: true,
        guestConnected: true,
        rematchHostReady: false,
        rematchGuestReady: false,
        rematchRoomId: '',
      }
    );
    navigateTo(gameKeyToScreen(inv.gameType));
  };

  const handleResetProgress = () => {
    if (cloudUser) submitDeletionRequest(cloudUser).catch(() => {});
    const fresh = clearAllProgress();
    setProgress(fresh);
    setActivePuzzleLevel(1);
    setActiveWaterLevel(1);
  };

  const isAdminUser = (cloudUser?.email || '').toLowerCase() === 'chinesevideo662@gmail.com';

  const handleOnlineRoomReplaced = useCallback(
    (nextRm: GameRoomRecord | null) => {
      const prevRm = activeOnlineRoomRef.current;
      const prevEnded = prevRm && (prevRm.status === 'finished' || prevRm.status === 'abandoned');
      const roomChangedOrExited = !nextRm || (prevRm && nextRm.roomId !== prevRm.roomId);
      setActiveOnlineRoom(nextRm);
      if (prevEnded && roomChangedOrExited && matchCompletedInViewRef.current) {
        matchCompletedInViewRef.current = Boolean(nextRm);
        flushInterstitialOnSafeTransition({
          leavingActiveGame: true,
          nextIsOnlineRoom: nextRm,
        });
      }
    },
    [flushInterstitialOnSafeTransition]
  );

  const onlinePropsFor = (gameId: GameKey, title: string): OnlineMultiplayerProps => ({
    currentUserUid: cloudUser?.uid,
    currentPlayerName: playerIdentity?.displayName || progress.displayName,
    currentPlayerAvatar: playerIdentity?.avatarUrl || cloudUser?.photoURL || '',
    activeOnlineRoom: activeOnlineRoom?.gameType === gameId ? activeOnlineRoom : null,
    onReplaceOnlineRoom: (rm) => handleOnlineRoomReplaced(rm as GameRoomRecord | null),
    onOpenFriends: () => {
      setPlayWithFriendsPreselectedGame(gameId);
      setPlayWithFriendsOpen(true);
    },
    onRecordOnlineResult: (outcome, score, dur) => {
      const fallbackScore = outcome === 'win' ? 120 : outcome === 'draw' ? 60 : 25;
      recordGameOutcome(
        gameId,
        title,
        outcome,
        score ?? fallbackScore,
        outcome === 'win' ? 75 : 25,
        outcome === 'win' ? 40 : 15,
        dur ?? 35
      );
    },
  });
  const unreadAlertsCount =
    notifications.filter((n) => !n.read).length + incomingGameInvites.length + incomingRequests.length;

  if (screen === 'splash') {
    return <SplashScreen onFinish={() => setScreen('home')} />;
  }

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden">
      <div className="flex-1 min-h-0 w-full relative overflow-y-auto app-content-slot">
        {screen === 'home' && (
          <HomeScreen
            progress={progress}
            pendingFriendRequestsCount={incomingRequests.length}
            unreadNotificationsCount={unreadAlertsCount}
            playerUidBadge={playerIdentity?.playerUid}
            serverNowMs={getServerNowMs()}
            detectedCountry={progress.detectedCountry || countryRef.current}
            onNavigate={navigateTo}
            onOpenPlayWithFriends={() => {
              setPlayWithFriendsPreselectedGame(null);
              setPlayWithFriendsOpen(true);
            }}
            onToggleSound={() =>
              setProgress((p) => ({
                ...p,
                settings: { ...p.settings, soundEnabled: !p.settings.soundEnabled },
              }))
            }
            onClaimDailyLogin={handleClaimDailyLogin}
            onClaimChallenge={handleClaimChallenge}
          />
        )}

        {screen === 'friends' && (
          <FriendsScreen
            cloudUser={cloudUser}
            playerIdentity={playerIdentity}
            friendships={friendships}
            incomingRequests={incomingRequests}
            outgoingRequests={outgoingRequests}
            activeRooms={activeRooms}
            googleLoading={googleAuthLoading}
            googleError={googleAuthError}
            identityLoading={identityLoading}
            onRetryIdentity={() => {
              if (cloudUser) void syncAuthenticatedPlayer(cloudUser, false);
            }}
            onBack={() => navigateTo('home')}
            onGoogleSignIn={handleGoogleSignIn}
            onInviteFriendToGame={async (fUid, fName, gameType, fPlayerUid, fAvatar) => {
              await handleInviteFriendToGame(fUid, fName, gameType, fPlayerUid, fAvatar);
            }}
            onRejoinRoom={(rm) => {
              setActiveOnlineRoom(rm);
              navigateTo(gameKeyToScreen(rm.gameType));
            }}
          />
        )}

        {screen === 'notifications' && (
          <NotificationsScreen
            cloudUser={cloudUser}
            playerIdentity={playerIdentity}
            notifications={notifications}
            incomingRequests={incomingRequests}
            incomingGameInvites={incomingGameInvites}
            googleLoading={googleAuthLoading}
            googleError={googleAuthError}
            onBack={() => navigateTo('home')}
            onGoogleSignIn={handleGoogleSignIn}
            onAcceptGameInvite={handleAcceptGameInvite}
          />
        )}

        {/* Existing Puzzle Games */}
        {screen === 'puzzle-levels' && (
          <ArrowPuzzleLevels
            progress={progress}
            onSelectLevel={(lvl) => {
              setActivePuzzleLevel(lvl);
              navigateTo('puzzle-play');
            }}
            onBack={() => navigateTo('home')}
            onOpenSettings={() => navigateTo('settings')}
            onWatchHeartAd={() => handleOpenRewardedAd('heart')}
          />
        )}

        {screen === 'puzzle-play' && (
          <ArrowPuzzleGame
            level={activePuzzleLevel}
            progress={progress}
            onCompleteLevel={(lvl, stars) =>
              recordGameOutcome('arrow', `Arrow Puzzle Level ${lvl}`, 'completed', stars * 50, 40, 20, 35, lvl, (p) => ({
                puzzleCompleted: { ...p.puzzleCompleted, [lvl]: Math.max(p.puzzleCompleted[lvl] || 0, stars) },
                puzzleUnlockedLevel: Math.min(TOTAL_ARROW_LEVELS, Math.max(p.puzzleUnlockedLevel, lvl + 1)),
              }))
            }
            onDeductHeart={handleDeductHeart}
            onSelectLevel={(lvl) => {
              if (matchCompletedInViewRef.current) {
                flushInterstitialOnSafeTransition({ leavingActiveGame: true, nextIsOnlineRoom: null });
                matchCompletedInViewRef.current = false;
                matchEnteredAtRef.current = Date.now();
              }
              setActivePuzzleLevel(lvl);
            }}
            onOpenLevelGrid={() => navigateTo('puzzle-levels')}
            onBackHome={() => navigateTo('home')}
            onOpenSettings={() => navigateTo('settings')}
            onRequestHeartAd={() => handleOpenRewardedAd('heart')}
            onRequestHintAd={() => handleOpenRewardedAd('hint')}
            onConsumeHint={() =>
              setProgress((p) => ({
                ...p,
                puzzleHints: Math.max(0, p.puzzleHints - 1),
                hints: Math.max(0, p.hints - 1),
              }))
            }
            onWaitHeartRefill={() => handleSpendCoinsForUtility('heart', 50)}
          />
        )}

        {screen === 'watersort-levels' && (
          <WaterSortLevels
            progress={progress}
            onSelectLevel={(lvl) => {
              setActiveWaterLevel(lvl);
              navigateTo('watersort-play');
            }}
            onBack={() => navigateTo('home')}
            onOpenSettings={() => navigateTo('settings')}
          />
        )}

        {screen === 'watersort-play' && (
          <WaterSortGame
            level={activeWaterLevel}
            progress={progress}
            onCompleteLevel={(lvl, stars) =>
              recordGameOutcome('watersort', `Water Sort Level ${lvl}`, 'completed', stars * 60, 45, 20, 45, lvl, (p) => ({
                waterSortCompleted: {
                  ...p.waterSortCompleted,
                  [lvl]: Math.max(p.waterSortCompleted[lvl] || 0, stars),
                },
                waterSortUnlockedLevel: Math.min(60, Math.max(p.waterSortUnlockedLevel, lvl + 1)),
              }))
            }
            onSelectLevel={(lvl) => {
              if (matchCompletedInViewRef.current) {
                flushInterstitialOnSafeTransition({ leavingActiveGame: true, nextIsOnlineRoom: null });
                matchCompletedInViewRef.current = false;
                matchEnteredAtRef.current = Date.now();
              }
              setActiveWaterLevel(lvl);
            }}
            onOpenLevelGrid={() => navigateTo('watersort-levels')}
            onOpenSettings={() => navigateTo('settings')}
            onToggleSound={() =>
              setProgress((p) => ({
                ...p,
                settings: { ...p.settings, soundEnabled: !p.settings.soundEnabled },
              }))
            }
            onConsumeHint={() =>
              setProgress((p) => ({
                ...p,
                waterSortHints: Math.max(0, p.waterSortHints - 1),
                hints: Math.max(0, p.hints - 1),
              }))
            }
            onRequestHintAd={() => handleOpenRewardedAd('hint')}
          />
        )}

        {screen === 'chess' && (
          <ChessProGame
            {...onlinePropsFor('chess', 'Chess Pro Match')}
            hintsAvailable={progress.hints}
            onBack={() => navigateTo('home')}
            onUseHint={consumeSharedHint}
            onRequestHintAd={() => handleOpenRewardedAd('hint')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('chess', 'Chess Pro Match', res, score, res === 'win' ? 100 : 25, res === 'win' ? 60 : 15, dur)
            }
          />
        )}

        {screen === 'tictactoe' && (
          <TicTacToeGame
            {...onlinePropsFor('tictactoe', 'Tic Tac Toe Ultimate')}
            hintsAvailable={progress.hints}
            onBack={() => navigateTo('home')}
            onUseHint={consumeSharedHint}
            onRequestHintAd={() => handleOpenRewardedAd('hint')}
            onMatchFinish={(res, score) =>
              recordGameOutcome('tictactoe', 'Tic Tac Toe Ultimate', res, score, res === 'win' ? 60 : 20, res === 'win' ? 35 : 10, 40)
            }
          />
        )}

        {screen === 'blocky' && (
          <BlockyBlastGame
            bestScore={progress.blockyBestScore}
            hintsAvailable={progress.hints}
            onBack={() => navigateTo('home')}
            onUseHint={consumeSharedHint}
            onRequestHintAd={() => handleOpenRewardedAd('hint')}
            onScoreUpdate={(score, isGameOver) => {
              if (isGameOver) {
                recordGameOutcome(
                  'blocky',
                  'Blocky Blast Run',
                  'completed',
                  score,
                  Math.min(120, Math.floor(score / 10)),
                  Math.min(80, Math.floor(score / 20)),
                  60,
                  1,
                  (p) => ({ blockyBestScore: Math.max(p.blockyBestScore, score) })
                );
              } else if (score > progress.blockyBestScore || score >= 300) {
                setProgress((p) => ({
                  ...p,
                  blockyBestScore: Math.max(p.blockyBestScore, score),
                  dailyChallenges: p.dailyChallenges.map((c) =>
                    c.id === 'dc_blocky_300' ? { ...c, progress: Math.max(c.progress, Math.min(c.target, score)) } : c
                  ),
                }));
              }
            }}
          />
        )}

        {screen === 'freekey' && (
          <FreeKeyGame
            unlockedLevel={progress.freeKeyUnlockedLevel}
            completedLevels={progress.freeKeyCompleted}
            hintsAvailable={progress.hints}
            onBack={() => navigateTo('home')}
            onUseHint={consumeSharedHint}
            onRequestHintAd={() => handleOpenRewardedAd('hint')}
            onCompleteLevel={(lvl, moves, dur) => {
              const stars = moves <= 14 ? 3 : moves <= 24 ? 2 : 1;
              recordGameOutcome('freekey', `Free the Key Stage ${lvl}`, 'completed', stars * 100, 50, 25, dur, lvl, (p) => ({
                freeKeyCompleted: { ...p.freeKeyCompleted, [lvl]: Math.max(p.freeKeyCompleted[lvl] || 0, stars) },
                freeKeyUnlockedLevel: Math.min(20, Math.max(p.freeKeyUnlockedLevel, lvl + 1)),
              }));
            }}
          />
        )}

        {screen === 'panda' && (
          <PandaBubbleGame
            unlockedLevel={progress.pandaUnlockedLevel}
            bestScore={progress.pandaBestScore}
            hintsAvailable={progress.hints}
            onBack={() => navigateTo('home')}
            onUseHint={consumeSharedHint}
            onRequestHintAd={() => handleOpenRewardedAd('hint')}
            onLevelComplete={(lvl, score, stars) =>
              recordGameOutcome('panda', `Panda Bubble Stage ${lvl}`, 'win', score, 60, 35, 50, lvl, (p) => ({
                pandaBestScore: Math.max(p.pandaBestScore, score),
                pandaCompleted: { ...p.pandaCompleted, [lvl]: Math.max(p.pandaCompleted[lvl] || 0, stars) },
                pandaUnlockedLevel: Math.min(20, Math.max(p.pandaUnlockedLevel, lvl + 1)),
              }))
            }
            onGameOver={(score) =>
              recordGameOutcome('panda', 'Panda Bubble Shooter', 'loss', score, 15, 5, 40, progress.pandaUnlockedLevel, (p) => ({
                pandaBestScore: Math.max(p.pandaBestScore, score),
              }))
            }
          />
        )}

        {screen === 'match3' && (
          <Match3Game
            unlockedLevel={progress.match3UnlockedLevel}
            completedLevels={progress.match3Completed}
            hintsAvailable={progress.hints}
            onBack={() => navigateTo('home')}
            onUseHint={consumeSharedHint}
            onRequestHintAd={() => handleOpenRewardedAd('hint')}
            onLevelComplete={(lvl, score, stars) =>
              recordGameOutcome('match3', `Match 3 Stage ${lvl}`, 'win', score, 60, 35, 60, lvl, (p) => ({
                match3Completed: { ...p.match3Completed, [lvl]: Math.max(p.match3Completed[lvl] || 0, stars) },
                match3UnlockedLevel: Math.min(30, Math.max(p.match3UnlockedLevel, lvl + 1)),
              }))
            }
            onGameOver={(score) => recordGameOutcome('match3', 'Match 3 Gems', 'loss', score, 15, 5, 45, progress.match3UnlockedLevel)}
          />
        )}

        {screen === 'sliding' && (
          <SlidingPuzzleGame
            unlockedLevel={progress.slidingUnlockedLevel}
            completedLevels={progress.slidingCompleted}
            hintsAvailable={progress.hints}
            onBack={() => navigateTo('home')}
            onUseHint={consumeSharedHint}
            onRequestHintAd={() => handleOpenRewardedAd('hint')}
            onLevelComplete={(lvl, moves, stars, dur) =>
              recordGameOutcome(
                'sliding',
                `Sliding Puzzle Stage ${lvl}`,
                'completed',
                stars * 100 + Math.max(20, 120 - moves),
                50,
                25,
                dur,
                lvl,
                (p) => ({
                  slidingCompleted: { ...p.slidingCompleted, [lvl]: Math.max(p.slidingCompleted[lvl] || 0, stars) },
                  slidingUnlockedLevel: Math.min(20, Math.max(p.slidingUnlockedLevel, lvl + 1)),
                })
              )
            }
          />
        )}

        {screen === 'jigsaw' && (
          <JigsawPuzzleGame
            unlockedLevel={progress.jigsawUnlockedLevel}
            completedLevels={progress.jigsawCompleted}
            hintsAvailable={progress.hints}
            onBack={() => navigateTo('home')}
            onUseHint={consumeSharedHint}
            onRequestHintAd={() => handleOpenRewardedAd('hint')}
            onLevelComplete={(lvl, _moves, stars, dur) =>
              recordGameOutcome('jigsaw', `Jigsaw Puzzle Stage ${lvl}`, 'completed', stars * 120, 55, 30, dur, lvl, (p) => ({
                jigsawCompleted: { ...p.jigsawCompleted, [lvl]: Math.max(p.jigsawCompleted[lvl] || 0, stars) },
                jigsawUnlockedLevel: Math.min(15, Math.max(p.jigsawUnlockedLevel, lvl + 1)),
              }))
            }
          />
        )}

        {screen === 'memory' && (
          <MemoryMatchGame
            {...onlinePropsFor('memory', 'Memory Match')}
            unlockedLevel={progress.memoryUnlockedLevel}
            completedLevels={progress.memoryCompleted}
            hintsAvailable={progress.hints}
            onBack={() => navigateTo('home')}
            onUseHint={consumeSharedHint}
            onRequestHintAd={() => handleOpenRewardedAd('hint')}
            onLevelComplete={(lvl, _moves, stars, score, dur) =>
              recordGameOutcome('memory', `Memory Stage ${lvl}`, 'win', score, 50, 25, dur, lvl, (p) => ({
                memoryCompleted: { ...p.memoryCompleted, [lvl]: Math.max(p.memoryCompleted[lvl] || 0, stars) },
                memoryUnlockedLevel: Math.min(20, Math.max(p.memoryUnlockedLevel, lvl + 1)),
              }))
            }
          />
        )}

        {screen === 'slingpuck' && (
          <SlingPuckGame
            {...onlinePropsFor('slingpuck', '2 Player Sling Puck')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('slingpuck', '2 Player Sling Puck', res, score, res === 'win' ? 75 : 30, res === 'win' ? 40 : 15, dur)
            }
          />
        )}

        {screen === 'cornhole' && (
          <CornholeGame
            {...onlinePropsFor('cornhole', '2 Player Cornhole')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('cornhole', '2 Player Cornhole', res, score, res === 'win' ? 70 : 25, res === 'win' ? 35 : 15, dur)
            }
          />
        )}

        {screen === 'carrom' && (
          <CarromGame
            cloudUser={cloudUser}
            friendships={friendships}
            activeOnlineRoom={activeOnlineRoom?.gameType === 'carrom' ? activeOnlineRoom : null}
            currentPlayerAvatar={playerIdentity?.avatarUrl || cloudUser?.photoURL || ''}
            onReplaceOnlineRoom={(rm) => handleOnlineRoomReplaced(rm as GameRoomRecord | null)}
            onBack={() => navigateTo('home')}
            onOpenFriends={() => navigateTo('friends')}
            onInviteFriend={(fUid, fName, initialPayload) =>
              handleInviteFriendToGame(fUid, fName, 'carrom', undefined, undefined, initialPayload)
            }
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('carrom', 'Carrom', res, score, res === 'win' ? 85 : 30, res === 'win' ? 45 : 15, dur)
            }
          />
        )}

        {screen === 'snooker' && (
          <SnookerGame
            cloudUser={cloudUser}
            friendships={friendships}
            activeOnlineRoom={activeOnlineRoom?.gameType === 'snooker' ? activeOnlineRoom : null}
            currentPlayerAvatar={playerIdentity?.avatarUrl || cloudUser?.photoURL || ''}
            onReplaceOnlineRoom={(rm) => handleOnlineRoomReplaced(rm as GameRoomRecord | null)}
            onBack={() => navigateTo('home')}
            onOpenFriends={() => navigateTo('friends')}
            onInviteFriend={(fUid, fName, initialPayload) =>
              handleInviteFriendToGame(fUid, fName, 'snooker', undefined, undefined, initialPayload)
            }
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('snooker', 'Snooker Pro', res, score, res === 'win' ? 95 : 30, res === 'win' ? 50 : 15, dur)
            }
          />
        )}

        {screen === 'dotsboxes' && (
          <DotsAndBoxesGame
            {...onlinePropsFor('dotsboxes', 'Dots and Boxes')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('dotsboxes', 'Dots and Boxes', res, score, res === 'win' ? 70 : 25, res === 'win' ? 35 : 15, dur)
            }
          />
        )}

        {screen === 'tennis' && (
          <TennisGame
            {...onlinePropsFor('tennis', '2 Player Tennis')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('tennis', '2 Player Tennis', res, score, res === 'win' ? 75 : 30, res === 'win' ? 40 : 15, dur)
            }
          />
        )}

        {screen === 'airhockey' && (
          <AirHockeyGame
            {...onlinePropsFor('airhockey', 'Air Hockey')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('airhockey', 'Air Hockey', res, score, res === 'win' ? 75 : 30, res === 'win' ? 40 : 15, dur)
            }
          />
        )}

        {screen === 'fruitmerge' && (
          <FruitMergeGame
            bestScore={progress.gameStats.fruitmerge?.bestScore || 0}
            onBack={() => navigateTo('home')}
            onScoreUpdate={(score, isGameOver) => {
              if (isGameOver) {
                recordGameOutcome(
                  'fruitmerge',
                  'Fruit Merge Run',
                  'completed',
                  score,
                  Math.min(120, Math.floor(score / 10)),
                  Math.min(80, Math.floor(score / 20)),
                  60
                );
              } else if (score > (progress.gameStats.fruitmerge?.bestScore || 0)) {
                setProgress((p) => ({
                  ...p,
                  gameStats: {
                    ...p.gameStats,
                    fruitmerge: {
                      ...p.gameStats.fruitmerge,
                      bestScore: Math.max(p.gameStats.fruitmerge?.bestScore || 0, score),
                    },
                  },
                }));
              }
            }}
          />
        )}

        {screen === 'slotcars' && (
          <SlotCarsGame
            {...onlinePropsFor('slotcars', 'Slot Cars')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('slotcars', 'Slot Cars', res, score, res === 'win' ? 75 : 30, res === 'win' ? 40 : 15, dur)
            }
          />
        )}

        {screen === 'basketball' && (
          <BasketballGame
            {...onlinePropsFor('basketball', 'Basketball')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('basketball', 'Basketball', res, score, res === 'win' ? 75 : 30, res === 'win' ? 40 : 15, dur)
            }
          />
        )}

        {/* 19 Additional Arcade Mini-Games */}
        {screen === 'snakes' && (
          <SnakesGame
            {...onlinePropsFor('snakes', 'Snakes Arena')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('snakes', 'Snakes Arena', res, score, res === 'win' ? 75 : 25, res === 'win' ? 40 : 15, dur)
            }
          />
        )}

        {screen === 'pinball' && (
          <PinballGame
            {...onlinePropsFor('pinball', 'Pinball Neon')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('pinball', 'Pinball Neon', res, score, Math.min(120, Math.floor(score / 15)), Math.min(70, Math.floor(score / 30)), dur)
            }
          />
        )}

        {screen === 'racingcars' && (
          <RacingCarsGame
            {...onlinePropsFor('racingcars', 'Racing Cars')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('racingcars', 'Racing Cars', res, score, res === 'win' ? 80 : 25, res === 'win' ? 40 : 15, dur)
            }
          />
        )}

        {screen === 'tanks' && (
          <TanksGame
            {...onlinePropsFor('tanks', 'Tank Battle')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('tanks', 'Tank Battle', res, score, res === 'win' ? 80 : 25, res === 'win' ? 40 : 15, dur)
            }
          />
        )}

        {screen === 'fourinarow' && (
          <FourInARowGame
            {...onlinePropsFor('fourinarow', '4 in a Row')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('fourinarow', '4 in a Row', res, score, res === 'win' ? 75 : 25, res === 'win' ? 35 : 15, dur)
            }
          />
        )}

        {screen === 'trafficjam' && (
          <TrafficJamGame
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('trafficjam', 'Traffic Jam', res, score, 60, 30, dur)
            }
          />
        )}

        {screen === 'handslap' && (
          <HandSlapGame
            {...onlinePropsFor('handslap', 'Hand Slap')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('handslap', 'Hand Slap', res, score, res === 'win' ? 70 : 25, res === 'win' ? 35 : 15, dur)
            }
          />
        )}

        {screen === 'pool' && (
          <PoolGame
            {...onlinePropsFor('pool', '8-Ball Pool')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('pool', '8-Ball Pool', res, score, res === 'win' ? 85 : 30, res === 'win' ? 45 : 15, dur)
            }
          />
        )}

        {screen === 'rps' && (
          <RockPaperScissorsGame
            {...onlinePropsFor('rps', 'Rock Paper Scissors')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('rps', 'Rock Paper Scissors', res, score, res === 'win' ? 65 : 20, res === 'win' ? 30 : 10, dur)
            }
          />
        )}

        {screen === 'minigolf' && (
          <MiniGolfGame
            {...onlinePropsFor('minigolf', 'Mini Golf')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('minigolf', 'Mini Golf', res, score, res === 'win' ? 80 : 30, res === 'win' ? 40 : 15, dur)
            }
          />
        )}

        {screen === 'shipbattle' && (
          <ShipBattleGame
            {...onlinePropsFor('shipbattle', 'Ship Battle')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('shipbattle', 'Ship Battle', res, score, res === 'win' ? 85 : 30, res === 'win' ? 40 : 15, dur)
            }
          />
        )}

        {screen === 'lastsashimi' && (
          <LastSashimiGame
            {...onlinePropsFor('lastsashimi', 'Last Sashimi')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('lastsashimi', 'Last Sashimi', res, score, res === 'win' ? 70 : 25, res === 'win' ? 35 : 15, dur)
            }
          />
        )}

        {screen === 'starcatcher' && (
          <StarCatcherGame
            {...onlinePropsFor('starcatcher', 'Star Catcher')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('starcatcher', 'Star Catcher', res, score, res === 'win' ? 70 : 25, res === 'win' ? 35 : 15, dur)
            }
          />
        )}

        {screen === 'seabattle' && (
          <SeaBattleGame
            {...onlinePropsFor('seabattle', 'Sea Battle')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('seabattle', 'Sea Battle', res, score, res === 'win' ? 80 : 25, res === 'win' ? 40 : 15, dur)
            }
          />
        )}

        {screen === 'pingpong' && (
          <PingPongGame
            {...onlinePropsFor('pingpong', 'Ping Pong')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('pingpong', 'Ping Pong', res, score, res === 'win' ? 75 : 25, res === 'win' ? 40 : 15, dur)
            }
          />
        )}

        {screen === 'spinwar' && (
          <SpinWarGame
            {...onlinePropsFor('spinwar', 'Spin War')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('spinwar', 'Spin War', res, score, res === 'win' ? 75 : 25, res === 'win' ? 40 : 15, dur)
            }
          />
        )}

        {screen === 'knifethrower' && (
          <KnifeThrowerGame
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('knifethrower', 'Target Thrower', res, score, res === 'win' ? 75 : 25, res === 'win' ? 35 : 15, dur)
            }
          />
        )}

        {screen === 'pulltherope' && (
          <PullTheRopeGame
            {...onlinePropsFor('pulltherope', 'Pull the Rope')}
            onBack={() => navigateTo('home')}
            onMatchFinish={(res, score, dur) =>
              recordGameOutcome('pulltherope', 'Pull the Rope', res, score, res === 'win' ? 70 : 25, res === 'win' ? 35 : 15, dur)
            }
          />
        )}

        {/* Profile, Shop & Settings */}
        {screen === 'profile' && (
          <ProfileScreen
            progress={progress}
            cloudUser={cloudUser}
            playerIdentity={playerIdentity}
            friendsCount={friendships.length}
            isAdminUser={isAdminUser}
            googleLoading={googleAuthLoading}
            googleError={googleAuthError}
            onBack={() => navigateTo(previousScreen)}
            onOpenFriends={() => navigateTo('friends')}
            onOpenSettings={() => navigateTo('settings')}
            onOpenAdminPanel={() => {
              if (isAdminUser) navigateTo('admin');
            }}
            onGoogleSignIn={handleGoogleSignIn}
            onSignOut={handleSignOut}
            onProfileUpdated={(name, avatarUrl) => {
              setProgress((p) => ({ ...p, displayName: name }));
              setPlayerIdentity((prev) => (prev ? { ...prev, displayName: name, avatarUrl } : prev));
            }}
          />
        )}

        {screen === 'admin' && isAdminUser && <AdminDashboard onBack={() => navigateTo('profile')} />}

        {screen === 'shop' && (
          <CoinShopScreen
            coins={progress.coins}
            hearts={progress.hearts}
            hints={progress.hints}
            onBack={() => navigateTo(previousScreen)}
            onOpenRewardedAd={handleOpenRewardedAd}
            onBuyUtilityWithCoins={handleSpendCoinsForUtility}
          />
        )}

        {screen === 'settings' && (
          <SettingsScreen
            progress={progress}
            onBack={() => navigateTo(previousScreen === 'settings' ? 'home' : previousScreen)}
            onToggleSound={() =>
              setProgress((p) => ({ ...p, settings: { ...p.settings, soundEnabled: !p.settings.soundEnabled } }))
            }
            onToggleMusic={() =>
              setProgress((p) => ({ ...p, settings: { ...p.settings, musicEnabled: !p.settings.musicEnabled } }))
            }
            onToggleVibration={() =>
              setProgress((p) => ({
                ...p,
                settings: { ...p.settings, vibrationEnabled: !p.settings.vibrationEnabled },
              }))
            }
            onChangeLanguage={(lang: LanguageCode) => setProgress((p) => ({ ...p, settings: { ...p.settings, language: lang } }))}
            onChangeTheme={(theme: ThemeMode) => setProgress((p) => ({ ...p, settings: { ...p.settings, theme } }))}
            onToggleAnalyticsConsent={() =>
              setProgress((p) => ({
                ...p,
                settings: { ...p.settings, analyticsConsent: !p.settings.analyticsConsent },
              }))
            }
            onOpenPrivacy={() => navigateTo('privacy')}
            onOpenTerms={() => navigateTo('terms')}
            onOpenAndroidKit={() => navigateTo('android-kit')}
            onResetProgress={handleResetProgress}
          />
        )}

        {screen === 'privacy' && <LegalScreen mode="privacy" onBack={() => navigateTo(previousScreen)} />}
        {screen === 'terms' && <LegalScreen mode="terms" onBack={() => navigateTo(previousScreen)} />}
        {screen === 'android-kit' && <AndroidKitScreen onBack={() => navigateTo('settings')} />}
      </div>

      <BannerAdBar />

      <RewardedAdModal
        isOpen={rewardAdOpen}
        purpose={rewardPurpose}
        coins={progress.coins}
        onClose={() => setRewardAdOpen(false)}
        onNativeRewardVerified={handleNativeRewardVerified}
        onSpendCoinsForUtility={handleSpendCoinsForUtility}
      />

      <InterstitialAdModal
        isOpen={interstitialState.open}
        matchId={interstitialState.matchId}
        gameTitle={interstitialState.title}
        onClose={() => setInterstitialState({ open: false, matchId: '', title: '' })}
      />

      <GlobalGameInvitePopup
        invites={incomingGameInvites}
        onAccept={handleAcceptGameInvite}
        onReject={async (inv) => {
          await respondToGameInvite(inv, false);
        }}
      />

      <PlayWithFriendsModal
        isOpen={playWithFriendsOpen}
        preselectedGame={playWithFriendsPreselectedGame}
        cloudUserUid={cloudUser?.uid}
        friendships={friendships}
        friendStatuses={friendStatuses}
        onClose={() => setPlayWithFriendsOpen(false)}
        onOpenFriendsPage={() => navigateTo('friends')}
        onInviteFriendToGame={async ({ friendUid, friendName, friendPlayerUid, friendAvatar, gameType }) => {
          await handleInviteFriendToGame(friendUid, friendName, gameType, friendPlayerUid, friendAvatar);
        }}
      />
    </div>
  );
}
