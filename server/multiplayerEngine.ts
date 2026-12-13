import type { Express, Request, Response } from 'express';
import type { FirebaseProjectCfg, VerifyPlayerFn } from './carromEngine';

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

function decodeFsVal(v?: FirestoreValue): unknown {
  if (!v) return undefined;
  if ('nullValue' in v) return null;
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
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(encodeFsVal) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encodeFsVal(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export interface UnifiedRoomState {
  roomId: string;
  gameType: string;
  hostUid: string;
  guestUid: string;
  player1Name: string;
  player2Name: string;
  player1Avatar: string;
  player2Avatar: string;
  currentTurnUid: string;
  status: 'waiting' | 'playing' | 'finished' | 'abandoned';
  winnerUid: string;
  turnNumber: number;
  p1Score: number;
  p2Score: number;
  statePayload: Record<string, unknown>;
  guestState: Record<string, unknown>;
  lastMoveByUid: string;
  hostConnected: boolean;
  guestConnected: boolean;
  rematchHostReady: boolean;
  rematchGuestReady: boolean;
  rematchRoomId: string;
  updatedAtMs: number;
}

interface SseSubscriber {
  uid: string;
  res: Response;
}

interface ManagedRoom extends UnifiedRoomState {
  subscribers: Set<SseSubscriber>;
  playerTokens: Map<string, string>;
  lastFsSyncMs: number;
  fsSyncInFlight: boolean;
}

const mpRooms = new Map<string, ManagedRoom>();

function firestoreDocUrl(cfg: FirebaseProjectCfg, roomId: string): string {
  const dbId = cfg.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${encodeURIComponent(
    dbId
  )}/documents/gameRooms/${encodeURIComponent(roomId)}`;
}

async function fetchRoomFromFirestore(
  cfg: FirebaseProjectCfg,
  roomId: string,
  token: string
): Promise<UnifiedRoomState | null> {
  if (!cfg.projectId || !token) return null;
  const resp = await fetch(firestoreDocUrl(cfg, roomId), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) return null;
  const docJson = (await resp.json()) as { fields?: Record<string, FirestoreValue> };
  const f = docJson.fields;
  if (!f) return null;
  const d = (k: string) => decodeFsVal(f[k]);
  return {
    roomId: String(d('roomId') || roomId),
    gameType: String(d('gameType') || ''),
    hostUid: String(d('hostUid') || ''),
    guestUid: String(d('guestUid') || ''),
    player1Name: String(d('player1Name') || 'Player 1'),
    player2Name: String(d('player2Name') || 'Player 2'),
    player1Avatar: String(d('player1Avatar') || ''),
    player2Avatar: String(d('player2Avatar') || ''),
    currentTurnUid: String(d('currentTurnUid') || d('hostUid') || ''),
    status: (d('status') as UnifiedRoomState['status']) || 'waiting',
    winnerUid: String(d('winnerUid') || ''),
    turnNumber: Number(d('turnNumber') || 0),
    p1Score: Number(d('p1Score') || 0),
    p2Score: Number(d('p2Score') || 0),
    statePayload: ((d('statePayload') as Record<string, unknown>) || {}) as Record<string, unknown>,
    guestState: ((d('guestState') as Record<string, unknown>) || {}) as Record<string, unknown>,
    lastMoveByUid: String(d('lastMoveByUid') || ''),
    hostConnected: Boolean(d('hostConnected')),
    guestConnected: Boolean(d('guestConnected')),
    rematchHostReady: Boolean(d('rematchHostReady')),
    rematchGuestReady: Boolean(d('rematchGuestReady')),
    rematchRoomId: String(d('rematchRoomId') || ''),
    updatedAtMs: Date.now(),
  };
}

function serializeRoom(room: ManagedRoom): UnifiedRoomState {
  return {
    roomId: room.roomId,
    gameType: room.gameType,
    hostUid: room.hostUid,
    guestUid: room.guestUid,
    player1Name: room.player1Name,
    player2Name: room.player2Name,
    player1Avatar: room.player1Avatar,
    player2Avatar: room.player2Avatar,
    currentTurnUid: room.currentTurnUid,
    status: room.status,
    winnerUid: room.winnerUid,
    turnNumber: room.turnNumber,
    p1Score: room.p1Score,
    p2Score: room.p2Score,
    statePayload: room.statePayload,
    guestState: room.guestState,
    lastMoveByUid: room.lastMoveByUid,
    hostConnected: room.hostConnected,
    guestConnected: room.guestConnected,
    rematchHostReady: room.rematchHostReady,
    rematchGuestReady: room.rematchGuestReady,
    rematchRoomId: room.rematchRoomId,
    updatedAtMs: room.updatedAtMs,
  };
}

function broadcastEvent(room: ManagedRoom, event: string, data: unknown): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const sub of Array.from(room.subscribers)) {
    try {
      sub.res.write(payload);
    } catch {
      room.subscribers.delete(sub);
    }
  }
}

async function syncRoomToFirestore(cfg: FirebaseProjectCfg, room: ManagedRoom, actorUid: string, force = false): Promise<void> {
  if (!cfg.projectId) return;
  const now = Date.now();
  if (!force && (room.fsSyncInFlight || now - room.lastFsSyncMs < 1100)) return;
  const token = room.playerTokens.get(actorUid) || room.playerTokens.get(room.hostUid) || room.playerTokens.get(room.guestUid);
  if (!token) return;

  room.fsSyncInFlight = true;
  room.lastFsSyncMs = now;
  const updateKeys = [
    'currentTurnUid',
    'status',
    'winnerUid',
    'turnNumber',
    'p1Score',
    'p2Score',
    'statePayload',
    'guestState',
    'lastMoveByUid',
    'hostConnected',
    'guestConnected',
  ];
  const maskQuery = updateKeys.map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
  const fields: Record<string, FirestoreValue> = {
    currentTurnUid: encodeFsVal(room.currentTurnUid),
    status: encodeFsVal(room.status),
    winnerUid: encodeFsVal(room.winnerUid),
    turnNumber: encodeFsVal(room.turnNumber),
    p1Score: encodeFsVal(room.p1Score),
    p2Score: encodeFsVal(room.p2Score),
    statePayload: encodeFsVal(room.statePayload),
    guestState: encodeFsVal(room.guestState),
    lastMoveByUid: encodeFsVal(room.lastMoveByUid),
    hostConnected: encodeFsVal(room.hostConnected),
    guestConnected: encodeFsVal(room.guestConnected),
  };

  try {
    await fetch(`${firestoreDocUrl(cfg, room.roomId)}?${maskQuery}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
    });
  } catch {
    // Non-fatal background sync error
  } finally {
    room.fsSyncInFlight = false;
  }
}

async function getOrHydrateRoom(
  cfg: FirebaseProjectCfg,
  roomId: string,
  callerUid: string,
  callerToken: string
): Promise<{ room?: ManagedRoom; statusCode?: number; error?: string }> {
  if (!roomId) return { statusCode: 400, error: 'Missing roomId' };
  let room = mpRooms.get(roomId);
  if (!room) {
    const fsRoom = await fetchRoomFromFirestore(cfg, roomId, callerToken);
    if (!fsRoom) {
      return { statusCode: 404, error: 'Multiplayer room not found' };
    }
    room = {
      ...fsRoom,
      subscribers: new Set(),
      playerTokens: new Map(),
      lastFsSyncMs: 0,
      fsSyncInFlight: false,
    };
    mpRooms.set(roomId, room);
  }
  if (callerUid !== room.hostUid && callerUid !== room.guestUid) {
    return { statusCode: 403, error: 'Not a participant of this match' };
  }
  room.playerTokens.set(callerUid, callerToken);
  return { room };
}

/** Internal test/room seeder helper for server verification */
export function seedInMemoryMultiplayerRoom(seed: Omit<UnifiedRoomState, 'updatedAtMs'>): UnifiedRoomState {
  const existing = mpRooms.get(seed.roomId);
  const next: ManagedRoom = {
    ...seed,
    updatedAtMs: Date.now(),
    subscribers: existing?.subscribers || new Set(),
    playerTokens: existing?.playerTokens || new Map(),
    lastFsSyncMs: 0,
    fsSyncInFlight: false,
  };
  mpRooms.set(seed.roomId, next);
  return serializeRoom(next);
}

export function clearInMemoryMultiplayerRoom(roomId: string): void {
  mpRooms.delete(roomId);
}

export function registerMultiplayerRoutes(
  app: Express,
  cfg: FirebaseProjectCfg,
  verifyPlayerToken: VerifyPlayerFn
): void {
  // Periodic stale room garbage collection (rooms idle > 30 min with 0 subscribers)
  setInterval(() => {
    const cutoff = Date.now() - 30 * 60 * 1000;
    for (const [id, room] of mpRooms.entries()) {
      if (room.subscribers.size === 0 && room.updatedAtMs < cutoff) {
        mpRooms.delete(id);
      }
    }
  }, 60 * 1000);

  // 1. Fetch authoritative room snapshot
  app.get('/api/mp/rooms/:roomId/state', async (req: Request, res: Response) => {
    try {
      const caller = await verifyPlayerToken(req.headers.authorization);
      const result = await getOrHydrateRoom(cfg, String(req.params.roomId || ''), caller.uid, caller.token);
      if (!result.room) {
        res.status(result.statusCode || 400).json({ ok: false, error: result.error });
        return;
      }
      res.json({ ok: true, state: serializeRoom(result.room) });
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
    }
  });

  // 2. Real-time SSE stream for instant turns, live entity motion & presence
  app.get('/api/mp/rooms/:roomId/stream', async (req: Request, res: Response) => {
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
      if (caller.uid === room.guestUid) {
        room.guestConnected = true;
        if (room.status === 'waiting') {
          const fsRoom = await fetchRoomFromFirestore(cfg, room.roomId, caller.token);
          if (fsRoom?.status === 'playing' || room.guestConnected) {
            room.status = 'playing';
            room.updatedAtMs = Date.now();
          }
        }
      }

      const snap = serializeRoom(room);
      res.write(`event: snapshot\ndata: ${JSON.stringify(snap)}\n\n`);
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
        const stillHere = Array.from(room.subscribers).some((s) => s.uid === caller.uid);
        if (!stillHere) {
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

  // 3. Activate waiting -> playing or refresh presence when entering room
  app.post('/api/mp/rooms/:roomId/activate', async (req: Request, res: Response) => {
    try {
      const caller = await verifyPlayerToken(req.headers.authorization);
      const result = await getOrHydrateRoom(cfg, String(req.params.roomId || ''), caller.uid, caller.token);
      if (!result.room) {
        res.status(result.statusCode || 400).json({ ok: false, error: result.error });
        return;
      }

      const room = result.room;
      if (caller.uid === room.hostUid) room.hostConnected = true;
      if (caller.uid === room.guestUid) room.guestConnected = true;

      if (room.status === 'waiting') {
        const fsRoom = await fetchRoomFromFirestore(cfg, room.roomId, caller.token);
        if (fsRoom?.status === 'playing' || (room.hostConnected && room.guestConnected)) {
          room.status = 'playing';
          room.updatedAtMs = Date.now();
        }
      }

      const snap = serializeRoom(room);
      broadcastEvent(room, 'snapshot', snap);
      res.json({ ok: true, state: snap });
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
    }
  });

  // 4. Authoritative turn move submission (turn-based games & finish milestones)
  app.post('/api/mp/rooms/:roomId/move', async (req: Request, res: Response) => {
    try {
      const caller = await verifyPlayerToken(req.headers.authorization);
      const result = await getOrHydrateRoom(cfg, String(req.params.roomId || ''), caller.uid, caller.token);
      if (!result.room) {
        res.status(result.statusCode || 400).json({ ok: false, error: result.error });
        return;
      }

      const room = result.room;
      const body = (req.body || {}) as {
        nextTurnUid?: string;
        nextTurnNumber?: number;
        expectedTurnNumber?: number;
        p1Score?: number;
        p2Score?: number;
        status?: 'waiting' | 'playing' | 'finished';
        winnerUid?: string;
        statePayload?: Record<string, unknown>;
        enforceTurn?: boolean;
      };

      if (room.status === 'finished' || room.status === 'abandoned') {
        res.status(409).json({ ok: false, error: 'Match already finished', state: serializeRoom(room) });
        return;
      }

      // Allow host initial setup without switching out of 'waiting' if room is still waiting
      const isInitialSeed =
        room.status === 'waiting' &&
        caller.uid === room.hostUid &&
        (body.nextTurnNumber === undefined || body.nextTurnNumber === 0);

      if (!isInitialSeed) {
        if (room.status !== 'playing') {
          // Check Firestore in case invite acceptance happened out-of-band
          const fsRoom = await fetchRoomFromFirestore(cfg, room.roomId, caller.token);
          if (fsRoom?.status === 'playing') {
            room.status = 'playing';
            room.guestConnected = true;
          } else {
            res.status(409).json({ ok: false, error: 'Match has not started yet' });
            return;
          }
        }

        if (body.enforceTurn !== false && room.currentTurnUid !== caller.uid) {
          res.status(403).json({ ok: false, error: 'Not your turn', state: serializeRoom(room) });
          return;
        }
      }

      if (typeof body.expectedTurnNumber === 'number' && body.expectedTurnNumber !== room.turnNumber) {
        res.status(409).json({ ok: false, error: 'Stale turn number — resyncing', state: serializeRoom(room) });
        return;
      }

      if (body.nextTurnUid && body.nextTurnUid !== room.hostUid && body.nextTurnUid !== room.guestUid) {
        res.status(400).json({ ok: false, error: 'Invalid nextTurnUid' });
        return;
      }

      if (body.nextTurnUid) room.currentTurnUid = body.nextTurnUid;
      if (typeof body.nextTurnNumber === 'number' && Number.isFinite(body.nextTurnNumber)) {
        room.turnNumber = Math.max(0, Math.round(body.nextTurnNumber));
      }
      if (typeof body.p1Score === 'number' && Number.isFinite(body.p1Score)) {
        room.p1Score = Math.max(0, Math.round(body.p1Score));
      }
      if (typeof body.p2Score === 'number' && Number.isFinite(body.p2Score)) {
        room.p2Score = Math.max(0, Math.round(body.p2Score));
      }
      if (body.statePayload && typeof body.statePayload === 'object') {
        room.statePayload = body.statePayload;
      }
      if (body.status === 'finished') {
        room.status = 'finished';
        room.winnerUid = String(body.winnerUid || '');
      } else if (!isInitialSeed) {
        room.status = 'playing';
        if (typeof body.winnerUid === 'string') room.winnerUid = body.winnerUid;
      }
      room.lastMoveByUid = caller.uid;
      room.updatedAtMs = Date.now();

      const snap = serializeRoom(room);
      broadcastEvent(room, 'room_update', snap);
      await syncRoomToFirestore(cfg, room, caller.uid, true);
      res.json({ ok: true, state: snap });
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
    }
  });

  // 5. High-frequency real-time frame/input relay (SSE broadcast, throttled Firestore persistence)
  app.post('/api/mp/rooms/:roomId/realtime', async (req: Request, res: Response) => {
    try {
      const caller = await verifyPlayerToken(req.headers.authorization);
      const result = await getOrHydrateRoom(cfg, String(req.params.roomId || ''), caller.uid, caller.token);
      if (!result.room) {
        res.status(result.statusCode || 400).json({ ok: false, error: result.error });
        return;
      }

      const room = result.room;
      if (room.status === 'finished' || room.status === 'abandoned') {
        res.status(409).json({ ok: false, error: 'Match already ended' });
        return;
      }

      const body = (req.body || {}) as {
        role?: 'host' | 'guest';
        statePayload?: Record<string, unknown>;
        guestState?: Record<string, unknown>;
        p1Score?: number;
        p2Score?: number;
        status?: 'waiting' | 'playing' | 'finished';
        winnerUid?: string;
        incrementTurn?: boolean;
      };

      const isHost = caller.uid === room.hostUid;
      if (isHost) {
        if (body.statePayload && typeof body.statePayload === 'object') {
          room.statePayload = body.statePayload;
        }
        const scoreChanged =
          (typeof body.p1Score === 'number' && Math.round(body.p1Score) !== room.p1Score) ||
          (typeof body.p2Score === 'number' && Math.round(body.p2Score) !== room.p2Score);

        if (typeof body.p1Score === 'number' && Number.isFinite(body.p1Score)) {
          room.p1Score = Math.max(0, Math.round(body.p1Score));
        }
        if (typeof body.p2Score === 'number' && Number.isFinite(body.p2Score)) {
          room.p2Score = Math.max(0, Math.round(body.p2Score));
        }
        if (body.incrementTurn) {
          room.turnNumber += 1;
        }
        // Preserve 'waiting' until guest accepts unless finished
        if (body.status === 'finished') {
          room.status = 'finished';
          room.winnerUid = String(body.winnerUid || '');
        }
        room.lastMoveByUid = caller.uid;
        room.updatedAtMs = Date.now();

        const snap = serializeRoom(room);
        broadcastEvent(room, body.status === 'finished' ? 'room_update' : 'realtime_pulse', snap);
        void syncRoomToFirestore(cfg, room, caller.uid, body.status === 'finished' || scoreChanged);
        res.json({ ok: true });
      } else {
        if (room.status !== 'playing') {
          const fsRoom = await fetchRoomFromFirestore(cfg, room.roomId, caller.token);
          if (fsRoom?.status === 'playing') {
            room.status = 'playing';
          }
        }
        if (body.guestState && typeof body.guestState === 'object') {
          room.guestState = body.guestState;
        }
        room.guestConnected = true;
        room.updatedAtMs = Date.now();
        broadcastEvent(room, 'realtime_pulse', serializeRoom(room));
        void syncRoomToFirestore(cfg, room, caller.uid, false);
        res.json({ ok: true });
      }
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
    }
  });

  // 6. Match forfeit / exit
  app.post('/api/mp/rooms/:roomId/forfeit', async (req: Request, res: Response) => {
    try {
      const caller = await verifyPlayerToken(req.headers.authorization);
      const result = await getOrHydrateRoom(cfg, String(req.params.roomId || ''), caller.uid, caller.token);
      if (!result.room) {
        res.status(result.statusCode || 400).json({ ok: false, error: result.error });
        return;
      }

      const room = result.room;
      if (room.status === 'waiting' || room.status === 'playing') {
        room.status = 'abandoned';
        room.winnerUid = caller.uid === room.hostUid ? room.guestUid : room.hostUid;
        room.updatedAtMs = Date.now();
        const snap = serializeRoom(room);
        broadcastEvent(room, 'room_update', snap);
        await syncRoomToFirestore(cfg, room, caller.uid, true);
      }
      res.json({ ok: true, state: serializeRoom(room) });
    } catch (err) {
      res.status(401).json({ ok: false, error: err instanceof Error ? err.message : 'Unauthorized' });
    }
  });
}
