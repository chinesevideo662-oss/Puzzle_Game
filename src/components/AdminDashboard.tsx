import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  Download,
  Gamepad2,
  Globe2,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { apiUrl } from '../utils/apiBase';
import {
  adminLogAction,
  adminProcessDeletionRequest,
  adminToggleUserStatus,
  checkIsAdmin,
  CloudAdminAccount,
  CloudAdminLog,
  CloudGameEvent,
  CloudSessionRecord,
  CloudUserProfile,
  fetchAdminDashboardData,
  fetchAdminsList,
  GameId,
  saveAdminRole,
} from '../lib/firestoreService';

type AdminTab = 'overview' | 'live' | 'countries' | 'games' | 'users';
type DateRangePreset = 'today' | 'yesterday' | '7d' | '30d' | '90d' | 'custom';

const GAME_LABELS: Record<GameId, string> = {
  arrow: 'Arrow Puzzle',
  watersort: 'Colored Water Sort',
  chess: 'Chess Pro',
  tictactoe: 'Tic Tac Toe Ultimate',
  blocky: 'Blocky Blast Puzzle',
  freekey: 'Free the Key',
  panda: 'Panda Bubble Shooter',
  match3: 'Match 3',
  sliding: 'Sliding Puzzle',
  jigsaw: 'Jigsaw Puzzle',
  memory: 'Memory',
  slingpuck: '2 Player Sling Puck',
  cornhole: '2 Player Cornhole',
  carrom: '2 Player Carrom',
  dotsboxes: 'Dots and Boxes',
  tennis: '2 Player Tennis',
  airhockey: 'Air Hockey',
  fruitmerge: 'Fruit Merge',
  slotcars: 'Slot Cars',
  basketball: '2 Player Basketball',
  snooker: 'Snooker Pro',
  snakes: 'Snakes Arena',
  pinball: 'Pinball Neon',
  racingcars: 'Racing Cars',
  tanks: 'Tank Battle',
  fourinarow: '4 in a Row',
  trafficjam: 'Traffic Jam',
  handslap: 'Hand Slap',
  pool: '8-Ball Pool',
  rps: 'Rock Paper Scissors',
  minigolf: 'Mini Golf',
  shipbattle: 'Ship Battle',
  lastsashimi: 'Last Sashimi',
  starcatcher: 'Star Catcher',
  seabattle: 'Sea Battle',
  pingpong: 'Ping Pong',
  spinwar: 'Spin War',
  knifethrower: 'Target Thrower',
  pulltherope: 'Pull the Rope',
};

const ALL_GAME_IDS: GameId[] = Object.keys(GAME_LABELS) as GameId[];

// Approximate world map marker coordinates (SVG 800x400 equirectangular projection)
const COUNTRY_COORDS: Record<string, { x: number; y: number }> = {
  'United States': { x: 185, y: 135 },
  Canada: { x: 180, y: 90 },
  Mexico: { x: 175, y: 170 },
  Brazil: { x: 275, y: 265 },
  Argentina: { x: 255, y: 315 },
  'United Kingdom': { x: 385, y: 100 },
  Germany: { x: 418, y: 105 },
  France: { x: 398, y: 118 },
  Spain: { x: 385, y: 132 },
  Italy: { x: 422, y: 130 },
  Netherlands: { x: 408, y: 102 },
  Turkey: { x: 465, y: 135 },
  Egypt: { x: 460, y: 165 },
  Nigeria: { x: 412, y: 205 },
  'South Africa': { x: 448, y: 300 },
  'Saudi Arabia': { x: 495, y: 172 },
  'United Arab Emirates': { x: 520, y: 172 },
  Pakistan: { x: 552, y: 155 },
  India: { x: 572, y: 178 },
  Bangladesh: { x: 598, y: 175 },
  Indonesia: { x: 645, y: 240 },
  Malaysia: { x: 625, y: 222 },
  Singapore: { x: 628, y: 228 },
  Thailand: { x: 618, y: 196 },
  Vietnam: { x: 632, y: 192 },
  Philippines: { x: 668, y: 198 },
  Japan: { x: 695, y: 138 },
  'South Korea': { x: 675, y: 140 },
  Australia: { x: 690, y: 295 },
  Russia: { x: 560, y: 80 },
  Global: { x: 400, y: 200 },
  Unknown: { x: 400, y: 200 },
};

function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') return Date.parse(ts) || 0;
  if (typeof ts === 'object' && ts !== null) {
    const obj = ts as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return 0;
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return `${m}m ${rem}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export const AdminDashboard: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [role, setRole] = useState<'super_admin' | 'admin' | null>(null);
  const [authError, setAuthError] = useState('');

  // Server-Side MFA State (held strictly in memory, never localStorage)
  const [mfaStatusLoading, setMfaStatusLoading] = useState(false);
  const [mfaConfigured, setMfaConfigured] = useState(true);
  const [canConfigureMfa, setCanConfigureMfa] = useState(false);
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [mfaError, setMfaError] = useState('');
  const [mfaSubmitting, setMfaSubmitting] = useState(false);

  // Dashboard Data State
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState('');
  const [users, setUsers] = useState<CloudUserProfile[]>([]);
  const [sessions, setSessions] = useState<CloudSessionRecord[]>([]);
  const [events, setEvents] = useState<CloudGameEvent[]>([]);
  const [logs, setLogs] = useState<CloudAdminLog[]>([]);
  const [deletionRequests, setDeletionRequests] = useState<
    { reqId: string; uid: string; status: string; createdAt?: unknown }[]
  >([]);
  const [adminsList, setAdminsList] = useState<CloudAdminAccount[]>([]);

  // UI & Filter State
  const [tab, setTab] = useState<AdminTab>('overview');
  const [rangePreset, setRangePreset] = useState<DateRangePreset>('7d');
  const [customFrom, setCustomFrom] = useState(() => new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10));
  const [customTo, setCustomTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedCountry, setSelectedCountry] = useState<string>('ALL');
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');

  // RBAC Add Admin inputs
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'admin' | 'super_admin'>('admin');
  const [newMfaPassInput, setNewMfaPassInput] = useState('');
  const [resetMfaBusy, setResetMfaBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState('');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthError('');
      setMfaToken(null);
      if (!u) {
        setRole(null);
        setAuthReady(true);
        return;
      }
      const res = await checkIsAdmin(u);
      if (!res.isAdmin) {
        setRole(null);
        setAuthError('Access denied: This Google account does not have authorized Admin privileges.');
        setAuthReady(true);
        return;
      }
      setRole(res.role);
      setAuthReady(true);

      // Check Server MFA configuration status
      setMfaStatusLoading(true);
      try {
        const idToken = await u.getIdToken();
        const resp = await fetch(apiUrl('/api/admin/mfa/status'), {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const body = (await resp.json()) as {
          ok?: boolean;
          configured?: boolean;
          canConfigure?: boolean;
          error?: string;
        };
        if (resp.ok && body.ok) {
          setMfaConfigured(Boolean(body.configured));
          setCanConfigureMfa(Boolean(body.canConfigure));
        } else {
          setMfaError(body.error || 'Unable to verify server security status.');
        }
      } catch {
        setMfaError('Network error while checking Admin MFA status.');
      } finally {
        setMfaStatusLoading(false);
      }
    });
    return () => unsub();
  }, []);

  const refreshDashboard = useCallback(async () => {
    if (!user || !role || !mfaToken) return;
    setLoadingData(true);
    setDataError('');
    try {
      const data = await fetchAdminDashboardData();
      setUsers(data.users);
      setSessions(data.sessions);
      setEvents(data.events);
      setLogs(data.logs);
      setDeletionRequests(data.deletionRequests);
      if (role === 'super_admin') {
        const list = await fetchAdminsList();
        setAdminsList(list);
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to load Firestore analytics.');
    } finally {
      setLoadingData(false);
    }
  }, [user, role, mfaToken]);

  useEffect(() => {
    if (mfaToken) {
      refreshDashboard();
    }
  }, [mfaToken, refreshDashboard]);

  const handleGoogleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setMfaSubmitting(true);
    setMfaError('');
    try {
      const idToken = await user.getIdToken();
      const endpoint = mfaConfigured ? '/api/admin/mfa/verify' : '/api/admin/mfa/setup';
      const resp = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const body = (await resp.json()) as { ok?: boolean; mfaToken?: string; error?: string };
      if (!resp.ok || !body.ok || !body.mfaToken) {
        setMfaError(body.error || 'Verification failed.');
        return;
      }
      setMfaConfigured(true);
      setMfaToken(body.mfaToken);
      setPasscodeInput('');
      await adminLogAction(user.uid, 'ADMIN_MFA_LOGIN', user.uid, `Verified ${role} portal session`).catch(() => {});
    } catch {
      setMfaError('Security verification request failed.');
    } finally {
      setMfaSubmitting(false);
    }
  };

  const handleAdminSignOut = async () => {
    setMfaToken(null);
    await signOut(auth);
  };

  // --- Date Range Bounds ---
  const [rangeStartMs, rangeEndMs] = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (rangePreset === 'today') return [startOfToday, Date.now()];
    if (rangePreset === 'yesterday') return [startOfToday - 86400000, startOfToday - 1];
    if (rangePreset === '7d') return [Date.now() - 7 * 86400000, Date.now()];
    if (rangePreset === '30d') return [Date.now() - 30 * 86400000, Date.now()];
    if (rangePreset === '90d') return [Date.now() - 90 * 86400000, Date.now()];
    const fromMs = Date.parse(`${customFrom}T00:00:00`) || 0;
    const toMs = (Date.parse(`${customTo}T23:59:59`) || Date.now()) + 999;
    return [fromMs, toMs];
  }, [rangePreset, customFrom, customTo]);

  // --- Derived Real Analytics Metrics ---
  const analytics = useMemo(() => {
    const now = Date.now();
    const dayAgo = now - 86400000;
    const weekAgo = now - 7 * 86400000;
    const monthAgo = now - 30 * 86400000;
    const liveCutoff = now - 95000; // active heartbeat within 95s

    const filteredSessions = sessions.filter((s) => {
      const t = toMillis(s.startedAt) || toMillis(s.lastHeartbeatAt);
      const inDate = t >= rangeStartMs && t <= rangeEndMs;
      const inCountry = selectedCountry === 'ALL' || (s.country || 'Unknown') === selectedCountry;
      return inDate && inCountry;
    });

    const filteredEvents = events.filter((ev) => {
      const t = toMillis(ev.createdAt);
      const inDate = t >= rangeStartMs && t <= rangeEndMs;
      const inCountry = selectedCountry === 'ALL' || (ev.country || 'Unknown') === selectedCountry;
      return inDate && inCountry;
    });

    const liveSessions = sessions.filter((s) => {
      const hb = toMillis(s.lastHeartbeatAt);
      return s.status === 'active' && hb >= liveCutoff;
    });

    const dauSet = new Set<string>();
    const wauSet = new Set<string>();
    const mauSet = new Set<string>();
    users.forEach((u) => {
      const t = toMillis(u.lastActiveAt);
      if (t >= dayAgo) dauSet.add(u.uid);
      if (t >= weekAgo) wauSet.add(u.uid);
      if (t >= monthAgo) mauSet.add(u.uid);
    });

    const uniqueInPeriod = new Set(filteredSessions.map((s) => s.uid));
    const totalPlayTimeSec = filteredSessions.reduce((sum, s) => sum + (s.durationSec || 0), 0);
    const avgSessionDurationSec =
      filteredSessions.length > 0 ? Math.round(totalPlayTimeSec / filteredSessions.length) : 0;

    const totalGamesPlayed = filteredEvents.filter((e) => e.eventType === 'match_start').length;
    const completedGames = filteredEvents.filter((e) => e.eventType === 'match_complete').length;
    const abandonedGames = filteredEvents.filter((e) => e.eventType === 'match_abandon').length;
    const returningUsers = users.filter((u) => (u.totalSessions || 0) > 1).length;
    const returningRate = users.length > 0 ? Math.round((returningUsers / users.length) * 100) : 0;

    const gameStatsMap = Object.fromEntries(
      ALL_GAME_IDS.map((id) => [
        id,
        { views: 0, starts: 0, completes: 0, abandons: 0, totalDurationSec: 0, bestScore: 0, players: new Set<string>() },
      ])
    ) as Record<
      GameId,
      {
        views: number;
        starts: number;
        completes: number;
        abandons: number;
        totalDurationSec: number;
        bestScore: number;
        players: Set<string>;
      }
    >;

    filteredEvents.forEach((ev) => {
      const g = gameStatsMap[ev.gameId];
      if (!g) return;
      g.players.add(ev.uid);
      if (ev.eventType === 'game_view') g.views++;
      if (ev.eventType === 'match_start') g.starts++;
      if (ev.eventType === 'match_complete') {
        g.completes++;
        g.totalDurationSec += ev.durationSec || 0;
        g.bestScore = Math.max(g.bestScore, ev.score || 0);
      }
      if (ev.eventType === 'match_abandon') {
        g.abandons++;
        g.totalDurationSec += ev.durationSec || 0;
      }
    });

    const gameRows = ALL_GAME_IDS.map((id) => {
      const g = gameStatsMap[id];
      const totalEngagements = g.starts + g.views;
      const completionRate = g.starts > 0 ? Math.round((g.completes / g.starts) * 100) : 0;
      const avgDuration = g.completes + g.abandons > 0 ? Math.round(g.totalDurationSec / (g.completes + g.abandons)) : 0;
      return {
        id,
        label: GAME_LABELS[id],
        views: g.views,
        starts: g.starts,
        completes: g.completes,
        abandons: g.abandons,
        uniquePlayers: g.players.size,
        totalDurationSec: g.totalDurationSec,
        avgDurationSec: avgDuration,
        completionRate,
        bestScore: g.bestScore,
        engagement: totalEngagements,
      };
    });

    const sortedByStarts = [...gameRows].sort((a, b) => b.engagement - a.engagement);
    const mostPopular = sortedByStarts[0]?.engagement > 0 ? sortedByStarts[0].label : 'No activity yet';
    const leastPlayed =
      sortedByStarts.length > 0 && sortedByStarts.some((r) => r.engagement > 0)
        ? sortedByStarts[sortedByStarts.length - 1].label
        : 'No activity yet';

    // Country aggregation
    const countryMap = new Map<
      string,
      { users: Set<string>; live: number; sessions: number; playTimeSec: number; gameCounts: Record<string, number> }
    >();
    users.forEach((u) => {
      const c = u.country || 'Unknown';
      if (!countryMap.has(c)) {
        countryMap.set(c, { users: new Set(), live: 0, sessions: 0, playTimeSec: 0, gameCounts: {} });
      }
      countryMap.get(c)!.users.add(u.uid);
    });
    filteredSessions.forEach((s) => {
      const c = s.country || 'Unknown';
      if (!countryMap.has(c)) {
        countryMap.set(c, { users: new Set(), live: 0, sessions: 0, playTimeSec: 0, gameCounts: {} });
      }
      const row = countryMap.get(c)!;
      row.users.add(s.uid);
      row.sessions++;
      row.playTimeSec += s.durationSec || 0;
    });
    liveSessions.forEach((s) => {
      const c = s.country || 'Unknown';
      if (countryMap.has(c)) countryMap.get(c)!.live++;
    });
    filteredEvents.forEach((ev) => {
      const c = ev.country || 'Unknown';
      if (!countryMap.has(c)) {
        countryMap.set(c, { users: new Set(), live: 0, sessions: 0, playTimeSec: 0, gameCounts: {} });
      }
      const gc = countryMap.get(c)!.gameCounts;
      gc[ev.gameId] = (gc[ev.gameId] || 0) + 1;
    });

    const countryRows = Array.from(countryMap.entries())
      .map(([country, info]) => {
        const topEntry = Object.entries(info.gameCounts).sort((a, b) => b[1] - a[1])[0];
        return {
          country,
          totalUsers: info.users.size,
          liveUsers: info.live,
          sessions: info.sessions,
          playTimeSec: info.playTimeSec,
          topGame: topEntry ? GAME_LABELS[topEntry[0] as GameId] || topEntry[0] : '—',
        };
      })
      .sort((a, b) => b.totalUsers - a.totalUsers);

    // Daily trend buckets (last 7 days within filter)
    const dayBuckets: { date: string; sessions: number; events: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      dayBuckets.push({
        date: d,
        sessions: sessions.filter((s) => new Date(toMillis(s.startedAt) || toMillis(s.lastHeartbeatAt)).toISOString().slice(0, 10) === d).length,
        events: events.filter((e) => new Date(toMillis(e.createdAt)).toISOString().slice(0, 10) === d).length,
      });
    }

    return {
      totalUsers: users.length,
      uniqueUsersInRange: uniqueInPeriod.size,
      dau: dauSet.size,
      wau: wauSet.size,
      mau: mauSet.size,
      liveSessions,
      avgSessionDurationSec,
      totalPlayTimeSec,
      mostPopular,
      leastPlayed,
      totalGamesPlayed,
      completedGames,
      abandonedGames,
      returningRate,
      gameRows,
      countryRows,
      dayBuckets,
      recentEndedSessions: sessions.filter((s) => s.status === 'ended').slice(0, 20),
    };
  }, [users, sessions, events, rangeStartMs, rangeEndMs, selectedCountry]);

  const filteredUsersList = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (selectedCountry !== 'ALL' && (u.country || 'Unknown') !== selectedCountry) return false;
      if (userStatusFilter !== 'all' && u.status !== userStatusFilter) return false;
      if (q && !u.uid.toLowerCase().includes(q) && !u.displayName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users, selectedCountry, userStatusFilter, userSearch]);

  const handleExportCsv = async () => {
    const headers = ['Metric', 'Value'];
    const summaryRows: [string, string | number][] = [
      ['Total Users', analytics.totalUsers],
      ['Unique Users (Filtered)', analytics.uniqueUsersInRange],
      ['DAU', analytics.dau],
      ['WAU', analytics.wau],
      ['MAU', analytics.mau],
      ['Live Active Users', analytics.liveSessions.length],
      ['Avg Session Duration (sec)', analytics.avgSessionDurationSec],
      ['Total Play Time (sec)', analytics.totalPlayTimeSec],
      ['Most Popular Game', analytics.mostPopular],
      ['Least Played Game', analytics.leastPlayed],
      ['Total Games Started', analytics.totalGamesPlayed],
      ['Completed Games', analytics.completedGames],
      ['Abandoned Games', analytics.abandonedGames],
      ['Returning Users %', `${analytics.returningRate}%`],
    ];
    const lines = [
      headers.join(','),
      ...summaryRows.map(([k, v]) => `"${k}","${String(v).replace(/"/g, '""')}"`),
      '',
      'Country,Total Users,Live Now,Sessions,Playtime Sec,Top Game',
      ...analytics.countryRows.map(
        (c) => `"${c.country}",${c.totalUsers},${c.liveUsers},${c.sessions},${c.playTimeSec},"${c.topGame}"`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `puzzles-admin-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    if (user) {
      await adminLogAction(user.uid, 'EXPORT_CSV', 'analytics', `Exported analytics report (${rangePreset})`).catch(() => {});
    }
  };

  // --- Gate 1: Loading / Google Sign-In ---
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <p className="text-sm text-slate-400">Initializing Private Admin Security Gate...</p>
      </div>
    );
  }

  if (!user || !role) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-7 space-y-5 shadow-2xl">
          <div className="w-12 h-12 rounded-2xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center">
            <ShieldAlert className="w-6 h-6 text-blue-400" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold">Private Admin Portal</h1>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Restricted management console for Puzzles Game. Authorized verified admin Google account and second-factor security passcode required.
            </p>
          </div>
          {authError && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-300">
              {authError}
            </div>
          )}
          <div className="space-y-2.5">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="w-full min-h-[42px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Back to Profile</span>
              </button>
            )}
            {!user ? (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Sign In with Authorized Google Account</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleAdminSignOut}
                className="w-full min-h-[46px] rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm"
              >
                Sign Out ({user.email})
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- Gate 2: Server-Side MFA Second-Factor Passcode ---
  if (!mfaToken) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={handleMfaSubmit}
          className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-7 space-y-5 shadow-2xl"
        >
          <div className="flex items-center justify-between">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <KeyRound className="w-6 h-6 text-emerald-400" />
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-800 text-cyan-400 uppercase">
              {role.replace('_', ' ')}
            </span>
          </div>

          <div>
            <h1 className="text-xl font-extrabold">
              {mfaConfigured ? 'Second-Factor Verification' : 'Set Server Admin Security Passcode'}
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              {mfaConfigured
                ? `Signed in as ${user.email}. Enter the server MFA passcode to unlock live Firestore analytics.`
                : canConfigureMfa
                  ? 'First-time setup: create a strong 8+ character security passcode stored hashed on the server.'
                  : 'Waiting for Super Admin server MFA setup.'}
            </p>
          </div>

          {mfaError && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-300">
              {mfaError}
            </div>
          )}

          <input
            type="password"
            required
            minLength={mfaConfigured ? 1 : 8}
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder={mfaConfigured ? 'Enter security passcode' : 'Create 8+ char security passcode'}
            className="w-full min-h-[46px] px-4 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:border-blue-500 outline-none"
          />

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={mfaSubmitting || mfaStatusLoading}
              className="flex-1 min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              <span>{mfaSubmitting ? 'Verifying...' : mfaConfigured ? 'Unlock Admin Console' : 'Save & Unlock'}</span>
            </button>
            <button
              type="button"
              onClick={handleAdminSignOut}
              className="min-h-[46px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold"
            >
              Sign Out
            </button>
          </div>
        </form>
      </div>
    );
  }

  // --- Full Admin Console ---
  const maxTrend = Math.max(1, ...analytics.dayBuckets.map((d) => Math.max(d.sessions, d.events)));
  const maxGameStart = Math.max(1, ...analytics.gameRows.map((g) => g.engagement));

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Admin Top Header */}
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-blue-400" />
          </div>
          <div>
            <h1 className="text-base font-extrabold">Puzzles Game · Admin Console</h1>
            <p className="text-[11px] text-slate-400">
              {user.email} · {role === 'super_admin' ? 'Super Admin' : 'Admin'} · Live Firestore Analytics
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
          )}
          <button
            type="button"
            onClick={refreshDashboard}
            disabled={loadingData}
            className="min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[38px] px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleAdminSignOut}
            className="min-h-[38px] px-3 rounded-xl bg-rose-500/15 text-rose-300 text-xs font-bold flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Global Filters & Navigation Tabs */}
        <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-900 border border-slate-800 rounded-2xl p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['overview', 'Overview', BarChart3],
                ['live', `Live (${analytics.liveSessions.length})`, Activity],
                ['countries', 'Countries & Map', Globe2],
                ['games', 'Game Analytics', Gamepad2],
                ['users', 'Users & Logs', Users],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  tab === id ? 'bg-blue-600 text-white' : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={rangePreset}
              onChange={(e) => setRangePreset(e.target.value as DateRangePreset)}
              className="min-h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-700 font-semibold"
              aria-label="Date range filter"
            >
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days</option>
              <option value="custom">Custom Range</option>
            </select>

            {rangePreset === 'custom' && (
              <>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="min-h-[36px] px-2 rounded-xl bg-slate-950 border border-slate-700"
                />
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="min-h-[36px] px-2 rounded-xl bg-slate-950 border border-slate-700"
                />
              </>
            )}

            <select
              value={selectedCountry}
              onChange={(e) => setSelectedCountry(e.target.value)}
              className="min-h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-700 font-semibold"
              aria-label="Country filter"
            >
              <option value="ALL">All Countries</option>
              {analytics.countryRows.map((c) => (
                <option key={c.country} value={c.country}>
                  {c.country}
                </option>
              ))}
            </select>
          </div>
        </section>

        {dataError && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs text-rose-300">
            {dataError}
          </div>
        )}
        {actionMessage && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 p-3 text-xs text-emerald-300">
            {actionMessage}
          </div>
        )}

        {/* TAB 1: OVERVIEW */}
        {tab === 'overview' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                ['Total Users', analytics.totalUsers.toLocaleString()],
                ['Unique Users (Range)', analytics.uniqueUsersInRange.toLocaleString()],
                ['DAU (24h)', analytics.dau.toLocaleString()],
                ['WAU (7d)', analytics.wau.toLocaleString()],
                ['MAU (30d)', analytics.mau.toLocaleString()],
                ['Live Active Users', analytics.liveSessions.length.toLocaleString()],
                ['Avg Session Duration', formatDuration(analytics.avgSessionDurationSec)],
                ['Total Play Time', formatDuration(analytics.totalPlayTimeSec)],
                ['Total Games Played', analytics.totalGamesPlayed.toLocaleString()],
                ['Completed Games', analytics.completedGames.toLocaleString()],
                ['Abandoned Games', analytics.abandonedGames.toLocaleString()],
                ['Returning Users %', `${analytics.returningRate}%`],
                ['Most Popular Game', analytics.mostPopular],
                ['Least Played Game', analytics.leastPlayed],
              ].map(([label, val]) => (
                <div key={label} className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
                  <p className="text-[11px] text-slate-400">{label}</p>
                  <p className="text-lg font-extrabold tabular-nums mt-1 truncate">{val}</p>
                </div>
              ))}
            </div>

            {/* 7-Day Real Activity Trend SVG Chart */}
            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">7-Day Sessions &amp; Events Trend (Real Firestore Records)</h2>
                <div className="flex items-center gap-4 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" /> Sessions
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" /> Game Events
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-2 items-end h-44 pt-4">
                {analytics.dayBuckets.map((b) => {
                  const sPct = Math.round((b.sessions / maxTrend) * 100);
                  const ePct = Math.round((b.events / maxTrend) * 100);
                  return (
                    <div key={b.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                      <div className="w-full flex items-end justify-center gap-1 flex-1">
                        <div
                          className="w-3 sm:w-5 rounded-t bg-blue-500 transition-all"
                          style={{ height: `${Math.max(4, sPct)}%` }}
                          title={`${b.sessions} sessions`}
                        />
                        <div
                          className="w-3 sm:w-5 rounded-t bg-emerald-400 transition-all"
                          style={{ height: `${Math.max(4, ePct)}%` }}
                          title={`${b.events} events`}
                        />
                      </div>
                      <span className="text-[10px] text-slate-400 tabular-nums">{b.date.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: LIVE ACTIVITY MONITOR */}
        {tab === 'live' && (
          <div className="space-y-5">
            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">Currently Active Sessions ({analytics.liveSessions.length})</h2>
                <span className="text-xs text-emerald-400">Live Heartbeat ≤ 95s</span>
              </div>
              {analytics.liveSessions.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">No active player sessions at this moment.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-2 pr-3">User UID</th>
                        <th className="py-2 pr-3">Country</th>
                        <th className="py-2 pr-3">Platform</th>
                        <th className="py-2 pr-3">Current Screen / Game</th>
                        <th className="py-2 pr-3">Duration</th>
                        <th className="py-2">Completed / Abandoned</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {analytics.liveSessions.map((s) => (
                        <tr key={s.sessionId}>
                          <td className="py-2.5 pr-3 font-mono text-[11px]">{s.uid.slice(0, 12)}...</td>
                          <td className="py-2.5 pr-3">{s.country}</td>
                          <td className="py-2.5 pr-3 uppercase">{s.platform}</td>
                          <td className="py-2.5 pr-3 font-semibold text-cyan-400">{s.activeGameId}</td>
                          <td className="py-2.5 pr-3 tabular-nums">{formatDuration(s.durationSec)}</td>
                          <td className="py-2.5 tabular-nums">
                            {s.completedGamesCount} / {s.abandonedGamesCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <h2 className="text-sm font-bold">Recent Ended Sessions (Confirmed vs Estimated End)</h2>
              {analytics.recentEndedSessions.length === 0 ? (
                <p className="text-xs text-slate-400">No ended sessions recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-2 pr-3">Session ID</th>
                        <th className="py-2 pr-3">Country</th>
                        <th className="py-2 pr-3">Duration</th>
                        <th className="py-2">End Verification</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {analytics.recentEndedSessions.map((s) => (
                        <tr key={s.sessionId}>
                          <td className="py-2 pr-3 font-mono text-[11px]">{s.sessionId.slice(0, 16)}...</td>
                          <td className="py-2 pr-3">{s.country}</td>
                          <td className="py-2 pr-3 tabular-nums">{formatDuration(s.durationSec)}</td>
                          <td className="py-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                s.isEstimatedEnd
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-emerald-500/15 text-emerald-300'
                              }`}
                            >
                              {s.isEstimatedEnd ? 'Estimated (Tab Hidden/Close)' : 'Confirmed End'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 3: COUNTRY ANALYTICS & WORLD MAP */}
        {tab === 'countries' && (
          <div className="space-y-5">
            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">Approximate Country Activity Map (Non-GPS)</h2>
                <span className="text-[11px] text-slate-400">Derived strictly from request headers; zero IP storage</span>
              </div>
              <div className="w-full overflow-hidden rounded-xl bg-slate-950 border border-slate-800 p-2">
                <svg viewBox="0 0 800 360" className="w-full max-h-[320px]">
                  {/* Stylized Simplified Continents Silhouette */}
                  <g fill="#1e293b" stroke="#334155" strokeWidth="1">
                    <path d="M95,70 L240,65 L255,125 L205,180 L150,185 L105,130 Z" />
                    <path d="M225,195 L295,215 L310,285 L265,335 L230,275 Z" />
                    <path d="M370,75 L465,70 L470,130 L375,138 Z" />
                    <path d="M375,150 L485,155 L495,235 L455,310 L405,285 L365,200 Z" />
                    <path d="M475,70 L705,72 L725,165 L640,210 L535,195 L485,140 Z" />
                    <path d="M645,250 L735,255 L740,320 L650,315 Z" />
                  </g>
                  {analytics.countryRows.map((c) => {
                    const pt = COUNTRY_COORDS[c.country] || { x: 400, y: 200 };
                    const radius = Math.min(18, 5 + Math.sqrt(c.totalUsers) * 3);
                    return (
                      <g
                        key={c.country}
                        className="cursor-pointer"
                        onClick={() => setSelectedCountry(c.country)}
                      >
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={radius + 4}
                          fill={c.liveUsers > 0 ? 'rgba(16,185,129,0.22)' : 'rgba(59,130,246,0.2)'}
                        />
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={radius}
                          fill={c.liveUsers > 0 ? '#10b981' : '#3b82f6'}
                          stroke="#ffffff"
                          strokeWidth="1.2"
                        />
                        <title>
                          {c.country}: {c.totalUsers} users ({c.liveUsers} live)
                        </title>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </section>

            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <h2 className="text-sm font-bold">Country Breakdown</h2>
              {analytics.countryRows.length === 0 ? (
                <p className="text-xs text-slate-400">No country data recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-2 pr-3">Country</th>
                        <th className="py-2 pr-3">Users</th>
                        <th className="py-2 pr-3">Live Now</th>
                        <th className="py-2 pr-3">Sessions</th>
                        <th className="py-2 pr-3">Total Playtime</th>
                        <th className="py-2">Top Game</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {analytics.countryRows.map((c) => (
                        <tr key={c.country}>
                          <td className="py-2.5 pr-3 font-bold">{c.country}</td>
                          <td className="py-2.5 pr-3 tabular-nums">{c.totalUsers}</td>
                          <td className="py-2.5 pr-3 tabular-nums text-emerald-400">{c.liveUsers}</td>
                          <td className="py-2.5 pr-3 tabular-nums">{c.sessions}</td>
                          <td className="py-2.5 pr-3 tabular-nums">{formatDuration(c.playTimeSec)}</td>
                          <td className="py-2.5">{c.topGame}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 4: GAME-WISE ANALYTICS */}
        {tab === 'games' && (
          <div className="space-y-5">
            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <h2 className="text-sm font-bold">Game Popularity Comparison</h2>
              <div className="space-y-2.5">
                {analytics.gameRows.map((g) => {
                  const pct = Math.round((g.engagement / maxGameStart) * 100);
                  return (
                    <div key={g.id} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold">{g.label}</span>
                        <span className="text-slate-400 tabular-nums">
                          {g.starts} starts · {g.completes} completes · {g.uniquePlayers} players
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden">
                        <div className="h-full bg-blue-500 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2 pr-3">Game</th>
                    <th className="py-2 pr-3">Views</th>
                    <th className="py-2 pr-3">Starts</th>
                    <th className="py-2 pr-3">Completes</th>
                    <th className="py-2 pr-3">Abandons</th>
                    <th className="py-2 pr-3">Completion %</th>
                    <th className="py-2 pr-3">Avg Playtime</th>
                    <th className="py-2">Top Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {analytics.gameRows.map((g) => (
                    <tr key={g.id}>
                      <td className="py-2.5 pr-3 font-bold">{g.label}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{g.views}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{g.starts}</td>
                      <td className="py-2.5 pr-3 tabular-nums text-emerald-400">{g.completes}</td>
                      <td className="py-2.5 pr-3 tabular-nums text-rose-400">{g.abandons}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{g.completionRate}%</td>
                      <td className="py-2.5 pr-3 tabular-nums">{formatDuration(g.avgDurationSec)}</td>
                      <td className="py-2.5 tabular-nums font-bold">{g.bestScore.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {/* TAB 5: USER MANAGEMENT, RBAC, DELETION REQUESTS & LOGS */}
        {tab === 'users' && (
          <div className="space-y-5">
            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-bold">Registered Players ({filteredUsersList.length})</h2>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search UID or name..."
                    className="min-h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-700"
                  />
                  <select
                    value={userStatusFilter}
                    onChange={(e) => setUserStatusFilter(e.target.value as 'all' | 'active' | 'disabled')}
                    className="min-h-[36px] px-3 rounded-xl bg-slate-950 border border-slate-700"
                  >
                    <option value="all">All Status</option>
                    <option value="active">Active</option>
                    <option value="disabled">Disabled</option>
                  </select>
                </div>
              </div>

              {filteredUsersList.length === 0 ? (
                <p className="text-xs text-slate-400">No players match your current filters.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-2 pr-3">Player</th>
                        <th className="py-2 pr-3">Country</th>
                        <th className="py-2 pr-3">Score / Levels</th>
                        <th className="py-2 pr-3">Sessions</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {filteredUsersList.map((u) => (
                        <tr key={u.uid}>
                          <td className="py-2.5 pr-3">
                            <p className="font-bold">{u.displayName}</p>
                            <p className="text-[10px] font-mono text-slate-500">{u.uid}</p>
                          </td>
                          <td className="py-2.5 pr-3">{u.country}</td>
                          <td className="py-2.5 pr-3 tabular-nums">
                            {u.totalScore.toLocaleString()} pts · {u.completedLevelsCount} lvls
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums">{u.totalSessions}</td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                u.status === 'active'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-rose-500/15 text-rose-300'
                              }`}
                            >
                              {u.status}
                            </span>
                          </td>
                          <td className="py-2.5">
                            <button
                              type="button"
                              onClick={async () => {
                                const next = u.status === 'active' ? 'disabled' : 'active';
                                await adminToggleUserStatus(user.uid, u.uid, next);
                                setActionMessage(`Updated ${u.displayName} status to ${next}.`);
                                refreshDashboard();
                              }}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${
                                u.status === 'active'
                                  ? 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                                  : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                              }`}
                            >
                              {u.status === 'active' ? (
                                <>
                                  <UserX className="w-3.5 h-3.5" /> Disable
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" /> Restore
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Deletion Requests Queue */}
            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <h2 className="text-sm font-bold">Account Deletion Requests ({deletionRequests.length})</h2>
              {deletionRequests.length === 0 ? (
                <p className="text-xs text-slate-400">No pending or processed deletion requests.</p>
              ) : (
                <div className="space-y-2">
                  {deletionRequests.map((req) => (
                    <div
                      key={req.reqId}
                      className="rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-mono text-[11px]">{req.uid}</p>
                        <p className="text-slate-400 capitalize">Status: {req.status}</p>
                      </div>
                      {req.status === 'pending' ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await adminProcessDeletionRequest(user.uid, req.reqId, req.uid);
                            setActionMessage(`Processed deletion request for ${req.uid}.`);
                            refreshDashboard();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Process Deletion
                        </button>
                      ) : (
                        <span className="text-emerald-400 inline-flex items-center gap-1 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Completed
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Super Admin RBAC Role Assignment */}
            {role === 'super_admin' && (
              <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
                <h2 className="text-sm font-bold">Admin Role Access Control (Super Admin Only)</h2>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                  <input
                    type="text"
                    value={newAdminUid}
                    onChange={(e) => setNewAdminUid(e.target.value)}
                    placeholder="Target Firebase UID"
                    className="min-h-[38px] px-3 rounded-xl bg-slate-950 border border-slate-700"
                  />
                  <input
                    type="email"
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="Admin Gmail address"
                    className="min-h-[38px] px-3 rounded-xl bg-slate-950 border border-slate-700"
                  />
                  <select
                    value={newAdminRole}
                    onChange={(e) => setNewAdminRole(e.target.value as 'admin' | 'super_admin')}
                    className="min-h-[38px] px-3 rounded-xl bg-slate-950 border border-slate-700"
                  >
                    <option value="admin">Admin</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newAdminUid.trim() || !newAdminEmail.trim()) return;
                      await saveAdminRole(user.uid, newAdminUid.trim(), newAdminEmail.trim(), newAdminRole);
                      setNewAdminUid('');
                      setNewAdminEmail('');
                      setActionMessage('Saved admin role assignment.');
                      refreshDashboard();
                    }}
                    className="min-h-[38px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold"
                  >
                    Grant Admin Access
                  </button>
                </div>
                {adminsList.length > 0 && (
                  <div className="divide-y divide-slate-800 text-xs pt-2">
                    {adminsList.map((a) => (
                      <div key={a.uid} className="py-2 flex items-center justify-between">
                        <span>
                          {a.email} <span className="text-slate-500 font-mono">({a.uid})</span>
                        </span>
                        <span className="uppercase font-bold text-cyan-400">{a.role}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-3 border-t border-slate-800 space-y-2">
                  <p className="text-xs font-bold text-slate-300">Reset Admin Security Passcode</p>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <input
                      type="password"
                      minLength={8}
                      maxLength={64}
                      value={newMfaPassInput}
                      onChange={(e) => setNewMfaPassInput(e.target.value)}
                      placeholder="New 8+ char admin passcode"
                      className="flex-1 min-w-[200px] min-h-[38px] px-3 rounded-xl bg-slate-950 border border-slate-700"
                    />
                    <button
                      type="button"
                      disabled={resetMfaBusy || newMfaPassInput.trim().length < 8}
                      onClick={async () => {
                        if (!user || !mfaToken || newMfaPassInput.trim().length < 8) return;
                        setResetMfaBusy(true);
                        try {
                          const idToken = await user.getIdToken();
                          const resp = await fetch(apiUrl('/api/admin/mfa/reset'), {
                            method: 'POST',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${idToken}`,
                              'x-admin-mfa-token': mfaToken,
                            },
                            body: JSON.stringify({ newPasscode: newMfaPassInput.trim() }),
                          });
                          const body = (await resp.json()) as { ok?: boolean; mfaToken?: string; error?: string };
                          if (!resp.ok || !body.ok || !body.mfaToken) {
                            setDataError(body.error || 'Failed to reset admin passcode.');
                          } else {
                            setMfaToken(body.mfaToken);
                            setNewMfaPassInput('');
                            setActionMessage('Admin security passcode updated successfully.');
                            await adminLogAction(user.uid, 'ADMIN_MFA_RESET', user.uid, 'Updated server MFA passcode').catch(() => {});
                          }
                        } catch {
                          setDataError('Network error resetting admin passcode.');
                        } finally {
                          setResetMfaBusy(false);
                        }
                      }}
                      className="min-h-[38px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-extrabold"
                    >
                      {resetMfaBusy ? 'Updating...' : 'Reset Passcode'}
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Admin Audit Logs */}
            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
              <h2 className="text-sm font-bold">Immutable Admin Activity Logs ({logs.length})</h2>
              {logs.length === 0 ? (
                <p className="text-xs text-slate-400">No admin actions logged yet.</p>
              ) : (
                <div className="divide-y divide-slate-800 text-xs">
                  {logs.slice(0, 25).map((l) => (
                    <div key={l.logId} className="py-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-cyan-400">{l.action}</span>
                        <span className="text-slate-300 ml-2">{l.details}</span>
                      </div>
                      <span className="text-slate-500 font-mono text-[10px]">
                        by {l.adminUid.slice(0, 8)}...
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
