import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Pause, Play, RefreshCw, RotateCcw, Trophy, Users, Wifi, WifiOff, X } from 'lucide-react';
import { User } from 'firebase/auth';
import { FriendshipRecord, GameRoomRecord } from '../lib/multiplayerService';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineRoomSnapshot } from '../types/game';
import {
  CARROM_BASE_MAX_X,
  CARROM_BASE_MIN_X,
  CARROM_BASE_P1_Y,
  CARROM_BASE_P2_Y,
  CARROM_FRAME,
  CARROM_POCKETS,
  CARROM_POCKET_R,
  CARROM_SIZE,
  CARROM_STRIKER_R,
  CARROM_TURN_SECONDS,
  CarromDisc,
  CoinType,
  createInitialCarromCoins,
  createInitialCarromStriker,
  evaluateCarromShotOutcome,
  findSafeStrikerX,
  hydrateCarromCoins,
  serializeCarromCoins,
  stepCarromPhysicsTick,
} from '../utils/carromPhysics';
import { soundEngine } from '../utils/sound';
import { apiUrl } from '../utils/apiBase';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface CarromGameProps {
  cloudUser: User | null;
  friendships: FriendshipRecord[];
  activeOnlineRoom?: GameRoomRecord | null;
  currentPlayerAvatar?: string;
  onReplaceOnlineRoom?: (room: OnlineRoomSnapshot | null) => void;
  onBack: () => void;
  onOpenFriends: () => void;
  onInviteFriend: (friendUid: string, friendName: string, initialPayload: Record<string, unknown>) => Promise<GameRoomRecord | null>;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

interface ServerCarromState {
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
  aim: { active: boolean; curX: number; curY: number };
  coins: { id: string; type: CoinType; x: number; y: number; vx: number; vy: number; pocketed: boolean }[];
}

const FALLBACK_AVATAR = 'https://api.dicebear.com/9.x/bottts-neutral/svg?seed=Player';

export function buildInitialCarromRoomPayload(): Record<string, unknown> {
  return {
    queenHolder: 0,
    queenPending: 0,
    foul: false,
    note: 'Carrom match started! P1 White breaks.',
    coins: serializeCarromCoins(createInitialCarromCoins()),
  };
}

export const CarromGame: React.FC<CarromGameProps> = ({
  cloudUser,
  friendships,
  activeOnlineRoom,
  currentPlayerAvatar,
  onReplaceOnlineRoom,
  onBack,
  onOpenFriends,
  onInviteFriend,
  onMatchFinish,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<'solo' | '2p' | 'online'>(activeOnlineRoom ? 'online' : '2p');
  const [aiDifficulty, setAiDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [phase, setPhase] = useState<'aiming' | 'shooting' | 'paused' | 'ended'>('aiming');
  const [turn, setTurn] = useState<1 | 2>(1);
  const [strikerX, setStrikerX] = useState(CARROM_SIZE / 2);
  const [turnTimer, setTurnTimer] = useState(CARROM_TURN_SECONDS);
  const [whitePocketed, setWhitePocketed] = useState(0);
  const [blackPocketed, setBlackPocketed] = useState(0);
  const [queenHolder, setQueenHolder] = useState<1 | 2 | null>(null);
  const [queenPending, setQueenPending] = useState<1 | 2 | null>(null);
  const [lastFoul, setLastFoul] = useState(false);
  const [statusMsg, setStatusMsg] = useState('P1 White: Slide striker & drag back to shoot');
  const [winner, setWinner] = useState<1 | 2 | null>(null);
  const [showFriendPicker, setShowFriendPicker] = useState(false);

  const [onlineRoom, setOnlineRoom] = useState<GameRoomRecord | null>(activeOnlineRoom || null);
  const onlineRoomRef = useRef<GameRoomRecord | null>(onlineRoom);
  onlineRoomRef.current = onlineRoom;

  // Authoritative online state mirrored from server SSE
  const [serverTurnNumber, setServerTurnNumber] = useState(0);
  const [serverCurrentTurnUid, setServerCurrentTurnUid] = useState(activeOnlineRoom?.currentTurnUid || '');
  const [serverStatus, setServerStatus] = useState<'waiting' | 'playing' | 'finished' | 'abandoned'>(
    activeOnlineRoom?.status || 'waiting'
  );
  const [serverHostConnected, setServerHostConnected] = useState<boolean>(Boolean(activeOnlineRoom?.hostConnected));
  const [serverGuestConnected, setServerGuestConnected] = useState<boolean>(Boolean(activeOnlineRoom?.guestConnected));
  const [streamStatus, setStreamStatus] = useState<'idle' | 'connecting' | 'connected' | 'reconnecting'>('idle');
  const [reconnectNonce, setReconnectNonce] = useState(0);
  const [shotSubmitting, setShotSubmitting] = useState(false);

  const serverTurnNumberRef = useRef(0);
  serverTurnNumberRef.current = serverTurnNumber;
  const serverStatusRef = useRef(serverStatus);
  serverStatusRef.current = serverStatus;
  const pendingShotSubmitRef = useRef(false);
  const lastAimSendMsRef = useRef(0);
  const lastServerFrameMsRef = useRef(0);

  const coinsRef = useRef<CarromDisc[]>(createInitialCarromCoins());
  const strikerRef = useRef<CarromDisc>(createInitialCarromStriker(1));

  const dragStateRef = useRef<{ kind: 'none' | 'aim' | 'slide'; curX: number; curY: number }>({
    kind: 'none',
    curX: CARROM_SIZE / 2,
    curY: CARROM_BASE_P1_Y,
  });
  const shotPocketedRef = useRef<CoinType[]>([]);
  const strikerFouledRef = useRef(false);
  const lastSoundRef = useRef(0);
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);

  const stateRef = useRef({ mode, aiDifficulty, phase, turn, queenHolder, queenPending });
  stateRef.current = { mode, aiDifficulty, phase, turn, queenHolder, queenPending };

  const placeStrikerSafely = useCallback((desiredX: number, activeTurn: 1 | 2) => {
    const sy = activeTurn === 1 ? CARROM_BASE_P1_Y : CARROM_BASE_P2_Y;
    const x = findSafeStrikerX(coinsRef.current, desiredX, activeTurn);
    strikerRef.current.x = x;
    strikerRef.current.y = sy;
    strikerRef.current.vx = 0;
    strikerRef.current.vy = 0;
    strikerRef.current.pocketed = false;
    setStrikerX(x);
    return x;
  }, []);

  const online = useOnlineMatch({
    initialRoom: (onlineRoom as OnlineRoomSnapshot | null) || null,
    currentUserUid: cloudUser?.uid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: mode === 'online' && Boolean(cloudUser?.uid && onlineRoom?.roomId),
    getInitialRematchPayload: buildInitialCarromRoomPayload,
    onRoomReplaced: (next) => {
      setOnlineRoom((next as GameRoomRecord | null) || null);
      if (next) {
        coinsRef.current = createInitialCarromCoins();
        strikerRef.current = createInitialCarromStriker(1);
        dragStateRef.current = { kind: 'none', curX: CARROM_SIZE / 2, curY: CARROM_BASE_P1_Y };
        pendingShotSubmitRef.current = false;
        setShotSubmitting(false);
        setWhitePocketed(0);
        setBlackPocketed(0);
        setQueenHolder(null);
        setQueenPending(null);
        setLastFoul(false);
        setTurn(1);
        setServerTurnNumber(0);
        setServerCurrentTurnUid(next.hostUid);
        setServerStatus(next.status);
        setTurnTimer(CARROM_TURN_SECONDS);
        setPhase('aiming');
        setWinner(null);
        reportedRef.current = false;
        placeStrikerSafely(CARROM_SIZE / 2, 1);
      }
      onReplaceOnlineRoom?.(next);
    },
    onMatchFinished: (outcome, p1, p2) => {
      if (!reportedRef.current) {
        reportedRef.current = true;
        const dur = Math.max(10, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(outcome, Math.max(p1, p2) * 20, dur);
      }
    },
  });

  useEffect(() => {
    if (activeOnlineRoom) {
      setOnlineRoom((prev) => {
        if (prev?.roomId === activeOnlineRoom.roomId) return activeOnlineRoom;
        return activeOnlineRoom;
      });
      setMode('online');
    }
  }, [activeOnlineRoom]);

  // Keep onlineRoom synchronized with Firestore listener updates without disturbing live striker/physics state
  useEffect(() => {
    if (mode !== 'online' || !online.room) return;
    setOnlineRoom(online.room);
  }, [mode, online.room]);

  const applyServerSnapshot = useCallback(
    (snap: ServerCarromState, options?: { fromReconnectOrTurn?: boolean }) => {
      const fromTurnOrSnap = options?.fromReconnectOrTurn ?? true;
      setServerStatus(snap.status);
      setServerTurnNumber(snap.turnNumber);
      setServerCurrentTurnUid(snap.currentTurnUid);
      setServerHostConnected(snap.hostConnected);
      setServerGuestConnected(snap.guestConnected);
      setTurn(snap.turn);
      setWhitePocketed(snap.whitePocketed);
      setBlackPocketed(snap.blackPocketed);
      setQueenHolder(snap.queenHolder);
      setQueenPending(snap.queenPending);
      setLastFoul(Boolean(snap.foul));
      setTurnTimer(snap.turnSecondsLeft ?? CARROM_TURN_SECONDS);
      setStatusMsg(snap.note || (snap.turn === 1 ? `${snap.player1Name}'s Turn` : `${snap.player2Name}'s Turn`));

      // Hydrate coins from authoritative server state
      const template = createInitialCarromCoins();
      const byId = new Map(snap.coins.map((c) => [c.id, c]));
      coinsRef.current = template.map((tpl) => {
        const remote = byId.get(tpl.id);
        return remote
          ? {
              ...tpl,
              x: Number(remote.x),
              y: Number(remote.y),
              vx: Number(remote.vx || 0),
              vy: Number(remote.vy || 0),
              pocketed: Boolean(remote.pocketed),
            }
          : tpl;
      });

      const isLocallyAimingMyTurn =
        fromTurnOrSnap === false &&
        dragStateRef.current.kind !== 'none' &&
        snap.phase === 'aiming' &&
        cloudUser?.uid === snap.currentTurnUid;

      if (!isLocallyAimingMyTurn) {
        strikerRef.current = {
          id: 'striker',
          type: 'striker',
          x: Number(snap.striker.x),
          y: Number(snap.striker.y),
          vx: Number(snap.striker.vx || 0),
          vy: Number(snap.striker.vy || 0),
          r: CARROM_STRIKER_R,
          pocketed: Boolean(snap.striker.pocketed),
        };
        setStrikerX(Number(snap.striker.x));
        if (snap.phase === 'aiming' && snap.aim?.active) {
          dragStateRef.current = { kind: 'aim', curX: snap.aim.curX, curY: snap.aim.curY };
        } else if (snap.phase !== 'aiming' || dragStateRef.current.kind !== 'none') {
          dragStateRef.current = { kind: 'none', curX: snap.striker.x, curY: snap.striker.y };
        }
      }

      if (snap.status === 'finished' || snap.status === 'abandoned') {
        pendingShotSubmitRef.current = false;
        setShotSubmitting(false);
        setPhase('ended');
        const winP: 1 | 2 = snap.winnerUid === snap.hostUid ? 1 : 2;
        setWinner(winP);
      } else if (snap.phase === 'shooting') {
        pendingShotSubmitRef.current = false;
        setShotSubmitting(false);
        setPhase('shooting');
        lastServerFrameMsRef.current = performance.now();
      } else {
        pendingShotSubmitRef.current = false;
        setShotSubmitting(false);
        setPhase('aiming');
      }
    },
    [cloudUser?.uid]
  );

  // Trigger server room activation as soon as Firestore shows playing or guest enters
  useEffect(() => {
    if (mode !== 'online' || !onlineRoom?.roomId || !cloudUser) return;
    if (online.room?.status === 'playing' && serverStatus === 'waiting') {
      (async () => {
        try {
          const token = await cloudUser.getIdToken();
          const resp = await fetch(apiUrl(`/api/carrom/rooms/${encodeURIComponent(onlineRoom.roomId)}/activate`), {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          });
          if (resp.ok) {
            const json = (await resp.json()) as { state?: ServerCarromState };
            if (json.state) applyServerSnapshot(json.state, { fromReconnectOrTurn: true });
          }
        } catch {
          // Stream reconnect handles retry
        }
      })();
    }
  }, [mode, onlineRoom?.roomId, online.room?.status, serverStatus, cloudUser, applyServerSnapshot]);

  // Authenticated SSE stream for real-time striker, aim, physics frames, turn resolution & reconnect recovery
  useEffect(() => {
    const activeRoomId = mode === 'online' ? onlineRoom?.roomId : undefined;
    if (!activeRoomId || !cloudUser) {
      setStreamStatus('idle');
      return;
    }

    let cancelled = false;
    let abortCtrl: AbortController | null = null;
    let retryTimer: number | null = null;

    const triggerClack = (speed: number) => {
      const now = performance.now();
      if (now - lastSoundRef.current > 40 && speed > 0.9) {
        lastSoundRef.current = now;
        soundEngine.playClack(Math.min(1.5, speed / 9));
      }
    };

    const handleSseMessage = (eventName: string, rawData: string) => {
      if (!rawData) return;
      try {
        const parsed = JSON.parse(rawData);
        if (eventName === 'snapshot') {
          applyServerSnapshot(parsed as ServerCarromState, { fromReconnectOrTurn: true });
        } else if (eventName === 'presence') {
          const p = parsed as { hostConnected: boolean; guestConnected: boolean; status: ServerCarromState['status'] };
          setServerHostConnected(Boolean(p.hostConnected));
          setServerGuestConnected(Boolean(p.guestConnected));
          setServerStatus(p.status);
          if (p.status === 'playing' && stateRef.current.phase !== 'shooting') {
            setPhase('aiming');
          }
        } else if (eventName === 'aim') {
          const a = parsed as {
            turnNumber: number;
            currentTurnUid: string;
            strikerX: number;
            strikerY: number;
            aim: { active: boolean; curX: number; curY: number };
          };
          // Do not stomp local player's active pointer drag with delayed echo
          const isMyDrag =
            cloudUser.uid === a.currentTurnUid && dragStateRef.current.kind !== 'none';
          if (!isMyDrag) {
            strikerRef.current.x = Number(a.strikerX);
            strikerRef.current.y = Number(a.strikerY);
            strikerRef.current.pocketed = false;
            setStrikerX(Number(a.strikerX));
            dragStateRef.current = a.aim.active
              ? { kind: 'aim', curX: a.aim.curX, curY: a.aim.curY }
              : { kind: 'none', curX: a.strikerX, curY: a.strikerY };
          }
        } else if (eventName === 'shot_started') {
          const s = parsed as { state: ServerCarromState };
          dragStateRef.current.kind = 'none';
          pendingShotSubmitRef.current = false;
          setShotSubmitting(false);
          applyServerSnapshot(s.state, { fromReconnectOrTurn: true });
          soundEngine.playThrow();
        } else if (eventName === 'frame') {
          const f = parsed as {
            striker: { x: number; y: number; vx: number; vy: number; pocketed: boolean };
            coins: { id: string; x: number; y: number; vx: number; vy: number; pocketed: boolean }[];
            pocketedEvent?: CoinType[];
            strikerFoulEvent?: boolean;
            wallHits?: number;
            discHits?: number;
          };
          lastServerFrameMsRef.current = performance.now();
          strikerRef.current.x = f.striker.x;
          strikerRef.current.y = f.striker.y;
          strikerRef.current.vx = f.striker.vx;
          strikerRef.current.vy = f.striker.vy;
          strikerRef.current.pocketed = f.striker.pocketed;

          const frameById = new Map(f.coins.map((c) => [c.id, c]));
          coinsRef.current = coinsRef.current.map((c) => {
            const u = frameById.get(c.id);
            return u ? { ...c, x: u.x, y: u.y, vx: u.vx, vy: u.vy, pocketed: u.pocketed } : c;
          });

          if (f.strikerFoulEvent) {
            soundEngine.playError();
          } else if (Array.isArray(f.pocketedEvent) && f.pocketedEvent.length > 0) {
            soundEngine.playPocket();
          } else if ((f.discHits || 0) > 0 || (f.wallHits || 0) > 0) {
            const speed = Math.hypot(f.striker.vx, f.striker.vy);
            triggerClack(Math.max(2.2, speed));
          }
        } else if (eventName === 'turn_resolved') {
          const resolved = parsed as ServerCarromState;
          applyServerSnapshot(resolved, { fromReconnectOrTurn: true });
          if (resolved.foul) {
            soundEngine.playError();
          } else if (resolved.status === 'finished' && resolved.winnerUid === cloudUser.uid) {
            soundEngine.playVictory();
          }
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    const connectStream = async (isRetry: boolean) => {
      if (cancelled) return;
      setStreamStatus(isRetry ? 'reconnecting' : 'connecting');
      abortCtrl = new AbortController();

      try {
        const token = await cloudUser.getIdToken();
        const resp = await fetch(apiUrl(`/api/carrom/rooms/${encodeURIComponent(activeRoomId)}/stream`), {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
          signal: abortCtrl.signal,
        });

        if (!resp.ok || !resp.body) {
          throw new Error(`Stream HTTP ${resp.status}`);
        }

        if (cancelled) return;
        setStreamStatus('connected');

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';
          for (const block of blocks) {
            if (!block.trim() || block.startsWith(':')) continue;
            let evName = 'message';
            const dataLines: string[] = [];
            for (const line of block.split('\n')) {
              if (line.startsWith('event:')) {
                evName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice(5).trim());
              }
            }
            if (dataLines.length > 0) {
              handleSseMessage(evName, dataLines.join('\n'));
            }
          }
        }
      } catch {
        // Reconnect below unless unmounted
      }

      if (!cancelled) {
        setStreamStatus('reconnecting');
        retryTimer = window.setTimeout(() => {
          void connectStream(true);
        }, 1400);
      }
    };

    void connectStream(false);

    return () => {
      cancelled = true;
      if (retryTimer !== null) clearTimeout(retryTimer);
      abortCtrl?.abort();
    };
  }, [mode, onlineRoom?.roomId, cloudUser, reconnectNonce, applyServerSnapshot]);

  // Also ensure browser 'online' event triggers immediate state recovery
  useEffect(() => {
    if (mode !== 'online') return;
    const onBackOnline = () => {
      setReconnectNonce((n) => n + 1);
      void online.handleReconnect();
    };
    window.addEventListener('online', onBackOnline);
    return () => window.removeEventListener('online', onBackOnline);
  }, [mode, online]);

  const resetMatch = useCallback(
    (nextMode: 'solo' | '2p' = mode === 'online' ? '2p' : mode) => {
      setOnlineRoom(null);
      setMode(nextMode);
      coinsRef.current = createInitialCarromCoins();
      strikerRef.current = createInitialCarromStriker(1);
      dragStateRef.current = { kind: 'none', curX: CARROM_SIZE / 2, curY: CARROM_BASE_P1_Y };
      pendingShotSubmitRef.current = false;
      setShotSubmitting(false);
      reportedRef.current = false;
      startMsRef.current = Date.now();
      setTurn(1);
      setWhitePocketed(0);
      setBlackPocketed(0);
      setQueenHolder(null);
      setQueenPending(null);
      setLastFoul(false);
      setWinner(null);
      setTurnTimer(CARROM_TURN_SECONDS);
      setStatusMsg('P1 White: Slide striker & drag back to shoot');
      setPhase('aiming');
      placeStrikerSafely(CARROM_SIZE / 2, 1);
    },
    [mode, placeStrikerSafely]
  );

  const isMyOnlineTurn =
    mode !== 'online' ||
    (onlineRoom !== null &&
      cloudUser !== null &&
      serverStatus === 'playing' &&
      serverCurrentTurnUid === cloudUser.uid &&
      online.countdown === null);

  const canHumanAim =
    phase === 'aiming' &&
    !shotSubmitting &&
    !pendingShotSubmitRef.current &&
    isMyOnlineTurn &&
    !(mode === 'solo' && turn === 2);

  // Turn countdown timer during aiming
  useEffect(() => {
    if (phase !== 'aiming') return;
    if (mode === 'online' && serverStatus !== 'playing') return;
    const id = window.setInterval(() => {
      setTurnTimer((prev) => {
        if (prev <= 1) {
          if (mode !== 'online') {
            const nextT: 1 | 2 = stateRef.current.turn === 1 ? 2 : 1;
            setTurn(nextT);
            placeStrikerSafely(CARROM_SIZE / 2, nextT);
            setStatusMsg(`Time up! P${nextT} (${nextT === 1 ? 'White' : 'Black'}) turn`);
            soundEngine.playError();
            return CARROM_TURN_SECONDS;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase, mode, serverStatus, placeStrikerSafely]);

  // Solo AI turn execution (local solo mode only)
  useEffect(() => {
    if (mode !== 'solo' || phase !== 'aiming' || turn !== 2) return;
    const timer = window.setTimeout(() => {
      const targetCoins = coinsRef.current.filter(
        (c) => !c.pocketed && (c.type === 'black' || (stateRef.current.queenPending === null && c.type === 'queen'))
      );
      if (targetCoins.length === 0) return;

      let bestCoin = targetCoins[0];
      let bestPocket = CARROM_POCKETS[2];
      let bestScore = Infinity;
      for (const c of targetCoins) {
        for (const pk of CARROM_POCKETS) {
          const dist = Math.hypot(c.x - pk.x, c.y - pk.y);
          if (dist < bestScore) {
            bestScore = dist;
            bestCoin = c;
            bestPocket = pk;
          }
        }
      }

      const desiredAngle = Math.atan2(bestCoin.y - CARROM_BASE_P2_Y, bestCoin.x - CARROM_SIZE / 2);
      const offsetX = Math.max(CARROM_BASE_MIN_X, Math.min(CARROM_BASE_MAX_X, bestCoin.x - (bestPocket.x - bestCoin.x) * 0.4));
      placeStrikerSafely(offsetX, 2);

      const st = strikerRef.current;
      const aimAngle = Math.atan2(bestCoin.y - st.y, bestCoin.x - st.x);
      const jitter = aiDifficulty === 'easy' ? 0.22 : aiDifficulty === 'medium' ? 0.08 : 0.02;
      const angle = (isFinite(aimAngle) ? aimAngle : desiredAngle) + (Math.random() - 0.5) * jitter;
      const power = aiDifficulty === 'hard' ? 18.5 : 15.5;

      st.vx = Math.cos(angle) * power;
      st.vy = Math.sin(angle) * power;
      shotPocketedRef.current = [];
      strikerFouledRef.current = false;
      setPhase('shooting');
      soundEngine.playThrow();
    }, 780);
    return () => clearTimeout(timer);
  }, [mode, phase, turn, aiDifficulty, placeStrikerSafely]);

  const resolveLocalShotOutcome = useCallback(() => {
    const st = stateRef.current;
    if (st.mode === 'online') return;

    const outcome = evaluateCarromShotOutcome({
      coins: coinsRef.current,
      curPlayer: st.turn,
      shotPocketed: shotPocketedRef.current,
      strikerFouled: strikerFouledRef.current,
      queenHolder: st.queenHolder,
      queenPending: st.queenPending,
    });

    if (outcome.foul) {
      soundEngine.playError();
    }

    setWhitePocketed(outcome.whitePocketed);
    setBlackPocketed(outcome.blackPocketed);
    setQueenHolder(outcome.nextHolder);
    setQueenPending(outcome.nextPending);
    setLastFoul(outcome.foul);

    if (outcome.ended && outcome.winner) {
      setWinner(outcome.winner);
      setPhase('ended');
      setStatusMsg(outcome.note);
      if (!reportedRef.current) {
        reportedRef.current = true;
        if (outcome.winner === 1) soundEngine.playVictory();
        const dur = Math.max(10, Math.round((Date.now() - startMsRef.current) / 1000));
        const finalScore =
          (outcome.winner === 1 ? outcome.whitePocketed : outcome.blackPocketed) * 20 +
          (outcome.nextHolder === outcome.winner ? 60 : 0);
        onMatchFinish(outcome.winner === 1 ? 'win' : 'loss', finalScore, dur);
      }
    } else {
      setTurn(outcome.nextTurn);
      setTurnTimer(CARROM_TURN_SECONDS);
      setStatusMsg(outcome.note);
      setPhase('aiming');
      placeStrikerSafely(CARROM_SIZE / 2, outcome.nextTurn);
    }
  }, [onMatchFinish, placeStrikerSafely]);

  // Physics (local modes) + Smooth Render Loop (all modes)
  useEffect(() => {
    let raf = 0;

    const triggerClack = (speed: number) => {
      const now = performance.now();
      if (now - lastSoundRef.current > 40 && speed > 0.9) {
        lastSoundRef.current = now;
        soundEngine.playClack(Math.min(1.5, speed / 9));
      }
    };

    const stepLocalPhysics = () => {
      const step = stepCarromPhysicsTick(coinsRef.current, strikerRef.current);
      if (step.newlyPocketedCoins.length > 0) {
        shotPocketedRef.current.push(...step.newlyPocketedCoins);
        soundEngine.playPocket();
      }
      if (step.strikerPocketedThisTick) {
        strikerFouledRef.current = true;
        soundEngine.playError();
      }
      if (step.discHits > 0 || step.wallHits > 0) {
        triggerClack(step.maxImpactSpeed);
      }
      if (!step.moving) {
        resolveLocalShotOutcome();
      }
    };

    const drawBoard = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== CARROM_SIZE * dpr || canvas.height !== CARROM_SIZE * dpr) {
        canvas.width = CARROM_SIZE * dpr;
        canvas.height = CARROM_SIZE * dpr;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      ctx.fillStyle = '#4A2511';
      ctx.fillRect(0, 0, CARROM_SIZE, CARROM_SIZE);
      ctx.strokeStyle = '#7C3E1D';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, CARROM_SIZE - 4, CARROM_SIZE - 4);

      ctx.fillStyle = '#F5DFB5';
      ctx.fillRect(CARROM_FRAME, CARROM_FRAME, CARROM_SIZE - CARROM_FRAME * 2, CARROM_SIZE - CARROM_FRAME * 2);

      const cx = CARROM_SIZE / 2;
      const cy = CARROM_SIZE / 2;
      ctx.strokeStyle = '#B91C1C';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, 48, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(185, 28, 28, 0.12)';
      ctx.beginPath();
      ctx.arc(cx, cy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const drawBaseline = (y: number, active: boolean) => {
        if (active) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.15)';
          ctx.fillRect(CARROM_BASE_MIN_X - 10, y - 10, CARROM_BASE_MAX_X - CARROM_BASE_MIN_X + 20, 20);
        }
        ctx.strokeStyle = active ? '#B45309' : '#3F2312';
        ctx.lineWidth = active ? 2 : 1.5;
        ctx.beginPath();
        ctx.moveTo(CARROM_BASE_MIN_X, y - 9);
        ctx.lineTo(CARROM_BASE_MAX_X, y - 9);
        ctx.moveTo(CARROM_BASE_MIN_X, y + 9);
        ctx.lineTo(CARROM_BASE_MAX_X, y + 9);
        ctx.stroke();
        [CARROM_BASE_MIN_X, CARROM_BASE_MAX_X].forEach((bx) => {
          ctx.fillStyle = '#DC2626';
          ctx.beginPath();
          ctx.arc(bx, y, 8.5, 0, Math.PI * 2);
          ctx.fill();
        });
      };
      const showActiveBaseline = stateRef.current.phase === 'aiming';
      drawBaseline(CARROM_BASE_P1_Y, showActiveBaseline && stateRef.current.turn === 1);
      drawBaseline(CARROM_BASE_P2_Y, showActiveBaseline && stateRef.current.turn === 2);

      ctx.strokeStyle = 'rgba(63, 35, 18, 0.45)';
      ctx.lineWidth = 1.2;
      [
        [cx - 46, cy - 46, CARROM_FRAME + 34, CARROM_FRAME + 34],
        [cx + 46, cy - 46, CARROM_SIZE - CARROM_FRAME - 34, CARROM_FRAME + 34],
        [cx - 46, cy + 46, CARROM_FRAME + 34, CARROM_SIZE - CARROM_FRAME - 34],
        [cx + 46, cy + 46, CARROM_SIZE - CARROM_FRAME - 34, CARROM_SIZE - CARROM_FRAME - 34],
      ].forEach(([x1, y1, x2, y2]) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      });

      for (const pk of CARROM_POCKETS) {
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(pk.x, pk.y, CARROM_POCKET_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Active aim arrow + power circle (works for both local & remote player in online mode!)
      if (stateRef.current.phase === 'aiming' && dragStateRef.current.kind === 'aim' && !strikerRef.current.pocketed) {
        const st = strikerRef.current;
        const dx = st.x - dragStateRef.current.curX;
        const dy = st.y - dragStateRef.current.curY;
        const dist = Math.hypot(dx, dy);
        if (dist > 6) {
          const powerRatio = Math.min(1, dist / 88);
          ctx.strokeStyle = powerRatio > 0.7 ? 'rgba(220, 38, 38, 0.7)' : 'rgba(217, 119, 6, 0.65)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(st.x, st.y, Math.min(82, dist), 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 2.6;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.moveTo(st.x, st.y);
          ctx.lineTo(st.x + dx * 2.2, st.y + dy * 2.2);
          ctx.stroke();
          ctx.setLineDash([]);

          // Aim tip dot
          ctx.fillStyle = '#EF4444';
          ctx.beginPath();
          ctx.arc(st.x + dx * 2.2, st.y + dy * 2.2, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const allDiscs = [
        ...coinsRef.current,
        ...(strikerRef.current.pocketed ? [] : [strikerRef.current]),
      ];

      for (const d of allDiscs) {
        if (d.pocketed) continue;
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.arc(d.x + 1.5, d.y + 2.5, d.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        if (d.type === 'white') {
          ctx.fillStyle = '#FFFDF7';
          ctx.fill();
          ctx.strokeStyle = '#D97706';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        } else if (d.type === 'black') {
          ctx.fillStyle = '#1E293B';
          ctx.fill();
          ctx.strokeStyle = '#64748B';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else if (d.type === 'queen') {
          ctx.fillStyle = '#E11D48';
          ctx.fill();
          ctx.strokeStyle = '#FDE047';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        } else {
          const sg = ctx.createRadialGradient(d.x - 3, d.y - 3, 2, d.x, d.y, d.r);
          sg.addColorStop(0, '#FEF08A');
          sg.addColorStop(1, '#D97706');
          ctx.fillStyle = sg;
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r * 0.52, 0, Math.PI * 2);
        ctx.strokeStyle = d.type === 'black' ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.18)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.restore();
    };

    const tick = () => {
      if (stateRef.current.phase === 'shooting') {
        if (stateRef.current.mode !== 'online') {
          stepLocalPhysics();
        } else if (performance.now() - lastServerFrameMsRef.current < 48) {
          // Gentle visual extrapolation between 30Hz authoritative server frames (corrected every ~33ms)
          const st = strikerRef.current;
          if (!st.pocketed && (st.vx !== 0 || st.vy !== 0)) {
            st.x = Math.max(CARROM_FRAME + st.r, Math.min(CARROM_SIZE - CARROM_FRAME - st.r, st.x + st.vx * 0.4));
            st.y = Math.max(CARROM_FRAME + st.r, Math.min(CARROM_SIZE - CARROM_FRAME - st.r, st.y + st.vy * 0.4));
          }
          for (const c of coinsRef.current) {
            if (!c.pocketed && (c.vx !== 0 || c.vy !== 0)) {
              c.x = Math.max(CARROM_FRAME + c.r, Math.min(CARROM_SIZE - CARROM_FRAME - c.r, c.x + c.vx * 0.4));
              c.y = Math.max(CARROM_FRAME + c.r, Math.min(CARROM_SIZE - CARROM_FRAME - c.r, c.y + c.vy * 0.4));
            }
          }
        }
      }
      drawBoard();
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [resolveLocalShotOutcome]);

  const sendOnlineAim = useCallback(
    async (params: { strikerX: number; aiming: boolean; curX: number; curY: number; force?: boolean }) => {
      const rm = onlineRoomRef.current;
      if (stateRef.current.mode !== 'online' || !rm || !cloudUser) return;
      const now = Date.now();
      if (!params.force && now - lastAimSendMsRef.current < 55) return;
      lastAimSendMsRef.current = now;
      try {
        const token = await cloudUser.getIdToken();
        await fetch(apiUrl(`/api/carrom/rooms/${encodeURIComponent(rm.roomId)}/aim`), {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            turnNumber: serverTurnNumberRef.current,
            strikerX: params.strikerX,
            aiming: params.aiming,
            curX: params.curX,
            curY: params.curY,
          }),
        });
      } catch {
        // Non-fatal aim packet drop
      }
    },
    [cloudUser]
  );

  const submitOnlineShot = useCallback(
    async (strikerPosX: number, angle: number, power: number) => {
      const rm = onlineRoomRef.current;
      if (!rm || !cloudUser) return;
      if (pendingShotSubmitRef.current) return;

      pendingShotSubmitRef.current = true;
      setShotSubmitting(true);
      const shotId = `${cloudUser.uid}_${serverTurnNumberRef.current}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      try {
        const token = await cloudUser.getIdToken();
        const resp = await fetch(apiUrl(`/api/carrom/rooms/${encodeURIComponent(rm.roomId)}/shot`), {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            shotId,
            turnNumber: serverTurnNumberRef.current,
            strikerX: strikerPosX,
            angle,
            power,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!resp.ok || !data.ok) {
          pendingShotSubmitRef.current = false;
          setShotSubmitting(false);
          setStatusMsg(data.error || 'Shot rejected by server');
          // Refresh authoritative state so UI stays perfectly synced
          const stResp = await fetch(apiUrl(`/api/carrom/rooms/${encodeURIComponent(rm.roomId)}/state`), {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (stResp.ok) {
            const stJson = (await stResp.json()) as { state?: ServerCarromState };
            if (stJson.state) applyServerSnapshot(stJson.state, { fromReconnectOrTurn: true });
          }
        }
      } catch {
        pendingShotSubmitRef.current = false;
        setShotSubmitting(false);
        setStatusMsg('Network error sending shot — Reconnecting...');
        setReconnectNonce((n) => n + 1);
      }
    },
    [cloudUser, applyServerSnapshot]
  );

  const toCanvasPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * CARROM_SIZE,
      y: ((e.clientY - r.top) / r.height) * CARROM_SIZE,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canHumanAim) return;
    const pt = toCanvasPt(e);
    const st = strikerRef.current;
    const activeBaselineY = turn === 1 ? CARROM_BASE_P1_Y : CARROM_BASE_P2_Y;

    if (Math.hypot(pt.x - st.x, pt.y - st.y) <= 52) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStateRef.current = { kind: 'aim', curX: pt.x, curY: pt.y };
      if (mode === 'online') {
        void sendOnlineAim({ strikerX: st.x, aiming: true, curX: pt.x, curY: pt.y, force: true });
      }
    } else if (
      Math.abs(pt.y - activeBaselineY) <= 24 &&
      pt.x >= CARROM_BASE_MIN_X - 18 &&
      pt.x <= CARROM_BASE_MAX_X + 18
    ) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const nx = placeStrikerSafely(pt.x, turn);
      dragStateRef.current = { kind: 'slide', curX: nx, curY: activeBaselineY };
      if (mode === 'online') {
        void sendOnlineAim({ strikerX: nx, aiming: false, curX: nx, curY: activeBaselineY, force: true });
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current.kind === 'none' || !canHumanAim) return;
    const pt = toCanvasPt(e);
    if (dragStateRef.current.kind === 'slide') {
      const nx = placeStrikerSafely(pt.x, turn);
      dragStateRef.current.curX = nx;
      if (mode === 'online') {
        void sendOnlineAim({
          strikerX: nx,
          aiming: false,
          curX: nx,
          curY: strikerRef.current.y,
        });
      }
    } else {
      dragStateRef.current.curX = pt.x;
      dragStateRef.current.curY = pt.y;
      if (mode === 'online') {
        void sendOnlineAim({
          strikerX: strikerRef.current.x,
          aiming: true,
          curX: pt.x,
          curY: pt.y,
        });
      }
    }
  };

  const handlePointerUp = () => {
    const drag = dragStateRef.current;
    if (drag.kind === 'none') return;

    if (drag.kind === 'slide') {
      dragStateRef.current.kind = 'none';
      if (mode === 'online') {
        void sendOnlineAim({
          strikerX: strikerRef.current.x,
          aiming: false,
          curX: strikerRef.current.x,
          curY: strikerRef.current.y,
          force: true,
        });
      }
      return;
    }

    const { curX, curY } = drag;
    dragStateRef.current.kind = 'none';
    if (!canHumanAim) return;

    const st = strikerRef.current;
    const dx = st.x - curX;
    const dy = st.y - curY;
    const dist = Math.hypot(dx, dy);
    if (dist < 10) {
      if (mode === 'online') {
        void sendOnlineAim({ strikerX: st.x, aiming: false, curX: st.x, curY: st.y, force: true });
      }
      return;
    }

    const power = Math.min(88, dist) * 0.25;
    if (mode === 'online') {
      const angle = Math.atan2(dy, dx);
      void submitOnlineShot(st.x, angle, power);
      return;
    }

    st.vx = (dx / dist) * power;
    st.vy = (dy / dist) * power;
    shotPocketedRef.current = [];
    strikerFouledRef.current = false;
    setPhase('shooting');
    soundEngine.playThrow();
  };

  const handleSliderStrikerMove = (desiredX: number) => {
    if (!canHumanAim) return;
    const nx = placeStrikerSafely(desiredX, turn);
    if (mode === 'online') {
      void sendOnlineAim({
        strikerX: nx,
        aiming: false,
        curX: nx,
        curY: strikerRef.current.y,
      });
    }
  };

  const handleManualReconnect = async () => {
    const rm = onlineRoomRef.current;
    setReconnectNonce((n) => n + 1);
    await online.handleReconnect();
    if (rm && cloudUser) {
      try {
        const token = await cloudUser.getIdToken();
        const resp = await fetch(apiUrl(`/api/carrom/rooms/${encodeURIComponent(rm.roomId)}/state`), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (resp.ok) {
          const json = (await resp.json()) as { state?: ServerCarromState };
          if (json.state) applyServerSnapshot(json.state, { fromReconnectOrTurn: true });
        }
      } catch {
        // Handled by stream retry
      }
    }
  };

  const handleBackExit = async () => {
    const rm = onlineRoomRef.current;
    if (mode === 'online') {
      if (rm && cloudUser) {
        try {
          const token = await cloudUser.getIdToken();
          await fetch(apiUrl(`/api/carrom/rooms/${encodeURIComponent(rm.roomId)}/forfeit`), {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          });
        } catch {
          // Best-effort server notification
        }
      }
      await online.forfeitMatch();
      onReplaceOnlineRoom?.(null);
    }
    onBack();
  };

  const p1Score = whitePocketed + (queenHolder === 1 ? 3 : 0);
  const p2Score = blackPocketed + (queenHolder === 2 ? 3 : 0);
  const p1Label = mode === 'online' && onlineRoom ? onlineRoom.player1Name : 'P1 White';
  const p2Label =
    mode === 'online' && onlineRoom ? onlineRoom.player2Name : mode === 'solo' ? `AI (${aiDifficulty})` : 'P2 Black';

  const isReconnectingOnline =
    mode === 'online' && (online.browserOffline || streamStatus === 'reconnecting' || online.reconnecting);

  const onlineActionBadge = (() => {
    if (mode !== 'online') return '';
    if (isReconnectingOnline) return 'Reconnecting...';
    if (serverStatus === 'waiting') return 'Waiting for Opponent...';
    if (serverStatus === 'finished' || serverStatus === 'abandoned') return 'Match Ended';
    if (phase === 'shooting') {
      return isMyOnlineTurn ? 'Your Shot in Progress...' : 'Opponent is Playing';
    }
    return isMyOnlineTurn ? 'Your Turn · Waiting for Shot' : "Opponent's Turn · Waiting for Shot";
  })();

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-stone-950 text-white select-none">
      {mode === 'online' && (
        <OnlineRoomOverlays
          room={online.room}
          currentUserUid={cloudUser?.uid}
          countdown={online.countdown}
          browserOffline={online.browserOffline}
          reconnecting={online.reconnecting || streamStatus === 'reconnecting'}
          onReconnect={handleManualReconnect}
          onPlayAgain={online.triggerRematch}
          onExitRoom={handleBackExit}
          showHeaderStrip={false}
        />
      )}

      <header className="px-3 py-2 bg-stone-900 border-b border-stone-800 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={handleBackExit}
          className="min-h-[38px] px-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold flex items-center gap-1"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Menu</span>
        </button>

        <h1 className="text-sm font-black tracking-wide text-amber-300 flex items-center gap-1.5">
          <span>CARROM PRO</span>
          {mode === 'online' && (
            isReconnectingOnline ? (
              <WifiOff className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
            ) : (
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
            )
          )}
        </h1>

        <div className="flex items-center gap-1.5">
          {mode === 'online' ? (
            <button
              type="button"
              onClick={handleManualReconnect}
              className="min-h-[34px] px-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-[11px] font-bold text-sky-300 flex items-center gap-1"
              aria-label="Sync Carrom Match"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isReconnectingOnline ? 'animate-spin text-amber-400' : ''}`} />
              <span>{isReconnectingOnline ? 'Reconnecting...' : 'Synced'}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setPhase((p) => (p === 'aiming' ? 'paused' : p === 'paused' ? 'aiming' : p))}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-stone-800 hover:bg-stone-700 flex items-center justify-center"
                aria-label="Pause or Resume"
              >
                {phase === 'paused' ? <Play className="w-4 h-4 text-emerald-400" /> : <Pause className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => resetMatch(mode === 'solo' ? 'solo' : '2p')}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-stone-800 hover:bg-stone-700 flex items-center justify-center"
                aria-label="Restart Carrom"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Solo AI / 2P Local / Online Friend Mode Switcher (hidden while actively in an online match to prevent accidental abandon) */}
      {mode !== 'online' && (
        <div className="px-3 pt-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 bg-stone-900 border border-stone-800 rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => resetMatch('solo')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${
                mode === 'solo' ? 'bg-amber-400 text-slate-950' : 'text-stone-300'
              }`}
            >
              Solo AI
            </button>
            <button
              type="button"
              onClick={() => resetMatch('2p')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${
                mode === '2p' ? 'bg-amber-400 text-slate-950' : 'text-stone-300'
              }`}
            >
              2P Local
            </button>
            <button
              type="button"
              onClick={() => setShowFriendPicker(true)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 text-sky-300"
            >
              <Users className="w-3 h-3" />
              <span>Play Friend</span>
            </button>
          </div>

          {mode === 'solo' && (
            <div className="flex items-center gap-1 bg-stone-900 border border-stone-800 rounded-xl p-0.5">
              {(['easy', 'medium', 'hard'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setAiDifficulty(d)}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase ${
                    aiDifficulty === d ? 'bg-emerald-500 text-slate-950' : 'text-stone-300'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Player Cards, Turn Status, Queen & Foul Indicators */}
      <div className="w-full px-3 sm:px-6 pt-1.5 space-y-1 shrink-0">
        <div className="grid grid-cols-3 gap-2 bg-stone-900 border border-stone-800 rounded-2xl p-1.5 items-center">
          {/* Player 1 (White) */}
          <div
            className={`rounded-xl py-1 px-2 flex items-center gap-2 ${
              turn === 1 && phase !== 'ended' ? 'bg-amber-400/20 ring-1 ring-amber-300' : ''
            }`}
          >
            {mode === 'online' && onlineRoom && (
              <div className="relative shrink-0">
                <img
                  src={onlineRoom.player1Avatar || FALLBACK_AVATAR}
                  alt={p1Label}
                  className="w-8 h-8 rounded-lg object-cover border border-amber-300/70 bg-stone-800"
                />
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-stone-900 ${
                    serverHostConnected ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
              </div>
            )}
            <div className="min-w-0 flex-1 text-left">
              <p className="text-[10px] font-bold text-stone-200 truncate">{p1Label}</p>
              <p className="text-xs sm:text-sm font-black tabular-nums text-amber-100">
                {p1Score} pts <span className="text-[10px] text-stone-400">({9 - whitePocketed} left)</span>
              </p>
            </div>
          </div>

          {/* Center Turn / Status / Timer */}
          <div className="text-center leading-tight px-1">
            {mode === 'online' ? (
              <p
                className={`text-[10px] font-black uppercase tracking-wide truncate ${
                  isReconnectingOnline
                    ? 'text-amber-400 animate-pulse'
                    : isMyOnlineTurn
                      ? 'text-emerald-400'
                      : 'text-sky-300'
                }`}
              >
                {onlineActionBadge}
              </p>
            ) : (
              <p className="text-[10px] text-amber-300 font-bold">
                {queenPending ? `P${queenPending} Cover Queen` : `P${turn} Turn`}
              </p>
            )}
            <p className="text-sm sm:text-base font-black tabular-nums">{turnTimer}s</p>
            <div className="flex items-center justify-center gap-1 text-[9px] font-bold">
              {queenPending ? (
                <span className="text-rose-300">Cover Queen!</span>
              ) : queenHolder ? (
                <span className="text-rose-300">Queen: P{queenHolder} (+3)</span>
              ) : (
                <span className="text-stone-400">Queen: Center</span>
              )}
              {lastFoul && <span className="text-red-400 font-black">· FOUL</span>}
            </div>
          </div>

          {/* Player 2 (Black) */}
          <div
            className={`rounded-xl py-1 px-2 flex items-center justify-end gap-2 ${
              turn === 2 && phase !== 'ended' ? 'bg-amber-400/20 ring-1 ring-amber-300' : ''
            }`}
          >
            <div className="min-w-0 flex-1 text-right">
              <p className="text-[10px] font-bold text-stone-200 truncate">{p2Label}</p>
              <p className="text-xs sm:text-sm font-black tabular-nums text-sky-100">
                {p2Score} pts <span className="text-[10px] text-stone-400">({9 - blackPocketed} left)</span>
              </p>
            </div>
            {mode === 'online' && onlineRoom && (
              <div className="relative shrink-0">
                <img
                  src={onlineRoom.player2Avatar || FALLBACK_AVATAR}
                  alt={p2Label}
                  className="w-8 h-8 rounded-lg object-cover border border-sky-400/70 bg-stone-800"
                />
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-stone-900 ${
                    serverGuestConnected ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
              </div>
            )}
          </div>
        </div>

        <p className="text-center text-xs font-semibold text-amber-200 truncate">{statusMsg}</p>
      </div>

      <main className="flex-1 min-h-0 flex flex-col items-center justify-between px-1.5 sm:px-2 pt-1.5 pb-3 gap-2 relative">
        <div className="game-stage">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="fit-square rounded-2xl shadow-2xl border-4 border-amber-900 touch-none"
          />
        </div>

        <div className="w-full max-w-2xl bg-stone-900/95 border border-stone-700/80 rounded-2xl px-3 py-2 flex items-center gap-2.5 shrink-0 shadow-lg">
          <button
            type="button"
            disabled={!canHumanAim}
            onClick={() => handleSliderStrikerMove(Math.max(CARROM_BASE_MIN_X, strikerX - 18))}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-amber-300 font-black text-lg flex items-center justify-center active:scale-95"
            aria-label="Move striker left"
          >
            ◀
          </button>
          <div className="flex-1 flex flex-col gap-1 min-w-0">
            <div className="flex items-center justify-between text-[11px] font-bold text-amber-300 px-1">
              <span>{canHumanAim ? 'Slide Striker' : mode === 'online' ? "Opponent's Turn" : 'Wait...'}</span>
              <span className="text-[10px] text-stone-400">Drag back on board to shoot</span>
            </div>
            <input
              type="range"
              min={CARROM_BASE_MIN_X}
              max={CARROM_BASE_MAX_X}
              step={1}
              value={strikerX}
              disabled={!canHumanAim}
              onChange={(e) => handleSliderStrikerMove(Number(e.target.value))}
              className="carrom-slider w-full cursor-pointer disabled:opacity-45 touch-pan-x"
              aria-label="Position carrom striker left or right"
            />
          </div>
          <button
            type="button"
            disabled={!canHumanAim}
            onClick={() => handleSliderStrikerMove(Math.min(CARROM_BASE_MAX_X, strikerX + 18))}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-amber-300 font-black text-lg flex items-center justify-center active:scale-95"
            aria-label="Move striker right"
          >
            ▶
          </button>
        </div>

        {phase === 'paused' && mode !== 'online' && (
          <div className="absolute inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-3xl bg-stone-900 border border-stone-700 p-6 text-center space-y-4">
              <h2 className="text-xl font-black">Carrom Paused</h2>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setPhase('aiming')}
                  className="min-h-[44px] rounded-xl bg-emerald-500 text-slate-950 font-black text-sm"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={() => resetMatch(mode === 'solo' ? 'solo' : '2p')}
                  className="min-h-[44px] rounded-xl bg-stone-800 text-white font-bold text-sm"
                >
                  Restart
                </button>
                <button
                  type="button"
                  onClick={handleBackExit}
                  className="min-h-[44px] rounded-xl bg-stone-800 text-stone-300 font-bold text-sm"
                >
                  Main Menu
                </button>
              </div>
            </div>
          </div>
        )}

        {phase === 'ended' && mode !== 'online' && (
          <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-3xl bg-stone-900 border-2 border-amber-400/60 p-6 text-center space-y-4 shadow-2xl">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
                <Trophy className="w-8 h-8 text-amber-300 animate-bounce" />
              </div>
              <h2 className="text-2xl font-black">{winner === 1 ? p1Label : p2Label} Wins!</h2>
              <p className="text-xs text-stone-300 tabular-nums">
                Final Score: {p1Label} {p1Score} — {p2Label} {p2Score}
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => resetMatch(mode === 'solo' ? 'solo' : '2p')}
                  className="min-h-[44px] rounded-xl bg-emerald-500 text-slate-950 font-black text-sm"
                >
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={handleBackExit}
                  className="min-h-[44px] rounded-xl bg-stone-800 text-white font-bold text-sm"
                >
                  Main Menu
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Play With Friend Online Picker */}
      {showFriendPicker && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-stone-900 border border-sky-400/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">Invite Friend to Carrom</h3>
              <button
                type="button"
                onClick={() => setShowFriendPicker(false)}
                className="min-h-[34px] min-w-[34px] rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {!cloudUser ? (
              <div className="space-y-3">
                <p className="text-xs text-stone-300">
                  Sign in on Friends / Profile to invite friends by Player UID and play Carrom online!
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowFriendPicker(false);
                    onOpenFriends();
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-sky-500 text-slate-950 font-black text-xs"
                >
                  Go to Friends &amp; Login
                </button>
              </div>
            ) : friendships.length === 0 ? (
              <div className="space-y-3">
                <p className="text-xs text-stone-300">You have no friends added yet. Add a friend using their Player UID!</p>
                <button
                  type="button"
                  onClick={() => {
                    setShowFriendPicker(false);
                    onOpenFriends();
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-sky-500 text-slate-950 font-black text-xs"
                >
                  Add Friend by UID
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {friendships.map((f) => {
                  const isU1 = f.user1Uid === cloudUser.uid;
                  const fUid = isU1 ? f.user2Uid : f.user1Uid;
                  const fName = isU1 ? f.user2Name : f.user1Name;
                  const fPuid = isU1 ? f.user2PlayerUid : f.user1PlayerUid;
                  return (
                    <button
                      key={f.pairId}
                      type="button"
                      onClick={async () => {
                        setShowFriendPicker(false);
                        const room = await onInviteFriend(fUid, fName, buildInitialCarromRoomPayload());
                        if (room) {
                          setOnlineRoom(room);
                          setServerStatus(room.status);
                          setServerCurrentTurnUid(room.currentTurnUid);
                          setServerTurnNumber(room.turnNumber);
                          setServerHostConnected(room.hostConnected);
                          setServerGuestConnected(room.guestConnected);
                          setMode('online');
                          setStatusMsg(`Invited ${fName}! Waiting for accept...`);
                        }
                      }}
                      className="w-full rounded-2xl bg-stone-950 border border-stone-800 hover:border-amber-400 p-3 flex items-center justify-between text-left"
                    >
                      <div>
                        <p className="text-sm font-black">{fName}</p>
                        <p className="text-[11px] font-mono text-sky-300">{fPuid}</p>
                      </div>
                      <span className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-black">
                        Invite
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
