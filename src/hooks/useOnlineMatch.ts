import { useCallback, useEffect, useRef, useState } from 'react';
import { auth } from '../lib/firebase';
import {
  createAndLinkRematchRoom,
  forfeitGameRoom,
  GameRoomRecord,
  joinRematchRoom,
  requestRoomRematch,
  submitGameRoomMove,
  submitGuestRealtimeState,
  subscribeToGameRoom,
  updateRoomConnectionState,
} from '../lib/multiplayerService';
import { OnlineRoomSnapshot } from '../types/game';
import { apiUrl } from '../utils/apiBase';

interface UseOnlineMatchOptions {
  initialRoom?: OnlineRoomSnapshot | null;
  currentUserUid?: string;
  currentUserAvatar?: string;
  enabled: boolean;
  getInitialRematchPayload?: () => Record<string, unknown>;
  onRoomReplaced?: (newRoom: OnlineRoomSnapshot | null) => void;
  onMatchFinished?: (outcome: 'win' | 'loss' | 'draw', p1Score: number, p2Score: number) => void;
}

export function useOnlineMatch({
  initialRoom,
  currentUserUid,
  currentUserAvatar = '',
  enabled,
  getInitialRematchPayload,
  onRoomReplaced,
  onMatchFinished,
}: UseOnlineMatchOptions) {
  const [room, setRoom] = useState<GameRoomRecord | null>((initialRoom as GameRoomRecord | null) || null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [browserOffline, setBrowserOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [reconnecting, setReconnecting] = useState(false);
  const [rematchCreating, setRematchCreating] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);

  const countdownStartedForRoomRef = useRef<string>('');
  const finishedReportedForRoomRef = useRef<string>('');
  const rematchJoinedRef = useRef<string>('');
  const lastGuestPushAtRef = useRef<number>(0);
  const lastHostPushAtRef = useRef<number>(0);

  // Refs kept fresh on every render so callbacks NEVER change identity or tear down game RAF loops
  const roomRef = useRef<GameRoomRecord | null>(room);
  const myUidRef = useRef<string>(currentUserUid || '');
  const isHostRef = useRef<boolean>(Boolean(room && currentUserUid && room.hostUid === currentUserUid));
  const opponentUidRef = useRef<string>('');
  const onMatchFinishedRef = useRef(onMatchFinished);
  const onRoomReplacedRef = useRef(onRoomReplaced);
  const getInitialRematchPayloadRef = useRef(getInitialRematchPayload);

  roomRef.current = room;
  myUidRef.current = currentUserUid || '';
  isHostRef.current = Boolean(room && currentUserUid && room.hostUid === currentUserUid);
  opponentUidRef.current = room ? (isHostRef.current ? room.guestUid : room.hostUid) : '';
  onMatchFinishedRef.current = onMatchFinished;
  onRoomReplacedRef.current = onRoomReplaced;
  getInitialRematchPayloadRef.current = getInitialRematchPayload;

  // Sync incoming initialRoom changes
  useEffect(() => {
    if (initialRoom) {
      setRoom(initialRoom as GameRoomRecord);
    } else if (!enabled) {
      setRoom(null);
    }
  }, [initialRoom, enabled]);

  // Monitor browser online/offline events
  useEffect(() => {
    const onOnline = () => setBrowserOffline(false);
    const onOffline = () => setBrowserOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const roomId = enabled ? room?.roomId || initialRoom?.roomId || '' : '';
  const gameType = room?.gameType || initialRoom?.gameType || '';

  // Real-time Firestore room subscription + presence heartbeat
  useEffect(() => {
    if (!enabled || !roomId || !currentUserUid) return;

    const unsub = subscribeToGameRoom(roomId, (nextRoom) => {
      if (!nextRoom) return;
      setRoom((prev) => {
        if (!prev || prev.roomId !== nextRoom.roomId) return nextRoom;
        // Preserve fresher SSE turn/scores/realtime payloads while still picking up rematch/status updates from Firestore
        const isTerminalFs = nextRoom.status === 'finished' || nextRoom.status === 'abandoned';
        const isTerminalPrev = prev.status === 'finished' || prev.status === 'abandoned';
        if (isTerminalFs && !isTerminalPrev) return nextRoom;
        if (nextRoom.rematchRoomId && !prev.rematchRoomId) return nextRoom;
        if (nextRoom.rematchHostReady !== prev.rematchHostReady || nextRoom.rematchGuestReady !== prev.rematchGuestReady) {
          return {
            ...prev,
            rematchHostReady: nextRoom.rematchHostReady,
            rematchGuestReady: nextRoom.rematchGuestReady,
            rematchRoomId: nextRoom.rematchRoomId,
            status: nextRoom.status === 'playing' && prev.status === 'waiting' ? 'playing' : prev.status,
            guestConnected: prev.guestConnected || nextRoom.guestConnected,
            hostConnected: prev.hostConnected || nextRoom.hostConnected,
          };
        }
        if (sseConnected && nextRoom.turnNumber < prev.turnNumber) {
          return prev;
        }
        if (sseConnected && prev.status === 'playing' && nextRoom.status === 'playing') {
          return {
            ...prev,
            hostConnected: prev.hostConnected || nextRoom.hostConnected,
            guestConnected: prev.guestConnected || nextRoom.guestConnected,
            rematchHostReady: nextRoom.rematchHostReady,
            rematchGuestReady: nextRoom.rematchGuestReady,
            rematchRoomId: nextRoom.rematchRoomId,
          };
        }
        return nextRoom;
      });
    });

    const isHostUser = (initialRoom?.hostUid || roomRef.current?.hostUid) === currentUserUid;
    updateRoomConnectionState(roomId, isHostUser, true);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        updateRoomConnectionState(roomId, isHostUser, true);
      }
    };
    const onPageHide = () => {
      updateRoomConnectionState(roomId, isHostUser, false);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      unsub();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, roomId, currentUserUid, sseConnected]);

  // Unified low-latency Express SSE stream for all non-Carrom multiplayer games (Carrom uses /api/carrom/rooms/*)
  useEffect(() => {
    if (!enabled || !roomId || !currentUserUid || gameType === 'carrom') {
      setSseConnected(false);
      return;
    }

    let cancelled = false;
    let abortCtrl: AbortController | null = null;
    let retryTimer: number | null = null;

    const getIdToken = async (): Promise<string | null> => {
      try {
        return (await auth.currentUser?.getIdToken()) || null;
      } catch {
        return null;
      }
    };

    const applyIncomingSseRoom = (incoming: Partial<GameRoomRecord>) => {
      if (!incoming || !incoming.roomId) return;
      setRoom((prev) => {
        if (!prev || prev.roomId !== incoming.roomId) return prev;
        return {
          ...prev,
          currentTurnUid: incoming.currentTurnUid ?? prev.currentTurnUid,
          status: incoming.status ?? prev.status,
          winnerUid: incoming.winnerUid ?? prev.winnerUid,
          turnNumber: typeof incoming.turnNumber === 'number' ? incoming.turnNumber : prev.turnNumber,
          p1Score: typeof incoming.p1Score === 'number' ? incoming.p1Score : prev.p1Score,
          p2Score: typeof incoming.p2Score === 'number' ? incoming.p2Score : prev.p2Score,
          statePayload: incoming.statePayload ?? prev.statePayload,
          guestState: incoming.guestState ?? prev.guestState,
          lastMoveByUid: incoming.lastMoveByUid ?? prev.lastMoveByUid,
          hostConnected: typeof incoming.hostConnected === 'boolean' ? incoming.hostConnected : prev.hostConnected,
          guestConnected: typeof incoming.guestConnected === 'boolean' ? incoming.guestConnected : prev.guestConnected,
        };
      });
    };

    const connectStream = async (isRetry: boolean) => {
      if (cancelled) return;
      if (isRetry) setReconnecting(true);
      abortCtrl = new AbortController();

      try {
        const token = await getIdToken();
        if (!token || cancelled) return;

        // Notify server that we entered / activated the room
        fetch(apiUrl(`/api/mp/rooms/${encodeURIComponent(roomId)}/activate`), {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});

        const resp = await fetch(apiUrl(`/api/mp/rooms/${encodeURIComponent(roomId)}/stream`), {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
          signal: abortCtrl.signal,
        });

        if (!resp.ok || !resp.body) {
          throw new Error(`SSE HTTP ${resp.status}`);
        }

        if (cancelled) return;
        setSseConnected(true);
        setReconnecting(false);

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
              if (line.startsWith('event:')) evName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
            }
            if (dataLines.length === 0) continue;
            try {
              const parsed = JSON.parse(dataLines.join('\n'));
              if (evName === 'snapshot' || evName === 'room_update' || evName === 'realtime_pulse') {
                applyIncomingSseRoom(parsed as Partial<GameRoomRecord>);
              } else if (evName === 'presence') {
                const p = parsed as { hostConnected?: boolean; guestConnected?: boolean; status?: GameRoomRecord['status'] };
                setRoom((prev) =>
                  prev
                    ? {
                        ...prev,
                        hostConnected: typeof p.hostConnected === 'boolean' ? p.hostConnected : prev.hostConnected,
                        guestConnected: typeof p.guestConnected === 'boolean' ? p.guestConnected : prev.guestConnected,
                        status: p.status ?? prev.status,
                      }
                    : prev
                );
              }
            } catch {
              // Ignore malformed SSE event
            }
          }
        }
      } catch {
        // Retry cleanly unless unmounted
      }

      if (!cancelled) {
        setSseConnected(false);
        retryTimer = window.setTimeout(() => {
          void connectStream(true);
        }, 1200);
      }
    };

    void connectStream(false);

    return () => {
      cancelled = true;
      setSseConnected(false);
      if (retryTimer !== null) clearTimeout(retryTimer);
      abortCtrl?.abort();
    };
  }, [enabled, roomId, currentUserUid, gameType]);

  // Also activate via Express if Firestore flips waiting -> playing
  useEffect(() => {
    if (!enabled || !roomId || !currentUserUid || gameType === 'carrom') return;
    if (room?.status === 'playing' && sseConnected) {
      auth.currentUser
        ?.getIdToken()
        .then((token) =>
          fetch(apiUrl(`/api/mp/rooms/${encodeURIComponent(roomId)}/activate`), {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          })
        )
        .catch(() => {});
    }
  }, [enabled, roomId, currentUserUid, gameType, room?.status, sseConnected]);

  // Automatic 3-2-1-GO countdown once both players are connected on a fresh match
  useEffect(() => {
    if (!enabled || !room || !roomId) {
      setCountdown(null);
      return;
    }

    if (
      room.status === 'playing' &&
      room.hostConnected &&
      room.guestConnected &&
      room.turnNumber === 0 &&
      countdownStartedForRoomRef.current !== room.roomId
    ) {
      countdownStartedForRoomRef.current = room.roomId;
      setCountdown(3);
    }
  }, [enabled, room, roomId]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      const doneTimer = window.setTimeout(() => setCountdown(null), 550);
      return () => clearTimeout(doneTimer);
    }
    const tick = window.setTimeout(() => {
      setCountdown((c) => (c !== null ? c - 1 : null));
    }, 800);
    return () => clearTimeout(tick);
  }, [countdown]);

  // Report match outcome once when room reaches finished or abandoned
  useEffect(() => {
    if (!enabled || !room || !currentUserUid) return;
    if (room.status !== 'finished' && room.status !== 'abandoned') return;
    if (finishedReportedForRoomRef.current === room.roomId) return;
    finishedReportedForRoomRef.current = room.roomId;

    const outcome: 'win' | 'loss' | 'draw' =
      !room.winnerUid || room.winnerUid === 'draw'
        ? 'draw'
        : room.winnerUid === currentUserUid
          ? 'win'
          : 'loss';
    onMatchFinishedRef.current?.(outcome, room.p1Score, room.p2Score);
  }, [enabled, room, currentUserUid]);

  // Handle synchronized Play Again rematch transitions
  useEffect(() => {
    if (!enabled || !room || !currentUserUid) return;
    const isHostUser = room.hostUid === currentUserUid;

    if (
      isHostUser &&
      (room.status === 'finished' || room.status === 'abandoned') &&
      room.rematchHostReady &&
      room.rematchGuestReady &&
      !room.rematchRoomId &&
      !rematchCreating
    ) {
      setRematchCreating(true);
      const rematchPayload = getInitialRematchPayloadRef.current ? getInitialRematchPayloadRef.current() : { started: true };
      createAndLinkRematchRoom(room, rematchPayload)
        .catch(() => {})
        .finally(() => setRematchCreating(false));
      return;
    }

    if (room.rematchRoomId && rematchJoinedRef.current !== room.rematchRoomId) {
      rematchJoinedRef.current = room.rematchRoomId;
      joinRematchRoom(room.rematchRoomId, currentUserAvatar).then((fresh) => {
        if (fresh) {
          setRoom(fresh);
          onRoomReplacedRef.current?.(fresh);
        }
      });
    }
  }, [enabled, room, currentUserUid, currentUserAvatar, rematchCreating]);

  const isHost = Boolean(room && currentUserUid && room.hostUid === currentUserUid);
  const myUid = currentUserUid || '';
  const opponentUid = room ? (isHost ? room.guestUid : room.hostUid) : '';
  const myName = room ? (isHost ? room.player1Name : room.player2Name) : 'Player 1';
  const opponentName = room ? (isHost ? room.player2Name : room.player1Name) : 'Player 2';
  const myAvatar = room ? (isHost ? room.player1Avatar : room.player2Avatar) || '' : '';
  const opponentAvatar = room ? (isHost ? room.player2Avatar : room.player1Avatar) || '' : '';
  const isMyTurn = Boolean(room && room.status === 'playing' && room.currentTurnUid === myUid);
  const opponentConnected = room ? (isHost ? room.guestConnected : room.hostConnected) : false;
  const bothConnected = Boolean(room && room.hostConnected && room.guestConnected);
  const canPlay = Boolean(
    enabled &&
      room &&
      room.status === 'playing' &&
      (room.turnNumber > 0 || countdown === null)
  );

  // STABLE CALLBACK IDENTITIES ([] deps backed by refs!)
  const handleReconnect = useCallback(async () => {
    const rm = roomRef.current;
    const uid = myUidRef.current;
    if (!rm || !uid) return;
    setReconnecting(true);
    try {
      await updateRoomConnectionState(rm.roomId, rm.hostUid === uid, true);
      if (rm.gameType !== 'carrom' && auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        const resp = await fetch(apiUrl(`/api/mp/rooms/${encodeURIComponent(rm.roomId)}/activate`), {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (resp.ok) {
          const json = (await resp.json()) as { state?: GameRoomRecord };
          if (json.state) setRoom(json.state);
        }
      }
    } catch {
      // Handled gracefully
    } finally {
      window.setTimeout(() => setReconnecting(false), 450);
    }
  }, []);

  const submitTurnMove = useCallback(
    async (params: {
      nextTurnUid: string;
      p1Score: number;
      p2Score: number;
      status: 'playing' | 'finished';
      winnerUid: string;
      statePayload: Record<string, unknown>;
      incrementTurn?: boolean;
      enforceTurn?: boolean;
    }) => {
      const rm = roomRef.current;
      const uid = myUidRef.current;
      if (!rm || !uid) return;
      const shouldInc = params.incrementTurn !== false;
      const nextTurnNumber = shouldInc ? rm.turnNumber + 1 : rm.turnNumber;

      // Optimistically apply locally & route through Express SSE engine first, fallback to Firestore
      if (rm.gameType !== 'carrom' && auth.currentUser) {
        try {
          const token = await auth.currentUser.getIdToken();
          const resp = await fetch(apiUrl(`/api/mp/rooms/${encodeURIComponent(rm.roomId)}/move`), {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              nextTurnUid: params.nextTurnUid,
              nextTurnNumber,
              p1Score: params.p1Score,
              p2Score: params.p2Score,
              status: params.status,
              winnerUid: params.winnerUid,
              statePayload: params.statePayload,
              enforceTurn: params.enforceTurn,
            }),
          });
          if (resp.ok) {
            const json = (await resp.json()) as { state?: GameRoomRecord };
            if (json.state) setRoom(json.state);
            return;
          }
          const errJson = (await resp.json().catch(() => ({}))) as { state?: GameRoomRecord; error?: string };
          if (errJson.state) setRoom(errJson.state);
          if (resp.status === 403 || resp.status === 409) {
            throw new Error(errJson.error || 'Move rejected');
          }
        } catch (err) {
          if (err instanceof Error && (err.message.includes('Not your turn') || err.message.includes('rejected'))) {
            throw err;
          }
        }
      }

      await submitGameRoomMove({
        roomId: rm.roomId,
        myUid: uid,
        nextTurnUid: params.nextTurnUid,
        nextTurnNumber,
        p1Score: params.p1Score,
        p2Score: params.p2Score,
        status: params.status,
        winnerUid: params.winnerUid,
        statePayload: params.statePayload,
      });
    },
    []
  );

  const pushGuestRealtimeState = useCallback((guestState: Record<string, unknown>, force = false) => {
    const rm = roomRef.current;
    if (!rm || isHostRef.current || rm.status !== 'playing') return;
    const now = Date.now();
    if (!force && now - lastGuestPushAtRef.current < 38) return;
    lastGuestPushAtRef.current = now;
    const stamped = { ...guestState, ts: now };

    if (rm.gameType !== 'carrom' && auth.currentUser) {
      auth.currentUser
        .getIdToken()
        .then((token) =>
          fetch(apiUrl(`/api/mp/rooms/${encodeURIComponent(rm.roomId)}/realtime`), {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ role: 'guest', guestState: stamped }),
          })
        )
        .catch(() => {
          submitGuestRealtimeState(rm.roomId, stamped);
        });
      return;
    }

    submitGuestRealtimeState(rm.roomId, stamped);
  }, []);

  const pushHostRealtimeState = useCallback(
    (params: {
      statePayload: Record<string, unknown>;
      p1Score: number;
      p2Score: number;
      status?: 'playing' | 'finished';
      winnerUid?: string;
      force?: boolean;
      incrementTurn?: boolean;
    }) => {
      const rm = roomRef.current;
      const uid = myUidRef.current;
      if (!rm || !isHostRef.current || !uid) return;
      // Preserve waiting status so seeding never prematurely closes the waiting room overlay
      const resolvedStatus: GameRoomRecord['status'] =
        params.status === 'finished'
          ? 'finished'
          : rm.status === 'waiting'
            ? 'waiting'
            : params.status || 'playing';

      const now = Date.now();
      if (!params.force && resolvedStatus !== 'finished' && now - lastHostPushAtRef.current < 40) return;
      lastHostPushAtRef.current = now;

      if (rm.gameType !== 'carrom' && auth.currentUser) {
        auth.currentUser
          .getIdToken()
          .then((token) =>
            fetch(apiUrl(`/api/mp/rooms/${encodeURIComponent(rm.roomId)}/realtime`), {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                role: 'host',
                statePayload: params.statePayload,
                p1Score: params.p1Score,
                p2Score: params.p2Score,
                status: resolvedStatus,
                winnerUid: params.winnerUid || '',
                incrementTurn: Boolean(params.incrementTurn),
              }),
            })
          )
          .catch(() => {});
        return;
      }

      if (resolvedStatus === 'waiting') return;
      submitGameRoomMove({
        roomId: rm.roomId,
        myUid: uid,
        nextTurnUid: rm.hostUid,
        nextTurnNumber: params.incrementTurn ? rm.turnNumber + 1 : rm.turnNumber,
        p1Score: params.p1Score,
        p2Score: params.p2Score,
        status: resolvedStatus === 'finished' ? 'finished' : 'playing',
        winnerUid: params.winnerUid || '',
        statePayload: params.statePayload,
      }).catch(() => {});
    },
    []
  );

  const triggerRematch = useCallback(async () => {
    const rm = roomRef.current;
    const uid = myUidRef.current;
    if (!rm || !uid) return;
    await requestRoomRematch(rm, uid);
  }, []);

  const forfeitMatch = useCallback(async () => {
    const rm = roomRef.current;
    const opp = opponentUidRef.current;
    if (!rm || !opp) return;
    if (rm.status === 'waiting' || rm.status === 'playing') {
      if (rm.gameType !== 'carrom' && auth.currentUser) {
        auth.currentUser
          .getIdToken()
          .then((token) =>
            fetch(apiUrl(`/api/mp/rooms/${encodeURIComponent(rm.roomId)}/forfeit`), {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
            })
          )
          .catch(() => {});
      }
      await forfeitGameRoom(rm.roomId, opp);
    }
  }, []);

  return {
    room,
    countdown,
    browserOffline,
    reconnecting,
    sseConnected,
    isHost,
    myUid,
    opponentUid,
    myName,
    opponentName,
    myAvatar,
    opponentAvatar,
    isMyTurn,
    opponentConnected,
    bothConnected,
    canPlay,
    handleReconnect,
    submitTurnMove,
    pushGuestRealtimeState,
    pushHostRealtimeState,
    triggerRematch,
    forfeitMatch,
  };
}
