import type { Request, Response, Express } from 'express';
import {
  CARROM_MAX_SHOT_POWER,
  CARROM_MIN_SHOT_POWER,
  CARROM_SIZE,
  CARROM_TURN_SECONDS,
  CarromDisc,
  CoinType,
  createInitialCarromCoins,
  createInitialCarromStriker,
  evaluateCarromShotOutcome,
  findSafeStrikerX,
  hydrateCarromCoins,
  SerializedCarromCoin,
  serializeCarromCoins,
  stepCarromPhysicsTick,
} from '../src/utils/carromPhysics';

export interface FirebaseProjectCfg {
  projectId: string;
  firestoreDatabaseId?: string;
}

export type VerifyPlayerFn = (authHeader?: string) => Promise<{ uid: string; token: string }>;

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

function decodeFsVal(v?: FirestoreValue): unknown {
  if (!v) return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('arrayValue' in v) return (v.arrayValue?.values || []).map(decodeFsVal);
  if ('mapValue' in v) {
    const out: Record<string, unknown> = {};
    const fields = v.mapValue?.fields || {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = decodeFsVal(fv);
    }
    return out;
  }
  return undefined;
}

function encodeFsVal(val: unknown): FirestoreValue {
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(encodeFsVal) } };
  }
  if (val && typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encodeFsVal(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: '' };
}

export interface CarromAimState {
  active: boolean;
  curX: number;
  curY: number;
}

export interface CarromPublicState {
  roomId: string;
  hostUid: string;
  guestUid: string;
  player1Name: string;
  player2Name: string;
  player1Avatar: string;
  player2Avatar: string;
  status: 'waiting' | 'playing' | 'finished' | 'abandoned';
  phase: 'aiming' | 'shooting' | 'finished';
  currentTurnUid: string;
  turn: 1 | 2;
  turnNumber: number;
  p1Score: number;
  p2Score: number;
  whitePocketed: number;
  blackPocketed: number;
  queenHolder: 1 | 2 | null;
  queenPending: 1 | 2 | null;
  winnerUid: string;
  foul: boolean;
  note: string;
  hostConnected: boolean;
  guestConnected: boolean;
  turnSecondsLeft: number;
  striker: { x: number; y: number; vx: number; vy: number; pocketed: boolean };
  aim: CarromAimState;
  coins: { id: string; type: CoinType; x: number; y: number; vx: number; vy: number; pocketed: boolean }[];
}

interface SseSubscriber {
  uid: string;
  res: Response;
}

interface CarromServerRoom {
  roomId: string;
  hostUid: string;
  guestUid: string;
  player1Name: string;
  player2Name: string;
  player1Avatar: string;
  player2Avatar: string;
  status: 'waiting' | 'playing' | 'finished' | 'abandoned';
  phase: 'aiming' | 'shooting' | 'finished';
  currentTurnUid: string;
  turnNumber: number;
  p1Score: number;
  p2Score: number;
  queenHolder: 1 | 2 | null;
  queenPending: 1 | 2 | null;
  winnerUid: string;
  foul: boolean;
  note: string;
  coins: CarromDisc[];
  striker: CarromDisc;
  aim: CarromAimState;
  shotInProgress: boolean;
  shotPocketed: CoinType[];
  strikerFouled: boolean;
  processedShotIds: Set<string>;
  frameSeq: number;
  physicsTimer: NodeJS.Timeout | null;
  turnDeadlineMs: number;
  hostConnected: boolean;
  guestConnected: boolean;
  subscribers: Set<SseSubscriber>;
  playerTokens: Map<string, string>;
  lastFirestoreSyncMs: number;
}

const rooms = new Map<string, CarromServerRoom>();

function toTurnPlayer(room: CarromServerRoom): 1 | 2 {
  return room.currentTurnUid === room.hostUid ? 1 : 2;
}

function serializePublicState(room: CarromServerRoom): CarromPublicState {
  const turn = toTurnPlayer(room);
  const whitePocketed = room.coins.filter((c) => c.type === 'white' && c.pocketed).length;
  const blackPocketed = room.coins.filter((c) => c.type === 'black' && c.pocketed).length;
  const turnSecondsLeft =
    room.status === 'playing' && !room.shotInProgress
      ? Math.max(0, Math.ceil((room.turnDeadlineMs - Date.now()) / 1000))
      : CARROM_TURN_SECONDS;

  return {
    roomId: room.roomId,
    hostUid: room.hostUid,
    guestUid: room.guestUid,
    player1Name: room.player1Name,
    player2Name: room.player2Name,
    player1Avatar: room.player1Avatar,
    player2Avatar: room.player2Avatar,
    status: room.status,
    phase: room.phase,
    currentTurnUid: room.currentTurnUid,
    turn,
    turnNumber: room.turnNumber,
    p1Score: room.p1Score,
    p2Score: room.p2Score,
    whitePocketed,
    blackPocketed,
    queenHolder: room.queenHolder,
    queenPending: room.queenPending,
    winnerUid: room.winnerUid,
    foul: room.foul,
    note: room.note,
    hostConnected: room.hostConnected,
    guestConnected: room.guestConnected,
    turnSecondsLeft,
    striker: {
      x: Math.round(room.striker.x * 100) / 100,
      y: Math.round(room.striker.y * 100) / 100,
      vx: Math.round(room.striker.vx * 100) / 100,
      vy: Math.round(room.striker.vy * 100) / 100,
      pocketed: room.striker.pocketed,
    },
    aim: { ...room.aim },
    coins: room.coins.map((c) => ({
      id: c.id,
      type: c.type as CoinType,
      x: Math.round(c.x * 100) / 100,
      y: Math.round(c.y * 100) / 100,
      vx: Math.round(c.vx * 100) / 100,
      vy: Math.round(c.vy * 100) / 100,
      pocketed: c.pocketed,
    })),
  };
}

function broadcastEvent(room: CarromServerRoom, event: string, data: unknown): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const sub of room.subscribers) {
    try {
      sub.res.write(payload);
    } catch {
      room.subscribers.delete(sub);
    }
  }
}

async function fetchRoomFromFirestore(
  cfg: FirebaseProjectCfg,
  roomId: string,
  bearerToken: string
): Promise<Record<string, unknown> | null> {
  if (!cfg.projectId) return null;
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${dbId}/documents/gameRooms/${encodeURIComponent(roomId)}`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${bearerToken}` },
  });
  if (!resp.ok) return null;
  const doc = (await resp.json()) as { fields?: Record<string, FirestoreValue> };
  if (!doc.fields) return null;
  const parsed: Record<string, unknown> = {};
  for (const [k, fv] of Object.entries(doc.fields)) {
    parsed[k] = decodeFsVal(fv);
  }
  return parsed;
}

async function commitCarromStateToFirestore(
  cfg: FirebaseProjectCfg,
  room: CarromServerRoom,
  actorUid: string,
  bearerToken?: string
): Promise<boolean> {
  const token = bearerToken || room.playerTokens.get(actorUid) || room.playerTokens.get(room.hostUid);
  if (!cfg.projectId || !token) return false;
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const docName = `projects/${cfg.projectId}/databases/${dbId}/documents/gameRooms/${room.roomId}`;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${dbId}/documents:commit`;

  const statePayload = {
    queenHolder: room.queenHolder ?? 0,
    queenPending: room.queenPending ?? 0,
    foul: room.foul,
    note: room.note,
    coins: serializeCarromCoins(room.coins),
  };

  const fields: Record<string, FirestoreValue> = {
    currentTurnUid: encodeFsVal(room.currentTurnUid),
    turnNumber: encodeFsVal(Math.round(room.turnNumber)),
    p1Score: encodeFsVal(Math.round(room.p1Score)),
    p2Score: encodeFsVal(Math.round(room.p2Score)),
    status: encodeFsVal(room.status),
    winnerUid: encodeFsVal(room.winnerUid),
    lastMoveByUid: encodeFsVal(actorUid),
    statePayload: encodeFsVal(statePayload),
  };

  try {
    const resp = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: [
          {
            update: { name: docName, fields },
            updateMask: {
              fieldPaths: [
                'currentTurnUid',
                'turnNumber',
                'p1Score',
                'p2Score',
                'status',
                'winnerUid',
                'lastMoveByUid',
                'statePayload',
              ],
            },
            updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: { exists: true },
          },
        ],
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      console.warn('[carromEngine] Firestore commit rejected:', resp.status, errText.slice(0, 200));
    }
    return resp.ok;
  } catch (err) {
    console.warn('[carromEngine] Firestore commit error:', err);
    return false;
  }
}

async function getOrHydrateRoom(
  cfg: FirebaseProjectCfg,
  roomId: string,
  callerUid: string,
  bearerToken: string
): Promise<{ room?: CarromServerRoom; error?: string; statusCode?: number }> {
  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(roomId)) {
    return { error: 'Invalid room ID', statusCode: 400 };
  }

  let existing = rooms.get(roomId);
  if (existing) {
    existing.playerTokens.set(callerUid, bearerToken);
    // Refresh waiting rooms promptly from Firestore so guest acceptance activates server room without delay
    if (
      existing.status === 'waiting' &&
      (callerUid === existing.guestUid || Date.now() - existing.lastFirestoreSyncMs > 150)
    ) {
      const fsRoom = await fetchRoomFromFirestore(cfg, roomId, bearerToken);
      existing.lastFirestoreSyncMs = Date.now();
      if (fsRoom && fsRoom.status === 'playing') {
        existing.status = 'playing';
        existing.phase = 'aiming';
        existing.turnDeadlineMs = Date.now() + CARROM_TURN_SECONDS * 1000;
        if (typeof fsRoom.player2Avatar === 'string') existing.player2Avatar = fsRoom.player2Avatar;
        if (Boolean(fsRoom.guestConnected)) existing.guestConnected = true;
        broadcastEvent(existing, 'snapshot', serializePublicState(existing));
      } else if (fsRoom && (fsRoom.status === 'abandoned' || fsRoom.status === 'finished')) {
        existing.status = fsRoom.status as 'abandoned' | 'finished';
        existing.phase = 'finished';
        existing.winnerUid = String(fsRoom.winnerUid || '');
        broadcastEvent(existing, 'snapshot', serializePublicState(existing));
      }
    }
    if (existing.hostUid !== callerUid && existing.guestUid !== callerUid) {
      return { error: 'You are not a player in this match', statusCode: 403 };
    }
    return { room: existing };
  }

  const fsRoom = await fetchRoomFromFirestore(cfg, roomId, bearerToken);
  if (!fsRoom) {
    return { error: 'Match room not found or access denied', statusCode: 404 };
  }
  if (fsRoom.gameType !== 'carrom') {
    return { error: 'Room is not a Carrom match', statusCode: 400 };
  }

  const hostUid = String(fsRoom.hostUid || '');
  const guestUid = String(fsRoom.guestUid || '');
  if (callerUid !== hostUid && callerUid !== guestUid) {
    return { error: 'You are not a player in this match', statusCode: 403 };
  }

  const payload = (fsRoom.statePayload as Record<string, unknown> | undefined) || {};
  const rawCoins = Array.isArray(payload.coins) ? (payload.coins as SerializedCarromCoin[]) : null;
  const coins = rawCoins ? hydrateCarromCoins(rawCoins) : createInitialCarromCoins();
  const status = (fsRoom.status as CarromServerRoom['status']) || 'waiting';
  const currentTurnUid = String(fsRoom.currentTurnUid || hostUid);
  const turn: 1 | 2 = currentTurnUid === hostUid ? 1 : 2;
  const striker = createInitialCarromStriker(turn);
  striker.x = findSafeStrikerX(coins, CARROM_SIZE / 2, turn);

  const qh = Number(payload.queenHolder || 0);
  const qp = Number(payload.queenPending || 0);

  existing = {
    roomId,
    hostUid,
    guestUid,
    player1Name: String(fsRoom.player1Name || 'Player 1'),
    player2Name: String(fsRoom.player2Name || 'Player 2'),
    player1Avatar: String(fsRoom.player1Avatar || ''),
    player2Avatar: String(fsRoom.player2Avatar || ''),
    status,
    phase: status === 'finished' || status === 'abandoned' ? 'finished' : 'aiming',
    currentTurnUid,
    turnNumber: Number(fsRoom.turnNumber || 0),
    p1Score: Number(fsRoom.p1Score || 0),
    p2Score: Number(fsRoom.p2Score || 0),
    queenHolder: qh === 1 ? 1 : qh === 2 ? 2 : null,
    queenPending: qp === 1 ? 1 : qp === 2 ? 2 : null,
    winnerUid: String(fsRoom.winnerUid || ''),
    foul: Boolean(payload.foul),
    note: String(payload.note || 'Carrom match started! P1 White breaks.'),
    coins,
    striker,
    aim: { active: false, curX: striker.x, curY: striker.y },
    shotInProgress: false,
    shotPocketed: [],
    strikerFouled: false,
    processedShotIds: new Set<string>(),
    frameSeq: 0,
    physicsTimer: null,
    turnDeadlineMs: Date.now() + CARROM_TURN_SECONDS * 1000,
    hostConnected: Boolean(fsRoom.hostConnected) || callerUid === hostUid,
    guestConnected: Boolean(fsRoom.guestConnected) || callerUid === guestUid,
    subscribers: new Set<SseSubscriber>(),
    playerTokens: new Map([[callerUid, bearerToken]]),
    lastFirestoreSyncMs: Date.now(),
  };

  rooms.set(roomId, existing);
  return { room: existing };
}

function finalizeShotOnServer(cfg: FirebaseProjectCfg, room: CarromServerRoom, shooterUid: string): void {
  if (room.physicsTimer) {
    clearInterval(room.physicsTimer);
    room.physicsTimer = null;
  }

  const curPlayer = toTurnPlayer(room);
  const outcome = evaluateCarromShotOutcome({
    coins: room.coins,
    curPlayer,
    shotPocketed: room.shotPocketed,
    strikerFouled: room.strikerFouled,
    queenHolder: room.queenHolder,
    queenPending: room.queenPending,
  });

  room.queenHolder = outcome.nextHolder;
  room.queenPending = outcome.nextPending;
  room.p1Score = outcome.p1Score;
  room.p2Score = outcome.p2Score;
  room.foul = outcome.foul;
  room.note = outcome.note;
  room.turnNumber += 1;
  room.shotInProgress = false;
  room.shotPocketed = [];
  room.strikerFouled = false;

  if (outcome.ended && outcome.winner) {
    room.status = 'finished';
    room.phase = 'finished';
    room.winnerUid = outcome.winner === 1 ? room.hostUid : room.guestUid;
    room.striker.vx = 0;
    room.striker.vy = 0;
  } else {
    room.currentTurnUid = outcome.nextTurn === 1 ? room.hostUid : room.guestUid;
    room.phase = 'aiming';
    const nextStriker = createInitialCarromStriker(outcome.nextTurn);
    nextStriker.x = findSafeStrikerX(room.coins, CARROM_SIZE / 2, outcome.nextTurn);
    room.striker = nextStriker;
    room.aim = { active: false, curX: nextStriker.x, curY: nextStriker.y };
    room.turnDeadlineMs = Date.now() + CARROM_TURN_SECONDS * 1000;
  }

  broadcastEvent(room, 'turn_resolved', serializePublicState(room));
  void commitCarromStateToFirestore(cfg, room, shooterUid);
}

export function registerCarromRoutes(
  app: Express,
  cfg: FirebaseProjectCfg,
  verifyPlayerToken: VerifyPlayerFn
): void {
  // Periodic turn timeout & cleanup loop (1s)
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (
        room.status === 'playing' &&
        !room.shotInProgress &&
        room.subscribers.size > 0 &&
        now >= room.turnDeadlineMs
      ) {
        const curPlayer = toTurnPlayer(room);
        const nextTurn: 1 | 2 = curPlayer === 1 ? 2 : 1;
        const timedOutUid = room.currentTurnUid;
        room.currentTurnUid = nextTurn === 1 ? room.hostUid : room.guestUid;
        room.turnNumber += 1;
        room.foul = false;
        room.note = `Time up! Turn passed to P${nextTurn} (${nextTurn === 1 ? 'White' : 'Black'})`;
        const nextStriker = createInitialCarromStriker(nextTurn);
        nextStriker.x = findSafeStrikerX(room.coins, CARROM_SIZE / 2, nextTurn);
        room.striker = nextStriker;
        room.aim = { active: false, curX: nextStriker.x, curY: nextStriker.y };
        room.turnDeadlineMs = now + CARROM_TURN_SECONDS * 1000;

        broadcastEvent(room, 'turn_resolved', serializePublicState(room));
        void commitCarromStateToFirestore(cfg, room, timedOutUid);
      }
    }
  }, 1000);

  // 1. Fetch authoritative snapshot (used on initial mount or reconnect)
  app.get('/api/carrom/rooms/:roomId/state', async (req: Request, res: Response) => {
    try {
      const caller = await verifyPlayerToken(req.headers.authorization);
      const result = await getOrHydrateRoom(cfg, String(req.params.roomId || ''), caller.uid, caller.token);
      if (!result.room) {
        res.status(result.statusCode || 400).json({ ok: false, error: result.error });
        return;
      }
      res.json({ ok: true, state: serializePublicState(result.room) });
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
    }
  });

  // 2. Authenticated SSE stream for real-time striker, aim, physics frames, turn & presence sync
  app.get('/api/carrom/rooms/:roomId/stream', async (req: Request, res: Response) => {
    try {
      const caller = await verifyPlayerToken(req.headers.authorization);
      const result = await getOrHydrateRoom(cfg, String(req.params.roomId || ''), caller.uid, caller.token);
      if (!result.room) {
        res.status(result.statusCode || 400).json({ ok: false, error: result.error });
        return;
      }

      const room = result.room;
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const sub: SseSubscriber = { uid: caller.uid, res };
      room.subscribers.add(sub);

      if (caller.uid === room.hostUid) room.hostConnected = true;
      if (caller.uid === room.guestUid) room.guestConnected = true;

      // Send immediate snapshot to the joining/reconnecting client
      res.write(`event: snapshot\ndata: ${JSON.stringify(serializePublicState(room))}\n\n`);
      // Notify room of updated presence
      broadcastEvent(room, 'presence', {
        hostConnected: room.hostConnected,
        guestConnected: room.guestConnected,
        status: room.status,
      });

      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
        }
      }, 15000);

      req.on('close', () => {
        clearInterval(keepAlive);
        room.subscribers.delete(sub);
        const stillConnected = Array.from(room.subscribers).some((s) => s.uid === caller.uid);
        if (!stillConnected) {
          if (caller.uid === room.hostUid) room.hostConnected = false;
          if (caller.uid === room.guestUid) room.guestConnected = false;
          broadcastEvent(room, 'presence', {
            hostConnected: room.hostConnected,
            guestConnected: room.guestConnected,
            status: room.status,
          });
        }
      });
    } catch (err) {
      if (!res.headersSent) {
        res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
      }
    }
  });

  // 3. Notify server that invite was accepted / game transitioned to playing
  app.post('/api/carrom/rooms/:roomId/activate', async (req: Request, res: Response) => {
    try {
      const caller = await verifyPlayerToken(req.headers.authorization);
      const result = await getOrHydrateRoom(cfg, String(req.params.roomId || ''), caller.uid, caller.token);
      if (!result.room) {
        res.status(result.statusCode || 400).json({ ok: false, error: result.error });
        return;
      }
      const room = result.room;
      if (caller.uid === room.guestUid) room.guestConnected = true;
      if (caller.uid === room.hostUid) room.hostConnected = true;
      if (room.status === 'waiting' && (room.guestConnected || caller.uid === room.guestUid)) {
        const fsRoom = await fetchRoomFromFirestore(cfg, room.roomId, caller.token);
        if (fsRoom?.status === 'playing' || caller.uid === room.guestUid) {
          room.status = 'playing';
          room.phase = 'aiming';
          room.turnDeadlineMs = Date.now() + CARROM_TURN_SECONDS * 1000;
        }
      }
      const snap = serializePublicState(room);
      broadcastEvent(room, 'snapshot', snap);
      res.json({ ok: true, state: snap });
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
    }
  });

  // 4. Real-time striker positioning & aim drag broadcast (active turn player only)
  app.post('/api/carrom/rooms/:roomId/aim', async (req: Request, res: Response) => {
    try {
      const caller = await verifyPlayerToken(req.headers.authorization);
      const result = await getOrHydrateRoom(cfg, String(req.params.roomId || ''), caller.uid, caller.token);
      if (!result.room) {
        res.status(result.statusCode || 400).json({ ok: false, error: result.error });
        return;
      }
      const room = result.room;
      if (room.status !== 'playing') {
        res.status(409).json({ ok: false, error: 'Match is not active' });
        return;
      }
      if (room.currentTurnUid !== caller.uid) {
        res.status(403).json({ ok: false, error: 'Not your turn' });
        return;
      }
      if (room.shotInProgress) {
        res.status(409).json({ ok: false, error: 'Shot already in progress' });
        return;
      }

      const turnNumber = Number(req.body?.turnNumber);
      if (Number.isFinite(turnNumber) && turnNumber !== room.turnNumber) {
        res.status(409).json({ ok: false, error: 'Stale turn number' });
        return;
      }

      const activePlayer = toTurnPlayer(room);
      const rawStrikerX = Number(req.body?.strikerX);
      if (Number.isFinite(rawStrikerX)) {
        room.striker.x = findSafeStrikerX(room.coins, rawStrikerX, activePlayer);
      }
      const aiming = Boolean(req.body?.aiming);
      const curX = Number(req.body?.curX);
      const curY = Number(req.body?.curY);
      room.aim = {
        active: aiming,
        curX: Number.isFinite(curX) ? Math.max(-100, Math.min(CARROM_SIZE + 100, curX)) : room.striker.x,
        curY: Number.isFinite(curY) ? Math.max(-100, Math.min(CARROM_SIZE + 100, curY)) : room.striker.y,
      };

      broadcastEvent(room, 'aim', {
        turnNumber: room.turnNumber,
        currentTurnUid: room.currentTurnUid,
        strikerX: room.striker.x,
        strikerY: room.striker.y,
        aim: room.aim,
      });

      res.json({ ok: true, strikerX: room.striker.x });
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
    }
  });

  // 5. Server-authoritative shot validation & real-time physics simulation
  app.post('/api/carrom/rooms/:roomId/shot', async (req: Request, res: Response) => {
    try {
      const caller = await verifyPlayerToken(req.headers.authorization);
      const result = await getOrHydrateRoom(cfg, String(req.params.roomId || ''), caller.uid, caller.token);
      if (!result.room) {
        res.status(result.statusCode || 400).json({ ok: false, error: result.error });
        return;
      }
      const room = result.room;

      if (room.status !== 'playing') {
        res.status(409).json({ ok: false, error: 'Match is not in playing status' });
        return;
      }
      if (room.currentTurnUid !== caller.uid) {
        res.status(403).json({ ok: false, error: 'Rejected: Not your turn' });
        return;
      }
      if (room.shotInProgress) {
        res.status(409).json({ ok: false, error: 'Rejected: Coins are still moving' });
        return;
      }

      const clientTurnNumber = Number(req.body?.turnNumber);
      if (!Number.isInteger(clientTurnNumber) || clientTurnNumber !== room.turnNumber) {
        res.status(409).json({ ok: false, error: 'Rejected: Stale or duplicate turn shot' });
        return;
      }

      const shotId = typeof req.body?.shotId === 'string' ? req.body.shotId.trim() : '';
      if (!shotId || shotId.length > 80) {
        res.status(400).json({ ok: false, error: 'Missing valid shotId' });
        return;
      }
      if (room.processedShotIds.has(shotId)) {
        res.status(409).json({ ok: false, error: 'Duplicate shot rejected' });
        return;
      }

      const angle = Number(req.body?.angle);
      const rawPower = Number(req.body?.power);
      const rawStrikerX = Number(req.body?.strikerX);
      if (!Number.isFinite(angle) || !Number.isFinite(rawPower) || rawPower < CARROM_MIN_SHOT_POWER) {
        res.status(400).json({ ok: false, error: 'Invalid shot vector or insufficient power' });
        return;
      }

      const power = Math.min(CARROM_MAX_SHOT_POWER, Math.max(CARROM_MIN_SHOT_POWER, rawPower));
      const activePlayer = toTurnPlayer(room);
      const safeX = findSafeStrikerX(room.coins, Number.isFinite(rawStrikerX) ? rawStrikerX : room.striker.x, activePlayer);

      room.processedShotIds.add(shotId);
      room.shotInProgress = true;
      room.phase = 'shooting';
      room.aim = { active: false, curX: safeX, curY: room.striker.y };
      room.shotPocketed = [];
      room.strikerFouled = false;

      room.striker = {
        ...createInitialCarromStriker(activePlayer),
        x: safeX,
        vx: Math.cos(angle) * power,
        vy: Math.sin(angle) * power,
      };

      const startSnap = serializePublicState(room);
      broadcastEvent(room, 'shot_started', {
        shotId,
        shooterUid: caller.uid,
        state: startSnap,
      });

      let tickCount = 0;
      room.physicsTimer = setInterval(() => {
        tickCount++;
        const step = stepCarromPhysicsTick(room.coins, room.striker);
        if (step.newlyPocketedCoins.length > 0) {
          room.shotPocketed.push(...step.newlyPocketedCoins);
        }
        if (step.strikerPocketedThisTick) {
          room.strikerFouled = true;
        }

        if (!step.moving || tickCount >= 600) {
          // Ensure velocities zeroed if safety tick cap reached
          if (tickCount >= 600) {
            room.striker.vx = 0;
            room.striker.vy = 0;
            for (const c of room.coins) {
              c.vx = 0;
              c.vy = 0;
            }
          }
          finalizeShotOnServer(cfg, room, caller.uid);
          return;
        }

        // Stream live positions at ~30fps (every 2 ticks) or immediately on pocket event
        if (tickCount % 2 === 0 || step.newlyPocketedCoins.length > 0 || step.strikerPocketedThisTick) {
          room.frameSeq += 1;
          broadcastEvent(room, 'frame', {
            seq: room.frameSeq,
            turnNumber: room.turnNumber,
            striker: {
              x: Math.round(room.striker.x * 100) / 100,
              y: Math.round(room.striker.y * 100) / 100,
              vx: Math.round(room.striker.vx * 100) / 100,
              vy: Math.round(room.striker.vy * 100) / 100,
              pocketed: room.striker.pocketed,
            },
            coins: room.coins.map((c) => ({
              id: c.id,
              x: Math.round(c.x * 100) / 100,
              y: Math.round(c.y * 100) / 100,
              vx: Math.round(c.vx * 100) / 100,
              vy: Math.round(c.vy * 100) / 100,
              pocketed: c.pocketed,
            })),
            pocketedEvent: step.newlyPocketedCoins,
            strikerFoulEvent: step.strikerPocketedThisTick,
            wallHits: step.wallHits,
            discHits: step.discHits,
          });
        }
      }, 16);

      res.json({ ok: true, shotId, state: startSnap });
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
    }
  });

  // 6. Graceful match forfeit / permanent leave
  app.post('/api/carrom/rooms/:roomId/forfeit', async (req: Request, res: Response) => {
    try {
      const caller = await verifyPlayerToken(req.headers.authorization);
      const result = await getOrHydrateRoom(cfg, String(req.params.roomId || ''), caller.uid, caller.token);
      if (!result.room) {
        res.status(result.statusCode || 400).json({ ok: false, error: result.error });
        return;
      }
      const room = result.room;
      if (room.status === 'waiting' || room.status === 'playing') {
        if (room.physicsTimer) {
          clearInterval(room.physicsTimer);
          room.physicsTimer = null;
        }
        room.shotInProgress = false;
        room.status = 'abandoned';
        room.phase = 'finished';
        room.winnerUid = caller.uid === room.hostUid ? room.guestUid : room.hostUid;
        room.note = `${caller.uid === room.hostUid ? room.player1Name : room.player2Name} left the match.`;
        broadcastEvent(room, 'turn_resolved', serializePublicState(room));
      }
      res.json({ ok: true, state: serializePublicState(room) });
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
    }
  });
}
