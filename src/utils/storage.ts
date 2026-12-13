import { DailyChallengeItem, GameKey, GameStatEntry, PlayerProgress } from '../types/game';

const STORAGE_KEY = 'puzzles_mini_games_hub_v2';

export function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function emptyStats(): GameStatEntry {
  return { matchesPlayed: 0, matchesWon: 0, bestScore: 0, totalTimeSec: 0 };
}

export function createDailyChallenges(): DailyChallengeItem[] {
  return [
    {
      id: 'dc_arrow_3',
      gameId: 'arrow',
      title: 'Clear 3 Arrow Puzzle levels',
      target: 3,
      progress: 0,
      rewardCoins: 120,
      rewardXp: 150,
      claimed: false,
    },
    {
      id: 'dc_blocky_300',
      gameId: 'blocky',
      title: 'Score 300+ in Block Puzzle',
      target: 300,
      progress: 0,
      rewardCoins: 150,
      rewardXp: 180,
      claimed: false,
    },
    {
      id: 'dc_chess_or_ttt',
      gameId: 'chess',
      title: 'Win a match in Chess or Tik Tak Toe',
      target: 1,
      progress: 0,
      rewardCoins: 200,
      rewardXp: 250,
      claimed: false,
    },
  ];
}

export function getDefaultProgress(): PlayerProgress {
  const today = todayKey();
  return {
    displayName: 'Player One',
    xp: 0,
    coins: 0,
    hearts: 3,
    maxStartingHearts: 3,
    maxHeartCap: 5,
    hints: 3,
    lastDailyLoginDate: '',
    lastDailyCoinClaimServerMs: 0,
    detectedCountry: '',
    detectedTimezone: '',
    dailyLoginStreak: 0,
    puzzleUnlockedLevel: 1,
    puzzleCompleted: {},
    puzzleHints: 3,
    waterSortUnlockedLevel: 1,
    waterSortCompleted: {},
    waterSortHints: 3,
    freeKeyUnlockedLevel: 1,
    freeKeyCompleted: {},
    pandaUnlockedLevel: 1,
    pandaCompleted: {},
    pandaBestScore: 0,
    blockyBestScore: 0,
    match3UnlockedLevel: 1,
    match3Completed: {},
    slidingUnlockedLevel: 1,
    slidingCompleted: {},
    jigsawUnlockedLevel: 1,
    jigsawCompleted: {},
    memoryUnlockedLevel: 1,
    memoryCompleted: {},
    achievements: [],
    dailyChallengesDate: today,
    dailyChallenges: createDailyChallenges(),
    gameStats: {
      chess: emptyStats(),
      tictactoe: emptyStats(),
      blocky: emptyStats(),
      freekey: emptyStats(),
      panda: emptyStats(),
      arrow: emptyStats(),
      watersort: emptyStats(),
      match3: emptyStats(),
      sliding: emptyStats(),
      jigsaw: emptyStats(),
      memory: emptyStats(),
      slingpuck: emptyStats(),
      cornhole: emptyStats(),
      carrom: emptyStats(),
      dotsboxes: emptyStats(),
      tennis: emptyStats(),
      airhockey: emptyStats(),
      fruitmerge: emptyStats(),
      slotcars: emptyStats(),
      basketball: emptyStats(),
      snooker: emptyStats(),
      snakes: emptyStats(),
      pinball: emptyStats(),
      racingcars: emptyStats(),
      tanks: emptyStats(),
      fourinarow: emptyStats(),
      trafficjam: emptyStats(),
      handslap: emptyStats(),
      pool: emptyStats(),
      rps: emptyStats(),
      minigolf: emptyStats(),
      shipbattle: emptyStats(),
      lastsashimi: emptyStats(),
      starcatcher: emptyStats(),
      seabattle: emptyStats(),
      pingpong: emptyStats(),
      spinwar: emptyStats(),
      knifethrower: emptyStats(),
      pulltherope: emptyStats(),
    },
    gameHistory: [],
    settings: {
      soundEnabled: true,
      musicEnabled: false,
      vibrationEnabled: true,
      language: 'en',
      theme: 'dark',
      analyticsConsent: true,
    },
  };
}

export function loadProgress(): PlayerProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('puzzles_game_hammad_v1');
    if (!raw) return getDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    const defaults = getDefaultProgress();
    const today = todayKey();

    const dailyChallenges =
      parsed.dailyChallengesDate === today && Array.isArray(parsed.dailyChallenges)
        ? parsed.dailyChallenges
        : createDailyChallenges();

    const mergedStats: Record<GameKey, GameStatEntry> = { ...defaults.gameStats };
    if (parsed.gameStats) {
      (Object.keys(defaults.gameStats) as GameKey[]).forEach((k) => {
        if (parsed.gameStats?.[k]) {
          mergedStats[k] = { ...emptyStats(), ...parsed.gameStats[k] };
        }
      });
    }

    return {
      ...defaults,
      ...parsed,
      hearts: Math.max(0, Math.min(defaults.maxHeartCap, Number(parsed.hearts ?? defaults.hearts))),
      coins: Math.max(0, Number(parsed.coins ?? defaults.coins)),
      xp: Math.max(0, Number(parsed.xp ?? defaults.xp)),
      hints: Math.max(0, Number(parsed.hints ?? defaults.hints)),
      lastDailyCoinClaimServerMs: Math.max(0, Number(parsed.lastDailyCoinClaimServerMs ?? 0)),
      detectedCountry: typeof parsed.detectedCountry === 'string' ? parsed.detectedCountry : '',
      detectedTimezone: typeof parsed.detectedTimezone === 'string' ? parsed.detectedTimezone : '',
      puzzleUnlockedLevel: Math.max(1, Math.min(1000, Number(parsed.puzzleUnlockedLevel ?? 1))),
      puzzleCompleted: parsed.puzzleCompleted ?? {},
      waterSortUnlockedLevel: Math.max(1, Math.min(60, Number(parsed.waterSortUnlockedLevel ?? 1))),
      waterSortCompleted: parsed.waterSortCompleted ?? {},
      freeKeyUnlockedLevel: Math.max(1, Math.min(25, Number(parsed.freeKeyUnlockedLevel ?? 1))),
      freeKeyCompleted: parsed.freeKeyCompleted ?? {},
      pandaUnlockedLevel: Math.max(1, Math.min(20, Number(parsed.pandaUnlockedLevel ?? 1))),
      pandaCompleted: parsed.pandaCompleted ?? {},
      match3UnlockedLevel: Math.max(1, Math.min(30, Number(parsed.match3UnlockedLevel ?? 1))),
      match3Completed: parsed.match3Completed ?? {},
      slidingUnlockedLevel: Math.max(1, Math.min(20, Number(parsed.slidingUnlockedLevel ?? 1))),
      slidingCompleted: parsed.slidingCompleted ?? {},
      jigsawUnlockedLevel: Math.max(1, Math.min(15, Number(parsed.jigsawUnlockedLevel ?? 1))),
      jigsawCompleted: parsed.jigsawCompleted ?? {},
      memoryUnlockedLevel: Math.max(1, Math.min(20, Number(parsed.memoryUnlockedLevel ?? 1))),
      memoryCompleted: parsed.memoryCompleted ?? {},
      dailyChallengesDate: today,
      dailyChallenges,
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
      gameStats: mergedStats,
      gameHistory: Array.isArray(parsed.gameHistory) ? parsed.gameHistory.slice(0, 40) : [],
      settings: {
        ...defaults.settings,
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return getDefaultProgress();
  }
}

export function saveProgress(progress: PlayerProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function clearAllProgress(): PlayerProgress {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('puzzles_game_hammad_v1');
  } catch {
    // Ignore
  }
  const fresh = getDefaultProgress();
  saveProgress(fresh);
  return fresh;
}

export function computeCompletedLevelsCount(p: PlayerProgress): number {
  return (
    Object.keys(p.puzzleCompleted).length +
    Object.keys(p.waterSortCompleted).length +
    Object.keys(p.freeKeyCompleted).length +
    Object.keys(p.pandaCompleted).length +
    Object.keys(p.match3Completed || {}).length +
    Object.keys(p.slidingCompleted || {}).length +
    Object.keys(p.jigsawCompleted || {}).length +
    Object.keys(p.memoryCompleted || {}).length
  );
}

export function computeTotalStars(p: PlayerProgress): number {
  const sumMap = (m?: Record<number, number>) =>
    m ? Object.values(m).reduce((acc, s) => acc + (Number(s) || 0), 0) : 0;
  return (
    sumMap(p.puzzleCompleted) +
    sumMap(p.waterSortCompleted) +
    sumMap(p.freeKeyCompleted) +
    sumMap(p.pandaCompleted) +
    sumMap(p.match3Completed) +
    sumMap(p.slidingCompleted) +
    sumMap(p.jigsawCompleted) +
    sumMap(p.memoryCompleted)
  );
}

export function computeTotalScore(p: PlayerProgress): number {
  const statsTotal = Object.values(p.gameStats).reduce((sum, s) => sum + (s.bestScore || 0), 0);
  return Math.max(statsTotal, p.blockyBestScore + p.pandaBestScore + p.xp);
}
