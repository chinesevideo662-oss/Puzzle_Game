export type AppScreen =
  | 'splash'
  | 'home'
  | 'puzzle-levels'
  | 'puzzle-play'
  | 'watersort-levels'
  | 'watersort-play'
  | 'chess'
  | 'tictactoe'
  | 'blocky'
  | 'freekey'
  | 'panda'
  | 'match3'
  | 'sliding'
  | 'jigsaw'
  | 'memory'
  | 'slingpuck'
  | 'cornhole'
  | 'carrom'
  | 'dotsboxes'
  | 'tennis'
  | 'airhockey'
  | 'fruitmerge'
  | 'slotcars'
  | 'basketball'
  | 'snooker'
  | 'snakes'
  | 'pinball'
  | 'racingcars'
  | 'tanks'
  | 'fourinarow'
  | 'trafficjam'
  | 'handslap'
  | 'pool'
  | 'rps'
  | 'minigolf'
  | 'shipbattle'
  | 'lastsashimi'
  | 'starcatcher'
  | 'seabattle'
  | 'pingpong'
  | 'spinwar'
  | 'knifethrower'
  | 'pulltherope'
  | 'friends'
  | 'notifications'
  | 'profile'
  | 'shop'
  | 'settings'
  | 'privacy'
  | 'terms'
  | 'android-kit'
  | 'admin';

export type GameKey =
  | 'chess'
  | 'tictactoe'
  | 'blocky'
  | 'freekey'
  | 'panda'
  | 'arrow'
  | 'watersort'
  | 'match3'
  | 'sliding'
  | 'jigsaw'
  | 'memory'
  | 'slingpuck'
  | 'cornhole'
  | 'carrom'
  | 'dotsboxes'
  | 'tennis'
  | 'airhockey'
  | 'fruitmerge'
  | 'slotcars'
  | 'basketball'
  | 'snooker'
  | 'snakes'
  | 'pinball'
  | 'racingcars'
  | 'tanks'
  | 'fourinarow'
  | 'trafficjam'
  | 'handslap'
  | 'pool'
  | 'rps'
  | 'minigolf'
  | 'shipbattle'
  | 'lastsashimi'
  | 'starcatcher'
  | 'seabattle'
  | 'pingpong'
  | 'spinwar'
  | 'knifethrower'
  | 'pulltherope';

export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export interface GridPoint {
  x: number;
  y: number;
}

export interface ArrowPiece {
  id: string;
  points: GridPoint[];
  direction: Direction;
  removed?: boolean;
}

export type DifficultyTier = 'Easy' | 'Normal' | 'Hard' | 'Master';

export interface PuzzleLevelData {
  level: number;
  cols: number;
  rows: number;
  difficulty: DifficultyTier;
  shapeLabel: string;
  arrows: ArrowPiece[];
}

export type LiquidColorId =
  | 'crimson'
  | 'cobalt'
  | 'amber'
  | 'emerald'
  | 'violet'
  | 'cyan'
  | 'magenta'
  | 'lime'
  | 'coral'
  | 'indigo';

export interface LiquidColorSpec {
  id: LiquidColorId;
  name: string;
  fill: string;
  highlight: string;
  dark: string;
}

export type WaterTube = LiquidColorId[];

export interface WaterSortLevelData {
  level: number;
  difficulty: DifficultyTier;
  colorCount: number;
  emptyTubes: number;
  parMoves: number;
  initialTubes: WaterTube[];
}

export type LanguageCode = 'en' | 'es' | 'ur' | 'ar';
export type ThemeMode = 'dark' | 'light';

export interface AppSettings {
  soundEnabled: boolean;
  musicEnabled: boolean;
  vibrationEnabled: boolean;
  language: LanguageCode;
  theme: ThemeMode;
  analyticsConsent: boolean;
}

export interface GameStatEntry {
  matchesPlayed: number;
  matchesWon: number;
  bestScore: number;
  totalTimeSec: number;
}

export interface GameHistoryEntry {
  id: string;
  gameId: GameKey;
  title: string;
  result: 'win' | 'loss' | 'draw' | 'completed';
  score: number;
  timestamp: string;
}

export interface DailyChallengeItem {
  id: string;
  gameId: GameKey;
  title: string;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardXp: number;
  claimed: boolean;
}

export interface PlayerProgress {
  displayName: string;
  xp: number;
  coins: number;
  hearts: number;
  maxStartingHearts: number;
  maxHeartCap: number;
  hints: number;
  lastDailyLoginDate: string;
  lastDailyCoinClaimServerMs: number;
  detectedCountry: string;
  detectedTimezone: string;
  dailyLoginStreak: number;
  puzzleUnlockedLevel: number; // 1..1000
  puzzleCompleted: Record<number, number>;
  puzzleHints: number;
  waterSortUnlockedLevel: number; // 1..60
  waterSortCompleted: Record<number, number>;
  waterSortHints: number;
  freeKeyUnlockedLevel: number; // 1..25
  freeKeyCompleted: Record<number, number>;
  pandaUnlockedLevel: number; // 1..20
  pandaCompleted: Record<number, number>;
  pandaBestScore: number;
  blockyBestScore: number;
  match3UnlockedLevel: number;
  match3Completed: Record<number, number>;
  slidingUnlockedLevel: number;
  slidingCompleted: Record<number, number>;
  jigsawUnlockedLevel: number;
  jigsawCompleted: Record<number, number>;
  memoryUnlockedLevel: number;
  memoryCompleted: Record<number, number>;
  achievements: string[];
  dailyChallengesDate: string;
  dailyChallenges: DailyChallengeItem[];
  gameStats: Record<GameKey, GameStatEntry>;
  gameHistory: GameHistoryEntry[];
  settings: AppSettings;
}

export type RewardPurpose = 'coins' | 'heart' | 'hint' | 'continue';

export interface OnlineRoomSnapshot {
  roomId: string;
  gameType: GameKey;
  hostUid: string;
  guestUid: string;
  player1Name: string;
  player2Name: string;
  player1Avatar?: string;
  player2Avatar?: string;
  currentTurnUid: string;
  status: 'waiting' | 'playing' | 'finished' | 'abandoned';
  winnerUid: string;
  turnNumber: number;
  p1Score: number;
  p2Score: number;
  statePayload: Record<string, unknown>;
  guestState?: Record<string, unknown>;
  lastMoveByUid: string;
  hostConnected: boolean;
  guestConnected: boolean;
  rematchHostReady?: boolean;
  rematchGuestReady?: boolean;
  rematchRoomId?: string;
}

export interface OnlineMultiplayerProps {
  currentUserUid?: string;
  currentPlayerName?: string;
  currentPlayerAvatar?: string;
  activeOnlineRoom?: OnlineRoomSnapshot | null;
  onReplaceOnlineRoom?: (room: OnlineRoomSnapshot | null) => void;
  onOpenFriends?: () => void;
  onRecordOnlineResult?: (outcome: 'win' | 'loss' | 'draw', score?: number, durationSec?: number) => void;
}

