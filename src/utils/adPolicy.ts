export interface CompletedMatchAdEntry {
  matchId: string;
  gameId: string;
  isOnline: boolean;
  completedAtMs: number;
}

export interface InterstitialTransitionContext {
  inActiveGameplay: boolean;
  inActiveTurn: boolean;
  inActiveOnlineMatch: boolean;
  adLoaded: boolean;
  nowMs?: number;
}

export interface InterstitialDecision {
  shouldShow: boolean;
  reason:
    | 'approved'
    | 'no_completed_match'
    | 'active_gameplay'
    | 'active_turn'
    | 'active_online_match'
    | 'duplicate_match'
    | 'cooldown_active'
    | 'ad_not_loaded';
  matchId?: string;
  gameId?: string;
}

export const DEFAULT_INTERSTITIAL_COOLDOWN_MS = 25_000;

/**
 * Pure, deterministic state machine governing post-match Interstitial ads.
 * Ensures ads never fire during active gameplay, mid-turn, or inside active
 * online rooms, deduplicates per matchId, enforces cooldown, and skips unloaded ads.
 */
export class InterstitialPolicyController {
  private pendingMatch: CompletedMatchAdEntry | null = null;
  private readonly shownMatchIds = new Set<string>();
  private lastShownAtMs = 0;
  private readonly cooldownMs: number;

  constructor(cooldownMs = DEFAULT_INTERSTITIAL_COOLDOWN_MS) {
    this.cooldownMs = cooldownMs;
  }

  queueCompletedMatch(entry: Omit<CompletedMatchAdEntry, 'completedAtMs'> & { completedAtMs?: number }): boolean {
    if (!entry.matchId || this.shownMatchIds.has(entry.matchId)) {
      return false;
    }
    this.pendingMatch = {
      matchId: entry.matchId,
      gameId: entry.gameId,
      isOnline: entry.isOnline,
      completedAtMs: entry.completedAtMs ?? Date.now(),
    };
    return true;
  }

  hasPendingMatch(): boolean {
    return this.pendingMatch !== null;
  }

  clearPending(): void {
    this.pendingMatch = null;
  }

  tryConsumeOnSafeTransition(ctx: InterstitialTransitionContext): InterstitialDecision {
    const match = this.pendingMatch;
    if (!match) {
      return { shouldShow: false, reason: 'no_completed_match' };
    }
    if (ctx.inActiveGameplay) {
      return { shouldShow: false, reason: 'active_gameplay', matchId: match.matchId, gameId: match.gameId };
    }
    if (ctx.inActiveTurn) {
      return { shouldShow: false, reason: 'active_turn', matchId: match.matchId, gameId: match.gameId };
    }
    if (ctx.inActiveOnlineMatch) {
      return { shouldShow: false, reason: 'active_online_match', matchId: match.matchId, gameId: match.gameId };
    }
    if (this.shownMatchIds.has(match.matchId)) {
      this.pendingMatch = null;
      return { shouldShow: false, reason: 'duplicate_match', matchId: match.matchId, gameId: match.gameId };
    }

    const nowMs = ctx.nowMs ?? Date.now();
    if (this.lastShownAtMs > 0 && nowMs - this.lastShownAtMs < this.cooldownMs) {
      return { shouldShow: false, reason: 'cooldown_active', matchId: match.matchId, gameId: match.gameId };
    }

    // Consume pending match so repeated taps or unloaded fallbacks never trigger a stale ad later
    this.pendingMatch = null;
    this.shownMatchIds.add(match.matchId);

    if (!ctx.adLoaded) {
      return { shouldShow: false, reason: 'ad_not_loaded', matchId: match.matchId, gameId: match.gameId };
    }

    this.lastShownAtMs = nowMs;
    return {
      shouldShow: true,
      reason: 'approved',
      matchId: match.matchId,
      gameId: match.gameId,
    };
  }
}

export function isInterstitialAdReady(): boolean {
  if (typeof window === 'undefined') return true;
  const bridge = window.AndroidAdMobBridge;
  if (bridge && typeof bridge.isInterstitialReady === 'function') {
    try {
      return Boolean(bridge.isInterstitialReady());
    } catch {
      return false;
    }
  }
  // In web preview without native bridge, fallback interstitial card is ready
  return true;
}
