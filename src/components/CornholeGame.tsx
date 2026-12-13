import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Pause, Play, RotateCcw, Trophy, Wifi } from 'lucide-react';
import { soundEngine } from '../utils/sound';
import { OnlineMultiplayerProps } from '../types/game';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface CornholeGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

interface BagEntity {
  id: number;
  player: 1 | 2;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  angle: number;
  spin: number;
  inHole: boolean;
  settled: boolean;
}

const W = 360;
const H = 560;
const BOARD_W = 148;
const BOARD_H = 220;
const BOARD_X = (W - BOARD_W) / 2;
const BOARD_Y = 58;
const HOLE_X = W / 2;
const HOLE_Y = BOARD_Y + 46;
const HOLE_R = 20;
const BAG_HALF = 13;
const THROW_Y = H - 64;
const TURN_SECONDS = 30;

export const CornholeGame: React.FC<CornholeGameProps> = ({
  onBack,
  onMatchFinish,
  currentUserUid,
  currentPlayerAvatar,
  activeOnlineRoom,
  onReplaceOnlineRoom,
  onOpenFriends,
  onRecordOnlineResult,
}) => {
  const isOnline = Boolean(activeOnlineRoom && currentUserUid);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<'2p' | 'practice'>('2p');
  const [phase, setPhase] = useState<'playing' | 'paused' | 'frame_summary' | 'ended'>('playing');
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [turn, setTurn] = useState<1 | 2>(1);
  const [p1BagsLeft, setP1BagsLeft] = useState(4);
  const [p2BagsLeft, setP2BagsLeft] = useState(4);
  const [turnTimer, setTurnTimer] = useState(TURN_SECONDS);
  const [powerPct, setPowerPct] = useState(0);
  const [callout, setCallout] = useState('Pull back from bottom bag to aim & throw');
  const [frameNote, setFrameNote] = useState('');
  const [winner, setWinner] = useState<1 | 2 | null>(null);

  const bagsRef = useRef<BagEntity[]>([]);
  const activeBagRef = useRef<BagEntity | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; curX: number; curY: number }>({
    active: false,
    startX: W / 2,
    startY: THROW_Y,
    curX: W / 2,
    curY: THROW_Y,
  });

  const stateRef = useRef({
    mode,
    phase,
    turn,
    p1Score,
    p2Score,
    p1BagsLeft,
    p2BagsLeft,
  });
  stateRef.current = { mode, phase, turn, p1Score, p2Score, p1BagsLeft, p2BagsLeft };

  const bagIdRef = useRef(1);
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);

  const online = useOnlineMatch({
    initialRoom: activeOnlineRoom,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1s) => {
      if (!reportedRef.current) {
        reportedRef.current = true;
        onRecordOnlineResult?.(outcome);
        const dur = Math.max(10, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(outcome, p1s * 10 + (outcome === 'win' ? 60 : 20), dur);
      }
    },
  });

  const onlineRef = useRef(online);
  onlineRef.current = online;
  const remoteFlyingRef = useRef<{ player: 1 | 2; x: number; y: number; z: number; angle: number } | null>(null);

  // Sync incoming online room state when no local bag is mid-flight
  useEffect(() => {
    if (!isOnline || !online.room) return;
    if (activeBagRef.current) return;
    const payload = (online.room.statePayload || {}) as {
      bags?: Array<{ id: number; player: 1 | 2; x: number; y: number; inHole: boolean }>;
      liveBag?: { player: 1 | 2; x: number; y: number; z: number; angle: number } | null;
      p1Score?: number;
      p2Score?: number;
      p1BagsLeft?: number;
      p2BagsLeft?: number;
      turn?: 1 | 2;
      callout?: string;
    };
    const guestSt = (online.room.guestState || {}) as {
      liveBag?: { player: 1 | 2; x: number; y: number; z: number; angle: number } | null;
    };

    if (!online.isMyTurn) {
      remoteFlyingRef.current = (!online.isHost ? payload.liveBag : guestSt.liveBag) || null;
    } else {
      remoteFlyingRef.current = null;
    }

    if (Array.isArray(payload.bags)) {
      bagsRef.current = payload.bags.map((b) => ({
        id: b.id,
        player: b.player,
        x: b.x,
        y: b.y,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        angle: 0,
        spin: 0,
        inHole: b.inHole,
        settled: true,
      }));
      bagIdRef.current = Math.max(1, ...payload.bags.map((b) => b.id + 1));
    } else if (online.room.turnNumber === 0) {
      bagsRef.current = [];
    }
    setMode('2p');
    setP1Score(typeof payload.p1Score === 'number' ? payload.p1Score : online.room.p1Score);
    setP2Score(typeof payload.p2Score === 'number' ? payload.p2Score : online.room.p2Score);
    setP1BagsLeft(typeof payload.p1BagsLeft === 'number' ? payload.p1BagsLeft : 4);
    setP2BagsLeft(typeof payload.p2BagsLeft === 'number' ? payload.p2BagsLeft : 4);
    const serverTurn: 1 | 2 = online.room.currentTurnUid === online.room.hostUid ? 1 : 2;
    setTurn(payload.turn || serverTurn);
    setTurnTimer(TURN_SECONDS);
    if (payload.callout) setCallout(payload.callout);
    if (online.room.status === 'finished' || online.room.status === 'abandoned') {
      setPhase('ended');
    } else {
      setPhase('playing');
    }
  }, [isOnline, online.room, online.isHost, online.isMyTurn]);

  const startNewFrame = useCallback((nextFirstTurn: 1 | 2, currentMode: '2p' | 'practice') => {
    bagsRef.current = [];
    activeBagRef.current = null;
    setTurn(nextFirstTurn);
    setP1BagsLeft(4);
    setP2BagsLeft(currentMode === 'practice' ? 0 : 4);
    setTurnTimer(TURN_SECONDS);
    setPowerPct(0);
    setPhase('playing');
    setCallout(currentMode === 'practice' ? 'Practice throw: aim for the 3-pt hole!' : `Player ${nextFirstTurn} turn`);
  }, []);

  const resetGame = useCallback(
    (newMode: '2p' | 'practice') => {
      reportedRef.current = false;
      startMsRef.current = Date.now();
      setMode(newMode);
      setP1Score(0);
      setP2Score(0);
      setWinner(null);
      setFrameNote('');
      startNewFrame(1, newMode);
    },
    [startNewFrame]
  );

  // 30-second turn timer
  useEffect(() => {
    if (phase !== 'playing' || activeBagRef.current) return;
    if (isOnline && (!online.canPlay || !online.isMyTurn)) return;
    const id = window.setInterval(() => {
      setTurnTimer((prev) => {
        if (prev <= 1) {
          // Time expired for this bag -> forfeit bag & pass turn
          const st = stateRef.current;
          const nextP1Left = st.turn === 1 ? Math.max(0, st.p1BagsLeft - 1) : st.p1BagsLeft;
          const nextP2Left = st.turn === 2 ? Math.max(0, st.p2BagsLeft - 1) : st.p2BagsLeft;
          setP1BagsLeft(nextP1Left);
          setP2BagsLeft(nextP2Left);
          soundEngine.playError();
          const msg = `Player ${st.turn} timed out!`;
          setCallout(msg);

          if (nextP1Left === 0 && nextP2Left === 0) {
            finalizeFrame();
          } else {
            const nextTurn: 1 | 2 =
              st.mode === 'practice'
                ? 1
                : st.turn === 1
                  ? nextP2Left > 0
                    ? 2
                    : 1
                  : nextP1Left > 0
                    ? 1
                    : 2;
            setTurn(nextTurn);
            if (isOnline && online.room) {
              online.submitTurnMove({
                nextTurnUid: nextTurn === 1 ? online.room.hostUid : online.room.guestUid,
                p1Score: st.p1Score,
                p2Score: st.p2Score,
                status: 'playing',
                winnerUid: '',
                statePayload: {
                  bags: bagsRef.current.map((b) => ({ id: b.id, player: b.player, x: b.x, y: b.y, inHole: b.inHole })),
                  p1Score: st.p1Score,
                  p2Score: st.p2Score,
                  p1BagsLeft: nextP1Left,
                  p2BagsLeft: nextP2Left,
                  turn: nextTurn,
                  callout: msg,
                },
              }).catch(() => {});
            }
          }
          return TURN_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, turn, isOnline, online.canPlay, online.isMyTurn]);

  const isOnBoard = (x: number, y: number) =>
    x >= BOARD_X + 6 &&
    x <= BOARD_X + BOARD_W - 6 &&
    y >= BOARD_Y + 6 &&
    y <= BOARD_Y + BOARD_H - 6;

  const finalizeFrame = useCallback(() => {
    const bags = bagsRef.current;
    const p1RoundPts = bags
      .filter((b) => b.player === 1)
      .reduce((acc, b) => acc + (b.inHole ? 3 : isOnBoard(b.x, b.y) ? 1 : 0), 0);
    const p2RoundPts = bags
      .filter((b) => b.player === 2)
      .reduce((acc, b) => acc + (b.inHole ? 3 : isOnBoard(b.x, b.y) ? 1 : 0), 0);

    const st = stateRef.current;
    if (st.mode === 'practice') {
      const nextP1 = st.p1Score + p1RoundPts;
      setP1Score(nextP1);
      setFrameNote(`Practice Frame: +${p1RoundPts} pts!`);
      setPhase('frame_summary');
      return;
    }

    // Cancellation scoring
    const diff = p1RoundPts - p2RoundPts;
    let nextP1 = st.p1Score;
    let nextP2 = st.p2Score;
    let msg = `Frame Tie (${p1RoundPts} vs ${p2RoundPts}) · Cancellation 0 pts`;

    if (diff > 0) {
      const candidate = st.p1Score + diff;
      if (candidate > 21) {
        nextP1 = 15;
        msg = `P1 won frame +${diff}, went over 21! Bust back to 15.`;
      } else {
        nextP1 = candidate;
        msg = `Player 1 +${diff} net pts (${p1RoundPts} vs ${p2RoundPts})`;
      }
    } else if (diff < 0) {
      const gain = Math.abs(diff);
      const candidate = st.p2Score + gain;
      if (candidate > 21) {
        nextP2 = 15;
        msg = `P2 won frame +${gain}, went over 21! Bust back to 15.`;
      } else {
        nextP2 = candidate;
        msg = `Player 2 +${gain} net pts (${p2RoundPts} vs ${p1RoundPts})`;
      }
    }

    setP1Score(nextP1);
    setP2Score(nextP2);
    setFrameNote(msg);

    const ol = onlineRef.current;
    if (nextP1 === 21 || nextP2 === 21) {
      const winP: 1 | 2 = nextP1 === 21 ? 1 : 2;
      setWinner(winP);
      setPhase('ended');
      if (isOnline && ol.room) {
        ol.submitTurnMove({
          nextTurnUid: ol.room.hostUid,
          p1Score: nextP1,
          p2Score: nextP2,
          status: 'finished',
          winnerUid: winP === 1 ? ol.room.hostUid : ol.room.guestUid,
          statePayload: {
            bags: bags.map((b) => ({ id: b.id, player: b.player, x: b.x, y: b.y, inHole: b.inHole })),
            liveBag: null,
            p1Score: nextP1,
            p2Score: nextP2,
            p1BagsLeft: 0,
            p2BagsLeft: 0,
            turn: winP,
            callout: msg,
          },
        }).catch(() => {});
        return;
      }
      if (!reportedRef.current) {
        reportedRef.current = true;
        soundEngine.playVictory();
        const dur = Math.max(10, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(winP === 1 ? 'win' : 'loss', winP === 1 ? 210 : 75, dur);
      }
      return;
    }

    if (isOnline && ol.room) {
      const nextStarter: 1 | 2 = st.turn === 1 ? 2 : 1;
      bagsRef.current = [];
      setP1BagsLeft(4);
      setP2BagsLeft(4);
      setTurn(nextStarter);
      setCallout(msg);
      ol.submitTurnMove({
        nextTurnUid: nextStarter === 1 ? ol.room.hostUid : ol.room.guestUid,
        p1Score: nextP1,
        p2Score: nextP2,
        status: 'playing',
        winnerUid: '',
        statePayload: {
          bags: [],
          liveBag: null,
          p1Score: nextP1,
          p2Score: nextP2,
          p1BagsLeft: 4,
          p2BagsLeft: 4,
          turn: nextStarter,
          callout: msg,
        },
      }).catch(() => {});
      return;
    }

    setPhase('frame_summary');
  }, [isOnline, onMatchFinish]);

  // Physics + Canvas Render Loop
  useEffect(() => {
    let raf = 0;

    const stepPhysics = () => {
      const flying = activeBagRef.current;
      if (!flying) return;

      flying.x += flying.vx;
      flying.y += flying.vy;
      flying.angle += flying.spin;

      if (flying.z > 0 || flying.vz > 0) {
        flying.z += flying.vz;
        flying.vz -= 0.24; // gravity
        if (flying.z <= 0) {
          flying.z = 0;
          flying.vz = 0;
          soundEngine.playClack(0.75);
        }
      }

      // On ground or on wooden board
      if (flying.z <= 0) {
        // Check circular hole capture first
        const distHole = Math.hypot(flying.x - HOLE_X, flying.y - HOLE_Y);
        if (distHole < HOLE_R - 2 && Math.hypot(flying.vx, flying.vy) < 9.5) {
          flying.inHole = true;
          flying.x = HOLE_X;
          flying.y = HOLE_Y;
          flying.vx = 0;
          flying.vy = 0;
          flying.settled = true;
          soundEngine.playPocket();
          setCallout(`Player ${flying.player} CORNHOLE! +3 pts`);
        } else {
          // Board vs grass friction
          const onWood = isOnBoard(flying.x, flying.y);
          const friction = onWood ? 0.91 : 0.8;
          flying.vx *= friction;
          flying.vy *= friction;
          flying.spin *= 0.85;

          // Collide/nudge settled bags
          for (const other of bagsRef.current) {
            if (other.id === flying.id || other.inHole) continue;
            const dx = other.x - flying.x;
            const dy = other.y - flying.y;
            const minD = BAG_HALF * 2;
            const d = Math.hypot(dx, dy);
            if (d > 0 && d < minD) {
              const nx = dx / d;
              const ny = dy / d;
              const overlap = minD - d;
              flying.x -= nx * overlap * 0.5;
              flying.y -= ny * overlap * 0.5;
              other.x += nx * overlap * 0.5;
              other.y += ny * overlap * 0.5;
              other.vx += flying.vx * 0.45;
              other.vy += flying.vy * 0.45;
              flying.vx *= 0.55;
              flying.vy *= 0.55;
              soundEngine.playClack(0.6);
            }
          }

          // Clamp inside canvas
          flying.x = Math.max(BAG_HALF + 6, Math.min(W - BAG_HALF - 6, flying.x));
          flying.y = Math.max(BAG_HALF + 6, Math.min(H - BAG_HALF - 6, flying.y));
        }

        // Also settle nudged bags
        for (const b of bagsRef.current) {
          if (b.id === flying.id || b.inHole) continue;
          b.x += b.vx;
          b.y += b.vy;
          b.vx *= 0.86;
          b.vy *= 0.86;
          if (Math.hypot(b.x - HOLE_X, b.y - HOLE_Y) < HOLE_R - 2) {
            b.inHole = true;
            b.x = HOLE_X;
            b.y = HOLE_Y;
            b.vx = 0;
            b.vy = 0;
            soundEngine.playPocket();
          }
          if (Math.hypot(b.vx, b.vy) < 0.08) {
            b.vx = 0;
            b.vy = 0;
          }
        }

        if (Math.hypot(flying.vx, flying.vy) < 0.14 && !flying.settled) {
          flying.vx = 0;
          flying.vy = 0;
          flying.settled = true;
          if (!flying.inHole) {
            setCallout(
              isOnBoard(flying.x, flying.y)
                ? `Player ${flying.player} on the board! (+1 pt)`
                : `Missed the board (0 pts)`
            );
          }
        }
      }

      const ol = onlineRef.current;
      if (!flying.settled && isOnline && ol.isMyTurn) {
        const liveBag = {
          player: flying.player,
          x: Math.round(flying.x * 10) / 10,
          y: Math.round(flying.y * 10) / 10,
          z: Math.round(flying.z * 10) / 10,
          angle: Math.round(flying.angle * 100) / 100,
        };
        if (ol.isHost) {
          const prevP = (ol.room?.statePayload || {}) as Record<string, unknown>;
          ol.pushHostRealtimeState({
            statePayload: { ...prevP, liveBag },
            p1Score: stateRef.current.p1Score,
            p2Score: stateRef.current.p2Score,
          });
        } else {
          ol.pushGuestRealtimeState({ liveBag });
        }
      }

      if (flying.settled) {
        activeBagRef.current = null;
        const st = stateRef.current;
        if (st.p1BagsLeft === 0 && st.p2BagsLeft === 0) {
          finalizeFrame();
        } else {
          const nextT: 1 | 2 =
            st.mode === 'practice'
              ? 1
              : st.turn === 1
                ? st.p2BagsLeft > 0
                  ? 2
                  : 1
                : st.p1BagsLeft > 0
                  ? 1
                  : 2;
          setTurn(nextT);
          setTurnTimer(TURN_SECONDS);
          if (isOnline && ol.room) {
            const msg = flying.inHole
              ? `Player ${flying.player} CORNHOLE! +3 pts`
              : isOnBoard(flying.x, flying.y)
                ? `Player ${flying.player} on the board! (+1 pt)`
                : 'Missed the board (0 pts)';
            ol.submitTurnMove({
              nextTurnUid: nextT === 1 ? ol.room.hostUid : ol.room.guestUid,
              p1Score: st.p1Score,
              p2Score: st.p2Score,
              status: 'playing',
              winnerUid: '',
              statePayload: {
                bags: bagsRef.current.map((b) => ({ id: b.id, player: b.player, x: b.x, y: b.y, inHole: b.inHole })),
                liveBag: null,
                p1Score: st.p1Score,
                p2Score: st.p2Score,
                p1BagsLeft: st.p1BagsLeft,
                p2BagsLeft: st.p2BagsLeft,
                turn: nextT,
                callout: msg,
              },
            }).catch(() => {});
          }
        }
      }
    };

    const drawScene = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      // Outdoor grass stripes
      for (let row = 0; row < H; row += 36) {
        ctx.fillStyle = (row / 36) % 2 === 0 ? '#2E7D32' : '#358B39';
        ctx.fillRect(0, row, W, 36);
      }

      // Throwing lane gravel/patio strip
      ctx.fillStyle = 'rgba(245, 232, 200, 0.16)';
      ctx.fillRect(BOARD_X - 24, 34, BOARD_W + 48, H - 58);

      // Target Wooden Cornhole Board (Top)
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(BOARD_X + 5, BOARD_Y + 7, BOARD_W, BOARD_H);

      const boardGrad = ctx.createLinearGradient(BOARD_X, BOARD_Y, BOARD_X + BOARD_W, BOARD_Y + BOARD_H);
      boardGrad.addColorStop(0, '#E0A865');
      boardGrad.addColorStop(1, '#BA7C3A');
      ctx.fillStyle = boardGrad;
      ctx.strokeStyle = '#5B3412';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H, 12);
      ctx.fill();
      ctx.stroke();

      // Painted Cornhole Board Stripes
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 3;
      ctx.strokeRect(BOARD_X + 10, BOARD_Y + 10, BOARD_W - 20, BOARD_H - 20);

      // Circular Target Hole near top
      ctx.fillStyle = '#111827';
      ctx.beginPath();
      ctx.arc(HOLE_X, HOLE_Y, HOLE_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5B3412';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Thrower Deck Wooden Board outline (Bottom)
      ctx.fillStyle = '#9C622B';
      ctx.strokeStyle = '#4A280A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(BOARD_X, H - 102, BOARD_W, 88, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1F2937';
      ctx.beginPath();
      ctx.arc(W / 2, H - 80, 11, 0, Math.PI * 2);
      ctx.fill();

      // Draw settled & flying bags
      for (const b of bagsRef.current) {
        if (b.inHole) continue;
        const scale = 1 + b.z * 0.007;
        const shadowOff = 3 + b.z * 0.35;

        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(b.x + shadowOff, b.y + shadowOff, BAG_HALF * 0.95, BAG_HALF * 0.78, b.angle, 0, Math.PI * 2);
        ctx.fill();

        // Bean bag square with rounded corners
        ctx.save();
        ctx.translate(b.x, b.y - b.z * 0.35);
        ctx.rotate(b.angle);
        ctx.scale(scale, scale);
        ctx.fillStyle = b.player === 1 ? '#2563EB' : '#DC2626';
        ctx.strokeStyle = b.player === 1 ? '#93C5FD' : '#FCA5A5';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-BAG_HALF, -BAG_HALF, BAG_HALF * 2, BAG_HALF * 2, 5);
        ctx.fill();
        ctx.stroke();
        // Stitch detail
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-BAG_HALF + 3, -BAG_HALF + 3, BAG_HALF * 2 - 6, BAG_HALF * 2 - 6);
        ctx.restore();
      }

      // Draw remote live flying bag if waiting player watches opponent throw
      const rBag = !activeBagRef.current ? remoteFlyingRef.current : null;
      if (rBag) {
        const scale = 1 + rBag.z * 0.007;
        const shadowOff = 3 + rBag.z * 0.35;
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.ellipse(rBag.x + shadowOff, rBag.y + shadowOff, BAG_HALF * 0.95, BAG_HALF * 0.78, rBag.angle, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(rBag.x, rBag.y - rBag.z * 0.35);
        ctx.rotate(rBag.angle);
        ctx.scale(scale, scale);
        ctx.fillStyle = rBag.player === 1 ? '#2563EB' : '#DC2626';
        ctx.strokeStyle = rBag.player === 1 ? '#93C5FD' : '#FCA5A5';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-BAG_HALF, -BAG_HALF, BAG_HALF * 2, BAG_HALF * 2, 5);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Draw Ready Bag at throw line if idle
      const st = stateRef.current;
      if (st.phase === 'playing' && !activeBagRef.current && (st.p1BagsLeft > 0 || st.p2BagsLeft > 0)) {
        const drag = dragRef.current;
        if (drag.active) {
          const dx = drag.startX - drag.curX;
          const dy = drag.startY - drag.curY;
          if (dy > 10) {
            ctx.strokeStyle = st.turn === 1 ? 'rgba(96, 165, 250, 0.85)' : 'rgba(248, 113, 113, 0.85)';
            ctx.lineWidth = 3;
            ctx.setLineDash([6, 6]);
            ctx.beginPath();
            ctx.moveTo(W / 2, THROW_Y);
            ctx.lineTo(W / 2 + dx * 2.5, THROW_Y - dy * 3.1);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }

        const bx = drag.active ? Math.max(40, Math.min(W - 40, W / 2 - (drag.startX - drag.curX) * 0.4)) : W / 2;
        const by = drag.active ? Math.min(H - 22, Math.max(THROW_Y - 10, THROW_Y + (drag.curY - drag.startY) * 0.35)) : THROW_Y;

        ctx.fillStyle = st.turn === 1 ? '#2563EB' : '#DC2626';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(bx - BAG_HALF, by - BAG_HALF, BAG_HALF * 2, BAG_HALF * 2, 5);
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    };

    const tick = () => {
      if (stateRef.current.phase === 'playing') {
        stepPhysics();
      }
      drawScene();
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [finalizeFrame, isOnline]);

  const toCanvasPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * W,
      y: ((e.clientY - r.top) / r.height) * H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phase !== 'playing' || activeBagRef.current) return;
    if (isOnline && (!online.canPlay || !online.isMyTurn)) return;
    if (turn === 1 && p1BagsLeft <= 0) return;
    if (turn === 2 && p2BagsLeft <= 0) return;

    const pt = toCanvasPt(e);
    if (pt.y < H - 170) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { active: true, startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y };
    setPowerPct(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const pt = toCanvasPt(e);
    dragRef.current.curX = pt.x;
    dragRef.current.curY = pt.y;
    const pullY = Math.max(0, pt.y - dragRef.current.startY);
    const pullX = dragRef.current.startX - pt.x;
    const mag = Math.min(130, Math.hypot(pullX * 0.6, pullY));
    setPowerPct(Math.round((mag / 130) * 100));
  };

  const handlePointerUp = () => {
    if (!dragRef.current.active) return;
    const { startX, startY, curX, curY } = dragRef.current;
    dragRef.current.active = false;
    setPowerPct(0);

    const pullY = curY - startY;
    if (pullY < 16) return;

    const pullX = startX - curX;
    const clampedPull = Math.min(135, pullY);
    const speedFactor = clampedPull / 135;

    const bag: BagEntity = {
      id: bagIdRef.current++,
      player: turn,
      x: W / 2,
      y: THROW_Y,
      z: 2,
      vx: Math.max(-4.8, Math.min(4.8, pullX * 0.048)),
      vy: -(4.2 + speedFactor * 6.8),
      vz: 4.5 + speedFactor * 4.4,
      angle: 0,
      spin: (Math.random() - 0.5) * 0.16,
      inHole: false,
      settled: false,
    };

    if (turn === 1) setP1BagsLeft((n) => Math.max(0, n - 1));
    else setP2BagsLeft((n) => Math.max(0, n - 1));

    bagsRef.current.push(bag);
    activeBagRef.current = bag;
    soundEngine.playThrow();
  };

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-emerald-950 text-white select-none">
      {/* Header */}
      <header className="px-3 py-2 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (isOnline) void online.forfeitMatch();
            onBack();
          }}
          className="min-h-[40px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{isOnline ? 'Exit' : 'Menu'}</span>
        </button>

        {isOnline ? (
          <span className="px-3 py-1 rounded-xl bg-sky-500/20 border border-sky-400/40 text-[11px] font-black text-sky-300">
            Online Cornhole · {online.isMyTurn ? 'Your Throw' : `${online.opponentName}'s Throw`}
          </span>
        ) : (
          <div className="flex items-center bg-slate-950 rounded-xl p-0.5 border border-slate-800">
            {([
              ['2p', '2P Offline'],
              ['practice', 'Practice'],
            ] as const).map(([m, label]) => (
              <button
                key={m}
                type="button"
                onClick={() => resetGame(m)}
                className={`px-2.5 py-1 rounded-lg text-xs font-extrabold ${
                  mode === m ? 'bg-amber-400 text-slate-950' : 'text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-1.5">
          {!isOnline && onOpenFriends && (
            <button
              type="button"
              onClick={onOpenFriends}
              className="min-h-[40px] px-2.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs flex items-center gap-1"
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>Online</span>
            </button>
          )}
          {!isOnline && (
            <>
              <button
                type="button"
                onClick={() => setPhase((p) => (p === 'playing' ? 'paused' : p === 'paused' ? 'playing' : p))}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center"
                aria-label="Pause or Resume"
              >
                {phase === 'paused' ? <Play className="w-4 h-4 text-emerald-400" /> : <Pause className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => resetGame(mode)}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center"
                aria-label="Restart Match"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </header>

      {isOnline && (
        <OnlineRoomOverlays
          room={online.room}
          currentUserUid={currentUserUid}
          countdown={online.countdown}
          browserOffline={online.browserOffline}
          reconnecting={online.reconnecting}
          onReconnect={online.handleReconnect}
          onPlayAgain={online.triggerRematch}
          onExitRoom={() => {
            void online.forfeitMatch();
            onBack();
          }}
        />
      )}

      {/* Score & Turn Status */}
      <div className="w-full px-3 sm:px-6 pt-1.5 space-y-1 shrink-0">
        <div className="grid grid-cols-3 gap-2 items-center text-center bg-slate-900/90 border border-slate-800 rounded-2xl p-1.5">
          <div className={`rounded-xl py-1 px-2 ${turn === 1 ? 'bg-blue-600/30 ring-1 ring-blue-400' : ''}`}>
            <p className="text-[10px] font-bold text-blue-300">P1 Blue ({p1BagsLeft} bags)</p>
            <p className="text-lg font-black tabular-nums">{p1Score} / 21</p>
          </div>
          <div>
            <p className="text-[10px] text-slate-400 font-bold">
              {mode === 'practice' ? 'Practice' : `P${turn} Turn`}
            </p>
            <p className="text-base font-black text-amber-300 tabular-nums">{turnTimer}s</p>
          </div>
          <div className={`rounded-xl py-1 px-2 ${turn === 2 ? 'bg-rose-600/30 ring-1 ring-rose-400' : ''}`}>
            <p className="text-[10px] font-bold text-rose-300">
              {mode === 'practice' ? 'Target' : `P2 Red (${p2BagsLeft} bags)`}
            </p>
            <p className="text-lg font-black tabular-nums">{mode === 'practice' ? 'Hole=3' : `${p2Score} / 21`}</p>
          </div>
        </div>

        {/* Power Gauge & Callout */}
        <div className="flex items-center gap-2 px-1 text-xs">
          <span className="font-bold text-emerald-200 truncate flex-1">{callout}</span>
          <div className="w-24 h-2.5 rounded-full bg-slate-900 border border-slate-700 overflow-hidden shrink-0">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-all duration-75"
              style={{ width: `${powerPct}%` }}
            />
          </div>
          <span className="font-mono text-[11px] tabular-nums w-9 text-right">{powerPct}%</span>
        </div>
      </div>

      {/* Full-Screen Canvas Arena */}
      <main className="game-stage p-1 sm:p-2 relative">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="fit-360-560 rounded-2xl shadow-2xl border-2 border-emerald-700/70 touch-none"
        />

        {/* End-of-Frame Cancellation Summary */}
        {phase === 'frame_summary' && (
          <div className="absolute inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-amber-400/50 p-6 text-center space-y-4 shadow-2xl">
              <h2 className="text-xl font-black text-amber-300">Round Complete</h2>
              <p className="text-xs text-slate-200 leading-relaxed">{frameNote}</p>
              <button
                type="button"
                onClick={() => startNewFrame(turn === 1 ? 2 : 1, mode)}
                className="w-full min-h-[44px] rounded-xl bg-emerald-500 text-slate-950 font-black text-sm"
              >
                Next Round
              </button>
            </div>
          </div>
        )}

        {/* Pause Modal */}
        {phase === 'paused' && (
          <div className="absolute inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-slate-700 p-6 text-center space-y-4">
              <h2 className="text-xl font-black">Game Paused</h2>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setPhase('playing')}
                  className="min-h-[44px] rounded-xl bg-emerald-500 text-slate-950 font-black text-sm"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={() => resetGame(mode)}
                  className="min-h-[44px] rounded-xl bg-slate-800 text-white font-bold text-sm"
                >
                  Restart
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="min-h-[44px] rounded-xl bg-slate-800 text-slate-300 font-bold text-sm"
                >
                  Main Menu
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Winner Screen */}
        {!isOnline && phase === 'ended' && (
          <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border-2 border-amber-400/60 p-6 text-center space-y-4 shadow-2xl">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
                <Trophy className="w-8 h-8 text-amber-300 animate-bounce" />
              </div>
              <h2 className="text-2xl font-black">Player {winner} Wins!</h2>
              <p className="text-xs text-slate-300">{frameNote}</p>
              <p className="text-sm font-extrabold tabular-nums">
                Final Score: {p1Score} — {p2Score}
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => resetGame(mode)}
                  className="min-h-[44px] rounded-xl bg-emerald-500 text-slate-950 font-black text-sm"
                >
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="min-h-[44px] rounded-xl bg-slate-800 text-white font-bold text-sm"
                >
                  Main Menu
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
