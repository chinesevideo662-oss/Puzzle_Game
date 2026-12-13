import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { auth, db } from './firebase';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export type GameId =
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
export type EventType = 'game_view' | 'match_start' | 'match_complete' | 'match_abandon';

export interface CloudUserProfile {
  uid: string;
  playerUid?: string;
  displayName: string;
  displayNameLower?: string;
  avatarUrl?: string;
  onlineStatus?: 'online' | 'offline';
  gamesPlayed?: number;
  gamesWon?: number;
  gamesLost?: number;
  friendsCount?: number;
  xp: number;
  coins: number;
  hearts: number;
  completedLevelsCount: number;
  totalScore: number;
  totalSessions: number;
  totalPlayTimeSec: number;
  country: string;
  status: 'active' | 'disabled';
  analyticsConsent: boolean;
  createdAt?: unknown;
  lastActiveAt?: unknown;
}

export interface CloudSessionRecord {
  sessionId: string;
  uid: string;
  country: string;
  platform: 'web' | 'android' | 'ios';
  activeGameId: string;
  gamesPlayedCount: number;
  completedGamesCount: number;
  abandonedGamesCount: number;
  durationSec: number;
  isEstimatedEnd: boolean;
  status: 'active' | 'ended';
  startedAt?: unknown;
  lastHeartbeatAt?: unknown;
}

export interface CloudGameEvent {
  eventId: string;
  uid: string;
  sessionId: string;
  gameId: GameId;
  eventType: EventType;
  level: number;
  score: number;
  durationSec: number;
  country: string;
  consentGranted: boolean;
  createdAt?: unknown;
}

export interface CloudAdminLog {
  logId: string;
  adminUid: string;
  action: string;
  targetUid: string;
  details: string;
  createdAt?: unknown;
}

export async function syncUserProfileToCloud(
  user: User,
  payload: {
    xp: number;
    coins: number;
    hearts: number;
    completedLevelsCount: number;
    totalScore: number;
    country: string;
    analyticsConsent: boolean;
    incrementSession?: boolean;
    addPlayTimeSec?: number;
    onlineStatus?: 'online' | 'offline';
  }
): Promise<CloudUserProfile | null> {
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const displayName = (user.displayName || user.email?.split('@')[0] || 'Player').slice(0, 64);
      const newProfile: CloudUserProfile = {
        uid: user.uid,
        displayName,
        displayNameLower: displayName.toLowerCase(),
        avatarUrl: (user.photoURL || '').slice(0, 500),
        onlineStatus: payload.onlineStatus || 'online',
        gamesPlayed: 0,
        gamesWon: 0,
        gamesLost: 0,
        friendsCount: 0,
        xp: Math.max(0, Math.round(payload.xp)),
        coins: Math.max(0, Math.round(payload.coins)),
        hearts: Math.max(0, Math.round(payload.hearts)),
        completedLevelsCount: Math.max(0, Math.round(payload.completedLevelsCount)),
        totalScore: Math.max(0, Math.round(payload.totalScore)),
        totalSessions: 1,
        totalPlayTimeSec: Math.max(0, Math.round(payload.addPlayTimeSec || 0)),
        country: payload.country.slice(0, 64) || 'Unknown',
        status: 'active' as const,
        analyticsConsent: payload.analyticsConsent,
        createdAt: serverTimestamp(),
        lastActiveAt: serverTimestamp(),
      };
      await setDoc(userRef, newProfile);
      if (user.email) {
        await setDoc(privateRef, {
          uid: user.uid,
          email: user.email.slice(0, 200),
          createdAt: serverTimestamp(),
        });
      }
      return newProfile;
    } else {
      const existing = snap.data() as CloudUserProfile;
      if (existing.status === 'disabled') {
        return existing;
      }
      const nextName = (user.displayName || existing.displayName || 'Player').slice(0, 64);
      await updateDoc(userRef, {
        displayName: nextName,
        displayNameLower: nextName.toLowerCase(),
        onlineStatus: payload.onlineStatus || 'online',
        xp: Math.max(existing.xp || 0, Math.round(payload.xp)),
        coins: Math.max(0, Math.round(payload.coins)),
        hearts: Math.max(0, Math.round(payload.hearts)),
        completedLevelsCount: Math.max(existing.completedLevelsCount || 0, Math.round(payload.completedLevelsCount)),
        totalScore: Math.max(existing.totalScore || 0, Math.round(payload.totalScore)),
        totalSessions: (existing.totalSessions || 0) + (payload.incrementSession ? 1 : 0),
        totalPlayTimeSec: (existing.totalPlayTimeSec || 0) + Math.max(0, Math.round(payload.addPlayTimeSec || 0)),
        country: payload.country.slice(0, 64) || existing.country || 'Unknown',
        analyticsConsent: payload.analyticsConsent,
        lastActiveAt: serverTimestamp(),
      });
      return existing;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function startCloudSession(
  user: User,
  sessionId: string,
  country: string,
  platform: 'web' | 'android' | 'ios' = 'web'
): Promise<void> {
  const ref = doc(db, 'appSessions', sessionId);
  try {
    await setDoc(ref, {
      sessionId,
      uid: user.uid,
      country: country.slice(0, 64) || 'Unknown',
      platform,
      activeGameId: 'home',
      gamesPlayedCount: 0,
      completedGamesCount: 0,
      abandonedGamesCount: 0,
      durationSec: 0,
      isEstimatedEnd: false,
      status: 'active',
      startedAt: serverTimestamp(),
      lastHeartbeatAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `appSessions/${sessionId}`);
  }
}

export async function heartbeatCloudSession(
  user: User,
  sessionId: string,
  updates: {
    activeGameId: string;
    gamesPlayedCount: number;
    completedGamesCount: number;
    abandonedGamesCount: number;
    durationSec: number;
    status?: 'active' | 'ended';
    isEstimatedEnd?: boolean;
  }
): Promise<void> {
  const ref = doc(db, 'appSessions', sessionId);
  try {
    await updateDoc(ref, {
      activeGameId: updates.activeGameId.slice(0, 40),
      gamesPlayedCount: Math.max(0, Math.round(updates.gamesPlayedCount)),
      completedGamesCount: Math.max(0, Math.round(updates.completedGamesCount)),
      abandonedGamesCount: Math.max(0, Math.round(updates.abandonedGamesCount)),
      durationSec: Math.max(0, Math.round(updates.durationSec)),
      isEstimatedEnd: Boolean(updates.isEstimatedEnd),
      status: updates.status || 'active',
      lastHeartbeatAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appSessions/${sessionId}`);
  }
}

export async function logCloudGameEvent(
  user: User,
  event: {
    eventId: string;
    sessionId: string;
    gameId: GameId;
    eventType: EventType;
    level: number;
    score: number;
    durationSec: number;
    country: string;
    consentGranted: boolean;
  }
): Promise<void> {
  if (!event.consentGranted) return;
  const ref = doc(db, 'gameEvents', event.eventId);
  try {
    await setDoc(ref, {
      eventId: event.eventId,
      uid: user.uid,
      sessionId: event.sessionId,
      gameId: event.gameId,
      eventType: event.eventType,
      level: Math.max(0, Math.round(event.level)),
      score: Math.max(0, Math.round(event.score)),
      durationSec: Math.max(0, Math.round(event.durationSec)),
      country: event.country.slice(0, 64) || 'Unknown',
      consentGranted: true,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `gameEvents/${event.eventId}`);
  }
}

export async function submitDeletionRequest(user: User): Promise<void> {
  const reqId = `del_${user.uid}_${Date.now()}`;
  const ref = doc(db, 'deletionRequests', reqId);
  try {
    await setDoc(ref, {
      reqId,
      uid: user.uid,
      status: 'pending',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `deletionRequests/${reqId}`);
  }
}

// --- Admin Queries (Strictly enforced by Firestore rules) ---
export async function checkIsAdmin(user: User): Promise<{ isAdmin: boolean; role: 'super_admin' | 'admin' | null }> {
  if (!user.emailVerified) return { isAdmin: false, role: null };
  if (user.email === 'chinesevideo662@gmail.com') {
    return { isAdmin: true, role: 'super_admin' };
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    if (snap.exists()) {
      const data = snap.data() as { role: 'super_admin' | 'admin' };
      return { isAdmin: true, role: data.role };
    }
    return { isAdmin: false, role: null };
  } catch {
    return { isAdmin: false, role: null };
  }
}

export async function fetchAdminDashboardData(): Promise<{
  users: CloudUserProfile[];
  sessions: CloudSessionRecord[];
  events: CloudGameEvent[];
  logs: CloudAdminLog[];
  deletionRequests: { reqId: string; uid: string; status: string; createdAt?: unknown }[];
}> {
  try {
    const [usersSnap, sessionsSnap, eventsSnap, logsSnap, delSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), orderBy('lastActiveAt', 'desc'), limit(200))),
      getDocs(query(collection(db, 'appSessions'), orderBy('lastHeartbeatAt', 'desc'), limit(300))),
      getDocs(query(collection(db, 'gameEvents'), orderBy('createdAt', 'desc'), limit(500))),
      getDocs(query(collection(db, 'adminActivityLogs'), orderBy('createdAt', 'desc'), limit(100))),
      getDocs(query(collection(db, 'deletionRequests'), orderBy('createdAt', 'desc'), limit(100))),
    ]);

    return {
      users: usersSnap.docs.map((d) => d.data() as CloudUserProfile),
      sessions: sessionsSnap.docs.map((d) => d.data() as CloudSessionRecord),
      events: eventsSnap.docs.map((d) => d.data() as CloudGameEvent),
      logs: logsSnap.docs.map((d) => d.data() as CloudAdminLog),
      deletionRequests: delSnap.docs.map((d) => d.data() as { reqId: string; uid: string; status: string; createdAt?: unknown }),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin_dashboard');
  }
}

export async function adminToggleUserStatus(
  adminUid: string,
  targetUid: string,
  nextStatus: 'active' | 'disabled'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), { status: nextStatus });
    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await setDoc(doc(db, 'adminActivityLogs', logId), {
      logId,
      adminUid,
      action: nextStatus === 'disabled' ? 'DISABLE_USER' : 'RESTORE_USER',
      targetUid,
      details: `Set user status to ${nextStatus}`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminLogAction(
  adminUid: string,
  action: string,
  targetUid: string,
  details: string
): Promise<void> {
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'adminActivityLogs', logId), {
      logId,
      adminUid,
      action: action.slice(0, 80),
      targetUid: targetUid.slice(0, 128),
      details: details.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `adminActivityLogs/${logId}`);
  }
}

export async function adminProcessDeletionRequest(
  adminUid: string,
  reqId: string,
  targetUid: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'deletionRequests', reqId), { status: 'completed' });
    await updateDoc(doc(db, 'users', targetUid), { status: 'disabled' });
    await adminLogAction(adminUid, 'PROCESS_DELETION', targetUid, `Processed deletion request ${reqId}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `deletionRequests/${reqId}`);
  }
}

export async function fetchUserStatsForSelf(uid: string): Promise<CloudGameEvent[]> {
  try {
    const q = query(
      collection(db, 'gameEvents'),
      where('uid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CloudGameEvent);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'gameEvents');
  }
}

export async function recordRewardTransaction(
  user: User,
  tx: {
    txId: string;
    purpose: 'coins' | 'heart' | 'hint' | 'continue';
    amount: number;
    adUnitId: string;
  }
): Promise<void> {
  const ref = doc(db, 'rewardTransactions', tx.txId);
  try {
    await setDoc(ref, {
      txId: tx.txId,
      uid: user.uid,
      purpose: tx.purpose,
      amount: Math.max(1, Math.min(500, Math.round(tx.amount))),
      adUnitId: tx.adUnitId.slice(0, 80),
      source: 'android_admob_rewarded',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rewardTransactions/${tx.txId}`);
  }
}

export interface CloudAdminAccount {
  uid: string;
  email: string;
  role: 'super_admin' | 'admin';
  createdAt?: unknown;
}

export async function fetchAdminsList(): Promise<CloudAdminAccount[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(50)));
    return snap.docs.map((d) => d.data() as CloudAdminAccount);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admins');
  }
}

export async function saveAdminRole(
  actorUid: string,
  targetUid: string,
  email: string,
  role: 'super_admin' | 'admin'
): Promise<void> {
  const ref = doc(db, 'admins', targetUid);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid: targetUid,
        email: email.slice(0, 200),
        role,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, { email: email.slice(0, 200), role });
    }
    await adminLogAction(actorUid, 'SET_ADMIN_ROLE', targetUid, `Assigned role ${role} to ${email}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${targetUid}`);
  }
}

