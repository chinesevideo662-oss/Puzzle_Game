import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
  User,
} from 'firebase/auth';
import { GameKey } from '../types/game';
import { getGameTitle, MULTIPLAYER_GAME_SET } from '../utils/gamesCatalog';
import { auth, db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreService';

export interface PlayerDirectoryEntry {
  playerUid: string; // e.g. PG482951
  uid: string;
  displayName: string;
  displayNameLower?: string;
  avatarUrl: string;
  onlineStatus: 'online' | 'offline';
  gamesPlayed: number;
  gamesWon: number;
  gamesLost: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FriendRequestRecord {
  reqId: string;
  fromUid: string;
  fromPlayerUid: string;
  fromName: string;
  fromAvatar: string;
  toUid: string;
  toPlayerUid: string;
  toName: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FriendshipRecord {
  pairId: string;
  sourceReqId: string;
  user1Uid: string;
  user2Uid: string;
  user1PlayerUid: string;
  user2PlayerUid: string;
  user1Name: string;
  user2Name: string;
  createdAt?: unknown;
}

export interface PlayerNotificationRecord {
  notifId: string;
  toUid: string;
  fromUid: string;
  fromName: string;
  type: 'friend_request' | 'friend_accepted' | 'game_invite' | 'system';
  title: string;
  body: string;
  refId: string;
  read: boolean;
  createdAt?: unknown;
}

export interface GameInvitationRecord {
  invId: string;
  gameType: GameKey;
  roomId: string;
  fromUid: string;
  fromPlayerUid: string;
  fromName: string;
  fromAvatar?: string;
  toUid: string;
  toName: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GameRoomRecord {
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
  createdAt?: unknown;
  updatedAt?: unknown;
}

function generateCandidatePlayerUid(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `PG${num}`;
}

export function normalizePlayerUidInput(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^[0-9]{6}$/.test(cleaned)) return `PG${cleaned}`;
  return cleaned;
}

export function isValidPlayerUidFormat(puid: string): boolean {
  return /^PG[0-9]{6}$/.test(puid);
}

// --- Email/Password Auth Helpers ---
export async function registerPlayerAccount(params: {
  name: string;
  email: string;
  password: string;
  avatarUrl?: string;
}): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
  const cleanName = params.name.trim().slice(0, 64) || 'Player';
  const cleanAvatar = (params.avatarUrl || '').trim().slice(0, 500);
  await updateProfile(cred.user, {
    displayName: cleanName,
    photoURL: cleanAvatar || undefined,
  });
  sendEmailVerification(cred.user).catch(() => {});
  return cred.user;
}

export async function loginPlayerAccount(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function resetPlayerPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

// --- Permanent Unique Player UID Claim & Directory Sync ---
export async function ensurePermanentPlayerIdentity(
  user: User,
  fallbackName = 'Player',
  avatarOverride?: string
): Promise<PlayerDirectoryEntry> {
  const userRef = doc(db, 'users', user.uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
  }

  const existingData = snap.exists() ? snap.data() : null;
  let assignedPlayerUid =
    existingData?.playerUid && isValidPlayerUidFormat(String(existingData.playerUid))
      ? String(existingData.playerUid)
      : '';

  const displayName = (
    user.displayName ||
    existingData?.displayName ||
    fallbackName ||
    user.email?.split('@')[0] ||
    'Player'
  ).slice(0, 64);
  const displayNameLower = displayName.toLowerCase();

  const avatarUrl = (avatarOverride ?? existingData?.avatarUrl ?? user.photoURL ?? '').slice(0, 500);

  if (!assignedPlayerUid) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const candidate = generateCandidatePlayerUid();
      const uidIndexRef = doc(db, 'playerUids', candidate);
      try {
        const claimed = await runTransaction(db, async (tx) => {
          const idxSnap = await tx.get(uidIndexRef);
          if (idxSnap.exists()) return false;
          const uSnap = await tx.get(userRef);
          const alreadyHas = uSnap.exists() ? uSnap.data()?.playerUid : undefined;
          if (alreadyHas && isValidPlayerUidFormat(String(alreadyHas))) {
            assignedPlayerUid = String(alreadyHas);
            return true;
          }

          tx.set(uidIndexRef, {
            playerUid: candidate,
            uid: user.uid,
            displayName,
            displayNameLower,
            avatarUrl,
            onlineStatus: 'online',
            gamesPlayed: Number(uSnap.data()?.gamesPlayed || 0),
            gamesWon: Number(uSnap.data()?.gamesWon || 0),
            gamesLost: Number(uSnap.data()?.gamesLost || 0),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          if (uSnap.exists()) {
            tx.update(userRef, {
              playerUid: candidate,
              displayName,
              displayNameLower,
              avatarUrl,
              onlineStatus: 'online',
              lastActiveAt: serverTimestamp(),
            });
          }
          assignedPlayerUid = candidate;
          return true;
        });
        if (claimed) break;
      } catch (err) {
        if (attempt === 11) {
          handleFirestoreError(err, OperationType.WRITE, `playerUids/${candidate}`);
        }
      }
    }
  } else {
    const uidIndexRef = doc(db, 'playerUids', assignedPlayerUid);
    try {
      const dirSnap = await getDoc(uidIndexRef);
      if (!dirSnap.exists()) {
        await setDoc(uidIndexRef, {
          playerUid: assignedPlayerUid,
          uid: user.uid,
          displayName,
          displayNameLower,
          avatarUrl,
          onlineStatus: 'online',
          gamesPlayed: Number(existingData?.gamesPlayed || 0),
          gamesWon: Number(existingData?.gamesWon || 0),
          gamesLost: Number(existingData?.gamesLost || 0),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(uidIndexRef, {
          displayName,
          displayNameLower,
          avatarUrl,
          onlineStatus: 'online',
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-fatal sync error
    }
  }

  return {
    playerUid: assignedPlayerUid || generateCandidatePlayerUid(),
    uid: user.uid,
    displayName,
    displayNameLower,
    avatarUrl,
    onlineStatus: 'online',
    gamesPlayed: Number(existingData?.gamesPlayed || 0),
    gamesWon: Number(existingData?.gamesWon || 0),
    gamesLost: Number(existingData?.gamesLost || 0),
  };
}

export async function updateMyProfileDetails(
  user: User,
  playerUid: string,
  updates: { displayName: string; avatarUrl: string }
): Promise<void> {
  const cleanName = updates.displayName.trim().slice(0, 64) || 'Player';
  const cleanLower = cleanName.toLowerCase();
  const cleanAvatar = updates.avatarUrl.trim().slice(0, 500);

  await updateProfile(user, {
    displayName: cleanName,
    photoURL: cleanAvatar || undefined,
  });

  try {
    await updateDoc(doc(db, 'users', user.uid), {
      displayName: cleanName,
      displayNameLower: cleanLower,
      avatarUrl: cleanAvatar,
      lastActiveAt: serverTimestamp(),
    });
    if (isValidPlayerUidFormat(playerUid)) {
      await updateDoc(doc(db, 'playerUids', playerUid), {
        displayName: cleanName,
        displayNameLower: cleanLower,
        avatarUrl: cleanAvatar,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function setMyOnlineStatus(
  user: User,
  playerUid: string | undefined,
  onlineStatus: 'online' | 'offline'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      onlineStatus,
      lastActiveAt: serverTimestamp(),
    });
    if (playerUid && isValidPlayerUidFormat(playerUid)) {
      await updateDoc(doc(db, 'playerUids', playerUid), {
        onlineStatus,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Ignore disconnect cleanup failures
  }
}

export async function recordOnlineMatchStats(
  user: User,
  playerUid: string | undefined,
  outcome: 'win' | 'loss' | 'draw'
): Promise<void> {
  const userRef = doc(db, 'users', user.uid);
  try {
    await runTransaction(db, async (tx) => {
      const uSnap = await tx.get(userRef);
      if (!uSnap.exists()) return;
      const d = uSnap.data();
      const nextPlayed = Number(d.gamesPlayed || 0) + 1;
      const nextWon = Number(d.gamesWon || 0) + (outcome === 'win' ? 1 : 0);
      const nextLost = Number(d.gamesLost || 0) + (outcome === 'loss' ? 1 : 0);
      tx.update(userRef, {
        gamesPlayed: nextPlayed,
        gamesWon: nextWon,
        gamesLost: nextLost,
        lastActiveAt: serverTimestamp(),
      });
      if (playerUid && isValidPlayerUidFormat(playerUid)) {
        tx.update(doc(db, 'playerUids', playerUid), {
          gamesPlayed: nextPlayed,
          gamesWon: nextWon,
          gamesLost: nextLost,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch {
    // Ignore non-critical online stat update failures
  }
}

// --- Lookup Player by Permanent UID OR Username ---
export async function lookupPlayerByUid(rawPlayerUid: string): Promise<PlayerDirectoryEntry | null> {
  const puid = normalizePlayerUidInput(rawPlayerUid);
  if (!isValidPlayerUidFormat(puid)) return null;
  try {
    const snap = await getDoc(doc(db, 'playerUids', puid));
    if (!snap.exists()) return null;
    return snap.data() as PlayerDirectoryEntry;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `playerUids/${puid}`);
  }
}

export async function searchPlayersByUidOrName(
  rawQuery: string,
  excludeUid?: string
): Promise<PlayerDirectoryEntry[]> {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];

  const results = new Map<string, PlayerDirectoryEntry>();

  // 1. Exact Player UID lookup if format matches PGxxxxxx or 6 digits
  const normalizedUid = normalizePlayerUidInput(trimmed);
  if (isValidPlayerUidFormat(normalizedUid)) {
    const exact = await lookupPlayerByUid(normalizedUid);
    if (exact && exact.uid !== excludeUid) {
      results.set(exact.playerUid, exact);
    }
  }

  // 2. Prefix search by displayNameLower (supports username search)
  const lower = trimmed.toLowerCase();
  if (lower.length >= 1) {
    try {
      const q = query(
        collection(db, 'playerUids'),
        where('displayNameLower', '>=', lower),
        where('displayNameLower', '<=', `${lower}\uf8ff`),
        limit(12)
      );
      const snap = await getDocs(q);
      snap.docs.forEach((d) => {
        const entry = d.data() as PlayerDirectoryEntry;
        if (entry.uid !== excludeUid) {
          results.set(entry.playerUid, entry);
        }
      });
    } catch {
      // Ignore if query fails when offline or index missing
    }
  }

  return Array.from(results.values());
}

// --- Friend Requests & Friendships ---
export async function sendFriendRequestByPlayerUid(
  me: PlayerDirectoryEntry,
  targetRawUid: string
): Promise<{ ok: true; target: PlayerDirectoryEntry } | { ok: false; error: string }> {
  const targetPuid = normalizePlayerUidInput(targetRawUid);
  if (!isValidPlayerUidFormat(targetPuid)) {
    return { ok: false, error: 'Enter a valid Player UID (example: PG482951).' };
  }
  if (targetPuid === me.playerUid) {
    return { ok: false, error: 'You cannot add your own Player UID.' };
  }

  const target = await lookupPlayerByUid(targetPuid);
  if (!target) {
    return { ok: false, error: `No player found with UID ${targetPuid}.` };
  }
  if (target.uid === me.uid) {
    return { ok: false, error: 'You cannot send a friend request to yourself.' };
  }

  const [u1, u2] = me.uid < target.uid ? [me.uid, target.uid] : [target.uid, me.uid];
  const pairId = `${u1}_${u2}`;
  try {
    const friendSnap = await getDoc(doc(db, 'friendships', pairId));
    if (friendSnap.exists()) {
      return { ok: false, error: `${target.displayName} is already your friend.` };
    }

    const qOut = query(
      collection(db, 'friendRequests'),
      where('fromUid', '==', me.uid),
      where('toUid', '==', target.uid),
      where('status', '==', 'pending'),
      limit(1)
    );
    const qIn = query(
      collection(db, 'friendRequests'),
      where('fromUid', '==', target.uid),
      where('toUid', '==', me.uid),
      where('status', '==', 'pending'),
      limit(1)
    );
    const [outSnap, inSnap] = await Promise.all([getDocs(qOut), getDocs(qIn)]);
    if (!outSnap.empty) {
      return { ok: false, error: `Friend request already sent to ${target.displayName}.` };
    }
    if (!inSnap.empty) {
      return { ok: false, error: `${target.displayName} already sent you a request! Check Notifications.` };
    }

    const reqId = `fr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const notifId = `nf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const batch = writeBatch(db);

    batch.set(doc(db, 'friendRequests', reqId), {
      reqId,
      fromUid: me.uid,
      fromPlayerUid: me.playerUid,
      fromName: me.displayName.slice(0, 64),
      fromAvatar: (me.avatarUrl || '').slice(0, 500),
      toUid: target.uid,
      toPlayerUid: target.playerUid,
      toName: target.displayName.slice(0, 64),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', notifId), {
      notifId,
      toUid: target.uid,
      fromUid: me.uid,
      fromName: me.displayName.slice(0, 64),
      type: 'friend_request',
      title: 'New Friend Request',
      body: `${me.displayName} (${me.playerUid}) wants to be your friend.`,
      refId: reqId,
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { ok: true, target };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'friendRequests');
  }
}

export async function respondToFriendRequest(
  req: FriendRequestRecord,
  accept: boolean,
  me: PlayerDirectoryEntry
): Promise<void> {
  const reqRef = doc(db, 'friendRequests', req.reqId);
  try {
    if (!accept) {
      await updateDoc(reqRef, { status: 'rejected', updatedAt: serverTimestamp() });
      return;
    }

    const firstIsMe = me.uid < req.fromUid;
    const user1Uid = firstIsMe ? me.uid : req.fromUid;
    const user2Uid = firstIsMe ? req.fromUid : me.uid;
    const user1PlayerUid = firstIsMe ? me.playerUid : req.fromPlayerUid;
    const user2PlayerUid = firstIsMe ? req.fromPlayerUid : me.playerUid;
    const user1Name = (firstIsMe ? me.displayName : req.fromName).slice(0, 64);
    const user2Name = (firstIsMe ? req.fromName : me.displayName).slice(0, 64);
    const pairId = `${user1Uid}_${user2Uid}`;
    const notifId = `nf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const batch = writeBatch(db);
    batch.update(reqRef, { status: 'accepted', updatedAt: serverTimestamp() });
    batch.set(doc(db, 'friendships', pairId), {
      pairId,
      sourceReqId: req.reqId,
      user1Uid,
      user2Uid,
      user1PlayerUid,
      user2PlayerUid,
      user1Name,
      user2Name,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      notifId,
      toUid: req.fromUid,
      fromUid: me.uid,
      fromName: me.displayName.slice(0, 64),
      type: 'friend_accepted',
      title: 'Friend Request Accepted',
      body: `${me.displayName} (${me.playerUid}) accepted your friend request!`,
      refId: pairId,
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friendRequests/${req.reqId}`);
  }
}

export async function removeFriendship(pairId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendships', pairId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendships/${pairId}`);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

// --- Real-Time Friendships, Requests, Notifications, Invites Subscriptions ---
export function subscribeIncomingFriendRequests(
  uid: string,
  cb: (list: FriendRequestRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'friendRequests'),
    where('toUid', '==', uid),
    where('status', '==', 'pending'),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => d.data() as FriendRequestRecord)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
  );
}

export function subscribeOutgoingFriendRequests(
  uid: string,
  cb: (list: FriendRequestRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'friendRequests'),
    where('fromUid', '==', uid),
    where('status', '==', 'pending'),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => d.data() as FriendRequestRecord)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendRequests')
  );
}

export function subscribeMyFriendships(
  uid: string,
  cb: (list: FriendshipRecord[]) => void
): () => void {
  let list1: FriendshipRecord[] = [];
  let list2: FriendshipRecord[] = [];
  const emit = () => {
    const map = new Map<string, FriendshipRecord>();
    [...list1, ...list2].forEach((f) => map.set(f.pairId, f));
    cb(Array.from(map.values()));
  };

  const q1 = query(collection(db, 'friendships'), where('user1Uid', '==', uid), limit(100));
  const q2 = query(collection(db, 'friendships'), where('user2Uid', '==', uid), limit(100));

  const u1 = onSnapshot(
    q1,
    (s) => {
      list1 = s.docs.map((d) => d.data() as FriendshipRecord);
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendships')
  );
  const u2 = onSnapshot(
    q2,
    (s) => {
      list2 = s.docs.map((d) => d.data() as FriendshipRecord);
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'friendships')
  );

  return () => {
    u1();
    u2();
  };
}

export function subscribeNotifications(
  uid: string,
  cb: (list: PlayerNotificationRecord[]) => void
): () => void {
  const q = query(collection(db, 'notifications'), where('toUid', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as PlayerNotificationRecord);
      items.sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number })?.seconds ?? 0;
        const tb = (b.createdAt as { seconds?: number })?.seconds ?? 0;
        return tb - ta;
      });
      cb(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
  );
}

export function subscribeIncomingGameInvites(
  uid: string,
  cb: (list: GameInvitationRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'gameInvitations'),
    where('toUid', '==', uid),
    where('status', '==', 'pending'),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => d.data() as GameInvitationRecord)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'gameInvitations')
  );
}

// --- Real-Time Online Multiplayer (All 29 Multiplayer Games) ---
export async function createMatchRoomAndInvite(params: {
  me: PlayerDirectoryEntry;
  friendUid: string;
  friendName: string;
  friendPlayerUid?: string;
  friendAvatar?: string;
  gameType: GameKey;
  initialStatePayload?: Record<string, unknown>;
}): Promise<{ roomId: string; invId: string }> {
  if (!MULTIPLAYER_GAME_SET.has(params.gameType)) {
    throw new Error(`${getGameTitle(params.gameType)} is a single-player game and does not support online multiplayer.`);
  }

  // Enforce online check if friendPlayerUid is available
  let resolvedFriendAvatar = (params.friendAvatar || '').slice(0, 500);
  if (params.friendPlayerUid && isValidPlayerUidFormat(params.friendPlayerUid)) {
    const dir = await lookupPlayerByUid(params.friendPlayerUid);
    if (dir) {
      resolvedFriendAvatar = (dir.avatarUrl || resolvedFriendAvatar).slice(0, 500);
      if (dir.onlineStatus !== 'online') {
        throw new Error(`${params.friendName} is currently offline.`);
      }
    }
  }

  const roomId = `rm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const invId = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const notifId = `nf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const gameTitle = getGameTitle(params.gameType);

  try {
    await setDoc(doc(db, 'gameRooms', roomId), {
      roomId,
      gameType: params.gameType,
      hostUid: params.me.uid,
      guestUid: params.friendUid,
      player1Name: params.me.displayName.slice(0, 64),
      player2Name: params.friendName.slice(0, 64),
      player1Avatar: (params.me.avatarUrl || '').slice(0, 500),
      player2Avatar: resolvedFriendAvatar,
      currentTurnUid: params.me.uid,
      status: 'waiting',
      winnerUid: '',
      turnNumber: 0,
      p1Score: 0,
      p2Score: 0,
      statePayload: params.initialStatePayload || { started: true },
      guestState: {},
      lastMoveByUid: params.me.uid,
      hostConnected: true,
      guestConnected: false,
      rematchHostReady: false,
      rematchGuestReady: false,
      rematchRoomId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const batch = writeBatch(db);
    batch.set(doc(db, 'gameInvitations', invId), {
      invId,
      gameType: params.gameType,
      roomId,
      fromUid: params.me.uid,
      fromPlayerUid: params.me.playerUid,
      fromName: params.me.displayName.slice(0, 64),
      fromAvatar: (params.me.avatarUrl || '').slice(0, 500),
      toUid: params.friendUid,
      toName: params.friendName.slice(0, 64),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      notifId,
      toUid: params.friendUid,
      fromUid: meNameSafe(params.me),
      fromName: params.me.displayName.slice(0, 64),
      type: 'game_invite',
      title: `${gameTitle} Match Invite`,
      body: `${params.me.displayName} invited you to play ${gameTitle}!`,
      refId: invId,
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    return { roomId, invId };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `gameRooms/${roomId}`);
  }
}

function meNameSafe(me: PlayerDirectoryEntry): string {
  return me.uid;
}

export async function respondToGameInvite(
  inv: GameInvitationRecord,
  accept: boolean,
  myAvatarUrl = ''
): Promise<void> {
  try {
    await updateDoc(doc(db, 'gameInvitations', inv.invId), {
      status: accept ? 'accepted' : 'declined',
      updatedAt: serverTimestamp(),
    });
    if (accept) {
      await updateDoc(doc(db, 'gameRooms', inv.roomId), {
        status: 'playing',
        guestConnected: true,
        player2Avatar: myAvatarUrl.slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'gameRooms', inv.roomId), {
        status: 'abandoned',
        winnerUid: inv.fromUid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gameInvitations/${inv.invId}`);
  }
}

export function subscribeToGameRoom(
  roomId: string,
  cb: (room: GameRoomRecord | null) => void
): () => void {
  return onSnapshot(
    doc(db, 'gameRooms', roomId),
    (snap) => {
      cb(snap.exists() ? (snap.data() as GameRoomRecord) : null);
    },
    (err) => handleFirestoreError(err, OperationType.GET, `gameRooms/${roomId}`)
  );
}

export async function submitGameRoomMove(params: {
  roomId: string;
  myUid: string;
  nextTurnUid: string;
  nextTurnNumber: number;
  p1Score: number;
  p2Score: number;
  status: 'playing' | 'finished';
  winnerUid: string;
  statePayload: Record<string, unknown>;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'gameRooms', params.roomId), {
      currentTurnUid: params.nextTurnUid,
      turnNumber: params.nextTurnNumber,
      p1Score: Math.max(0, Math.round(params.p1Score)),
      p2Score: Math.max(0, Math.round(params.p2Score)),
      status: params.status,
      winnerUid: params.winnerUid,
      statePayload: params.statePayload,
      lastMoveByUid: params.myUid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gameRooms/${params.roomId}`);
  }
}

export async function submitGuestRealtimeState(
  roomId: string,
  guestState: Record<string, unknown>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'gameRooms', roomId), {
      guestState,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Tolerate transient real-time sync packet drops
  }
}

export async function updateRoomConnectionState(
  roomId: string,
  isHost: boolean,
  connected: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'gameRooms', roomId), {
      ...(isHost ? { hostConnected: connected } : { guestConnected: connected }),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-critical heartbeat failure
  }
}

export async function forfeitGameRoom(roomId: string, winnerUid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'gameRooms', roomId), {
      status: 'abandoned',
      winnerUid,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if already finished
  }
}

export async function requestRoomRematch(room: GameRoomRecord, myUid: string): Promise<void> {
  const isHost = room.hostUid === myUid;
  try {
    await updateDoc(doc(db, 'gameRooms', room.roomId), {
      ...(isHost ? { rematchHostReady: true } : { rematchGuestReady: true }),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if room already closed
  }
}

export async function createAndLinkRematchRoom(
  oldRoom: GameRoomRecord,
  initialStatePayload?: Record<string, unknown>
): Promise<string> {
  const newRoomId = `rm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'gameRooms', newRoomId), {
      roomId: newRoomId,
      gameType: oldRoom.gameType,
      hostUid: oldRoom.hostUid,
      guestUid: oldRoom.guestUid,
      player1Name: oldRoom.player1Name,
      player2Name: oldRoom.player2Name,
      player1Avatar: oldRoom.player1Avatar || '',
      player2Avatar: oldRoom.player2Avatar || '',
      currentTurnUid: oldRoom.hostUid,
      status: 'waiting',
      winnerUid: '',
      turnNumber: 0,
      p1Score: 0,
      p2Score: 0,
      statePayload: initialStatePayload || { started: true },
      guestState: {},
      lastMoveByUid: oldRoom.hostUid,
      hostConnected: true,
      guestConnected: false,
      rematchHostReady: false,
      rematchGuestReady: false,
      rematchRoomId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'gameRooms', oldRoom.roomId), {
      rematchRoomId: newRoomId,
      rematchHostReady: true,
      rematchGuestReady: true,
      updatedAt: serverTimestamp(),
    });
    return newRoomId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `gameRooms/${newRoomId}`);
  }
}

export async function joinRematchRoom(newRoomId: string, myAvatarUrl = ''): Promise<GameRoomRecord | null> {
  const ref = doc(db, 'gameRooms', newRoomId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const room = snap.data() as GameRoomRecord;
    if (room.status === 'waiting') {
      await updateDoc(ref, {
        status: 'playing',
        guestConnected: true,
        player2Avatar: myAvatarUrl.slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    }
    const freshSnap = await getDoc(ref);
    return freshSnap.exists() ? (freshSnap.data() as GameRoomRecord) : room;
  } catch {
    return null;
  }
}

export async function fetchActiveRoomsForUser(uid: string): Promise<GameRoomRecord[]> {
  try {
    const q1 = query(
      collection(db, 'gameRooms'),
      where('hostUid', '==', uid),
      where('status', 'in', ['waiting', 'playing']),
      limit(10)
    );
    const q2 = query(
      collection(db, 'gameRooms'),
      where('guestUid', '==', uid),
      where('status', 'in', ['waiting', 'playing']),
      limit(10)
    );
    const [s1, s2] = await Promise.all([getDocs(q1), getDocs(q2)]);
    const map = new Map<string, GameRoomRecord>();
    [...s1.docs, ...s2.docs].forEach((d) => {
      const r = d.data() as GameRoomRecord;
      map.set(r.roomId, r);
    });
    return Array.from(map.values());
  } catch {
    return [];
  }
}
