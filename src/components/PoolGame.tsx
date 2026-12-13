import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { soundEngine } from '../utils/sound';
import { OnlineMultiplayerProps } from '../types/game';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface PoolGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

interface PoolBall {
  id: number; // 0 cue, 1-7 solid, 8 eight, 9-15 stripe
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  stripe: boolean;
  sunk: boolean;
}

const W = 320;
const H = 520;
const RAIL = 20;
const BALL_R = 9;
const POCKET_R = 16;

const POCKETS = [
  { x: RAIL + 2, y: RAIL + 2 },
  { x: W - RAIL - 2, y: RAIL + 2 },
  { x: RAIL - 2, y: H / 2 },
  { x: W - RAIL + 2, y: H / 2 },
  { x: RAIL + 2, y: H - RAIL - 2 },
  { x: W - RAIL - 2, y: H - RAIL - 2 },
];

const BALL_COLORS: Record<number, string> = {
  0: '#FFFFFF',
  1: '#FACC15',
  2: '#2563EB',
  3: '#EF4444',
  4: '#7C3AED',
  5: '#F97316',
  6: '#16A34A',
  7: '#991B1B',
  8: '#0F172A',
  9: '#FACC15',
  10: '#2563EB',
  11: '#EF4444',
  12: '#7C3AED',
  13: '#F97316',
  14: '#16A34A',
  15: '#991B1B',
};

function createRack(): PoolBall[] {
  const balls: PoolBall[] = [
    { id: 0, x: W / 2, y: H - 115, vx: 0, vy: 0, color: '#FFFFFF', stripe: false, sunk: false },
  ];
  const order = [1, 9, 2, 10, 8, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15];
  let idx = 0;
  const startY = 148;
  const dx = BALL_R * 2.05;
  const dy = BALL_R * 1.82;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col <= row; col++) {
      const id = order[idx++];
      const x = W / 2 + (col - row / 2) * dx;
      const y = startY - row * dy;
      balls.push({
        id,
        x,
        y,
        vx: 0,
        vy: 0,
        color: BALL_COLORS[id],
        stripe: id >= 9,
        sunk: false,
      });
    }
  }
  return balls;
}

export const PoolGame: React.FC<PoolGameProps> = ({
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
  const [mode, setMode] = useState<'ai' | '2p'>('ai');
  const [turn, setTurn] = useState<1 | 2>(1);
  const [p1Group, setP1Group] = useState<'solid' | 'stripe' | null>(null);
  const [winner, setWinner] = useState<1 | 2 | null>(null);
  const [status, setStatus] = useState('Pull back from Cue Ball to shoot');

  const ballsRef = useRef<PoolBall[]>(createRack());
  const movingRef = useRef(false);
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
  const sunkThisTurnRef = useRef<number[]>([]);
  const turnRef = useRef<1 | 2>(1);
  const p1GroupRef = useRef<'solid' | 'stripe' | null>(null);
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
        onMatchFinish(outcome, p1s * 35 + (outcome === 'win' ? 100 : 20), dur);
      }
    },
  });

  const onlineRef = useRef(online);
  onlineRef.current = online;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const remoteAimRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  useEffect(() => {
    turnRef.current = turn;
  }, [turn]);
  useEffect(() => {
    p1GroupRef.current = p1Group;
  }, [p1Group]);

  useEffect(() => {
    if (!isOnline || !online.room || movingRef.current) return;
    setMode('2p');
    const payload = (online.room.statePayload || {}) as {
      balls?: Array<{ id: number; x: number; y: number; s: number }>;
      liveBalls?: Array<{ id: number; x: number; y: number; s: number }>;
      liveAim?: { active: boolean; x: number; y: number };
      p1Group?: 'solid' | 'stripe' | null;
      status?: string;
    };
    const guestSt = (online.room.guestState || {}) as {
      liveBalls?: Array<{ id: number; x: number; y: number; s: number }>;
      liveAim?: { active: boolean; x: number; y: number };
    };
    const activeBalls = !online.isMyTurn
      ? (!online.isHost ? payload.liveBalls || payload.balls : guestSt.liveBalls || payload.balls)
      : payload.balls;
    if (!online.isMyTurn) {
      remoteAimRef.current = (!online.isHost ? payload.liveAim : guestSt.liveAim) || { active: false, x: 0, y: 0 };
    } else {
      remoteAimRef.current.active = false;
    }

    if (Array.isArray(activeBalls) && activeBalls.length > 0) {
      const byId = new Map(activeBalls.map((b) => [b.id, b]));
      ballsRef.current = createRack().map((b) => {
        const net = byId.get(b.id);
        return net ? { ...b, x: net.x, y: net.y, sunk: Boolean(net.s), vx: 0, vy: 0 } : b;
      });
    } else if (online.room.turnNumber === 0) {
      ballsRef.current = createRack();
    }
    setP1Group(payload.p1Group || null);
    setTurn(online.room.currentTurnUid === online.room.hostUid ? 1 : 2);
    if (payload.status) setStatus(payload.status);
    if (online.room.status === 'finished' || online.room.status === 'abandoned') {
      const w = online.room.winnerUid === online.room.hostUid ? 1 : 2;
      setWinner(w);
    } else {
      setWinner(null);
    }
  }, [isOnline, online.room, online.isHost, online.isMyTurn]);

  const resetGame = useCallback((nextMode: 'ai' | '2p' = mode) => {
    setMode(nextMode);
    ballsRef.current = createRack();
    movingRef.current = false;
    dragRef.current = { active: false, x: 0, y: 0 };
    sunkThisTurnRef.current = [];
    setTurn(1);
    setP1Group(null);
    setWinner(null);
    setStatus('Pull back from Cue Ball to break!');
    startMsRef.current = Date.now();
    reportedRef.current = false;
  }, [mode]);

  const finishMatch = useCallback(
    (w: 1 | 2) => {
      setWinner(w);
      if (w === 1 || mode === '2p') soundEngine.playVictory();
      else soundEngine.playError();
      if (!reportedRef.current) {
        reportedRef.current = true;
        const dur = Math.max(10, Math.round((Date.now() - startMsRef.current) / 1000));
        const sunkCount = ballsRef.current.filter((b) => b.id !== 0 && b.sunk).length;
        onMatchFinish(w === 1 ? 'win' : mode === '2p' ? 'win' : 'loss', sunkCount * 35 + (w === 1 ? 100 : 20), dur);
      }
    },
    [mode, onMatchFinish]
  );

  // Physics loop
  useEffect(() => {
    let raf = 0;
    const step = () => {
      const balls = ballsRef.current;
      let anyMoving = false;

      if (movingRef.current) {
        for (const b of balls) {
          if (b.sunk) continue;
          b.x += b.vx;
          b.y += b.vy;
          b.vx *= 0.985;
          b.vy *= 0.985;
          if (Math.hypot(b.vx, b.vy) < 0.08) {
            b.vx = 0;
            b.vy = 0;
          } else {
            anyMoving = true;
          }

          if (b.x - BALL_R < RAIL) {
            b.x = RAIL + BALL_R;
            b.vx = Math.abs(b.vx) * 0.85;
            soundEngine.playClack(0.3);
          } else if (b.x + BALL_R > W - RAIL) {
            b.x = W - RAIL - BALL_R;
            b.vx = -Math.abs(b.vx) * 0.85;
            soundEngine.playClack(0.3);
          }
          if (b.y - BALL_R < RAIL) {
            b.y = RAIL + BALL_R;
            b.vy = Math.abs(b.vy) * 0.85;
            soundEngine.playClack(0.3);
          } else if (b.y + BALL_R > H - RAIL) {
            b.y = H - RAIL - BALL_R;
            b.vy = -Math.abs(b.vy) * 0.85;
            soundEngine.playClack(0.3);
          }
        }

        // Ball-Ball collisions
        for (let i = 0; i < balls.length; i++) {
          const a = balls[i];
          if (a.sunk) continue;
          for (let j = i + 1; j < balls.length; j++) {
            const b = balls[j];
            if (b.sunk) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            const minD = BALL_R * 2;
            if (dist > 0 && dist < minD) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = (minD - dist) * 0.5;
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;

              const dvx = a.vx - b.vx;
              const dvy = a.vy - b.vy;
              const dot = dvx * nx + dvy * ny;
              if (dot > 0) {
                a.vx -= dot * nx * 0.96;
                a.vy -= dot * ny * 0.96;
                b.vx += dot * nx * 0.96;
                b.vy += dot * ny * 0.96;
                soundEngine.playClack(Math.min(1, dot / 6));
              }
            }
          }
        }

        // Check pockets
        for (const b of balls) {
          if (b.sunk) continue;
          for (const p of POCKETS) {
            if (Math.hypot(b.x - p.x, b.y - p.y) < POCKET_R) {
              b.sunk = true;
              b.vx = 0;
              b.vy = 0;
              sunkThisTurnRef.current.push(b.id);
              soundEngine.playPocket();
              break;
            }
          }
        }

        if (anyMoving) {
          if (isOnline && onlineRef.current.isMyTurn) {
            const liveBalls = balls.map((b) => ({
              id: b.id,
              x: Math.round(b.x * 10) / 10,
              y: Math.round(b.y * 10) / 10,
              s: b.sunk ? 1 : 0,
            }));
            if (onlineRef.current.isHost) {
              const prevP = (onlineRef.current.room?.statePayload || {}) as Record<string, unknown>;
              onlineRef.current.pushHostRealtimeState({
                statePayload: { ...prevP, liveBalls, liveAim: { active: false, x: 0, y: 0 } },
                p1Score: onlineRef.current.room?.p1Score || 0,
                p2Score: onlineRef.current.room?.p2Score || 0,
              });
            } else {
              onlineRef.current.pushGuestRealtimeState({ liveBalls, liveAim: { active: false, x: 0, y: 0 } });
            }
          }
        } else {
          movingRef.current = false;
          const sunk = sunkThisTurnRef.current;
          sunkThisTurnRef.current = [];
          const curTurn = turnRef.current;
          const curMode = modeRef.current;
          const cue = balls[0];
          const scratch = sunk.includes(0);
          if (scratch) {
            cue.sunk = false;
            cue.x = W / 2;
            cue.y = H - 115;
            cue.vx = 0;
            cue.vy = 0;
          }

          let nextWin: 1 | 2 | null = null;
          let nextGroup = p1GroupRef.current;
          let nextTurn: 1 | 2 = curTurn;
          let nextStatus = '';

          if (sunk.includes(8)) {
            const myGroup = curTurn === 1 ? p1GroupRef.current : p1GroupRef.current === 'solid' ? 'stripe' : p1GroupRef.current === 'stripe' ? 'solid' : null;
            const remainingOwn = myGroup
              ? balls.filter((b) => !b.sunk && b.id !== 0 && b.id !== 8 && (myGroup === 'solid' ? b.id < 8 : b.id > 8)).length
              : 1;
            nextWin = !scratch && remainingOwn === 0 ? curTurn : (curTurn === 1 ? 2 : 1);
            nextStatus = nextWin === 1 ? 'Player 1 sinks the 8-ball!' : 'Player 2 sinks the 8-ball!';
          } else {
            const nonCue = sunk.filter((id) => id !== 0 && id !== 8);
            if (!nextGroup && nonCue.length > 0 && !scratch) {
              const firstIsSolid = nonCue[0] < 8;
              nextGroup = curTurn === 1 ? (firstIsSolid ? 'solid' : 'stripe') : firstIsSolid ? 'stripe' : 'solid';
              setP1Group(nextGroup);
            }
            const keepTurn = nonCue.length > 0 && !scratch;
            nextTurn = keepTurn ? curTurn : curTurn === 1 ? 2 : 1;
            nextStatus = scratch
              ? `Scratch! ${nextTurn === 1 ? 'Player 1' : curMode === 'ai' ? 'AI' : 'Player 2'}'s turn`
              : keepTurn
                ? `Pocketed! Shoot again`
                : `${nextTurn === 1 ? 'Player 1' : curMode === 'ai' ? 'AI' : 'Player 2'}'s turn`;
            setTurn(nextTurn);
          }
          setStatus(nextStatus);

          const ol = onlineRef.current;
          if (isOnline && ol.room && ol.isMyTurn) {
            const p1SunkCount = balls.filter((b) => b.sunk && b.id !== 0 && b.id !== 8 && (nextGroup === 'stripe' ? b.id > 8 : b.id < 8)).length;
            const p2SunkCount = balls.filter((b) => b.sunk && b.id !== 0 && b.id !== 8 && (nextGroup === 'stripe' ? b.id < 8 : b.id > 8)).length;
            const settledBalls = balls.map((b) => ({ id: b.id, x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, s: b.sunk ? 1 : 0 }));
            ol.submitTurnMove({
              nextTurnUid: nextTurn === 1 ? ol.room.hostUid : ol.room.guestUid,
              p1Score: p1SunkCount,
              p2Score: p2SunkCount,
              status: nextWin ? 'finished' : 'playing',
              winnerUid: nextWin ? (nextWin === 1 ? ol.room.hostUid : ol.room.guestUid) : '',
              statePayload: {
                balls: settledBalls,
                liveBalls: settledBalls,
                liveAim: { active: false, x: 0, y: 0 },
                p1Group: nextGroup,
                status: nextStatus,
              },
            }).catch(() => {});
          } else if (nextWin) {
            finishMatch(nextWin);
          }
        }
      }

      // Draw Table
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#451A03';
          ctx.fillRect(0, 0, W, H);
          ctx.fillStyle = '#15803D';
          ctx.fillRect(RAIL, RAIL, W - RAIL * 2, H - RAIL * 2);
          ctx.strokeStyle = 'rgba(255,255,255,0.18)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(RAIL, H - 115);
          ctx.lineTo(W - RAIL, H - 115);
          ctx.stroke();

          for (const p of POCKETS) {
            ctx.fillStyle = '#090D16';
            ctx.beginPath();
            ctx.arc(p.x, p.y, POCKET_R, 0, Math.PI * 2);
            ctx.fill();
          }

          for (const b of balls) {
            if (b.sunk) continue;
            ctx.fillStyle = b.stripe ? '#FFFFFF' : b.color;
            ctx.beginPath();
            ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
            ctx.fill();
            if (b.stripe) {
              ctx.fillStyle = b.color;
              ctx.fillRect(b.x - BALL_R * 0.78, b.y - 3.5, BALL_R * 1.56, 7);
            }
            ctx.strokeStyle = 'rgba(0,0,0,0.45)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }

          const cue = balls[0];
          const activeAim =
            dragRef.current.active && !movingRef.current
              ? dragRef.current
              : isOnline && !onlineRef.current.isMyTurn && remoteAimRef.current.active
                ? remoteAimRef.current
                : null;
          if (activeAim && !cue.sunk) {
            const dx = cue.x - activeAim.x;
            const dy = cue.y - activeAim.y;
            const len = Math.min(110, Math.hypot(dx, dy));
            if (len > 6) {
              const ang = Math.atan2(dy, dx);
              ctx.strokeStyle = 'rgba(255,255,255,0.6)';
              ctx.setLineDash([5, 5]);
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(cue.x, cue.y);
              ctx.lineTo(cue.x + Math.cos(ang) * 160, cue.y + Math.sin(ang) * 160);
              ctx.stroke();
              ctx.setLineDash([]);

              // Cue stick behind cue ball
              ctx.strokeStyle = '#F59E0B';
              ctx.lineWidth = 5;
              ctx.beginPath();
              ctx.moveTo(cue.x - Math.cos(ang) * (14 + len * 0.4), cue.y - Math.sin(ang) * (14 + len * 0.4));
              ctx.lineTo(cue.x - Math.cos(ang) * (95 + len * 0.4), cue.y - Math.sin(ang) * (95 + len * 0.4));
              ctx.stroke();
            }
          }
        }
      }

      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [finishMatch, isOnline]);

  // AI Shot
  useEffect(() => {
    if (isOnline || mode !== 'ai' || turn !== 2 || winner || movingRef.current) return;
    const t = window.setTimeout(() => {
      if (movingRef.current || winner) return;
      const balls = ballsRef.current;
      const cue = balls[0];
      const targets = balls.filter((b) => !b.sunk && b.id !== 0);
      if (targets.length === 0) return;
      const aiGroup = p1Group === 'solid' ? 'stripe' : p1Group === 'stripe' ? 'solid' : null;
      const preferred = aiGroup
        ? targets.filter((b) => (aiGroup === 'solid' ? b.id < 8 : b.id > 8))
        : targets.filter((b) => b.id !== 8);
      const pickList = preferred.length > 0 ? preferred : targets;
      const target = pickList[Math.floor(Math.random() * pickList.length)];
      const ang = Math.atan2(target.y - cue.y, target.x - cue.x) + (Math.random() - 0.5) * 0.14;
      const power = 10 + Math.random() * 4;
      cue.vx = Math.cos(ang) * power;
      cue.vy = Math.sin(ang) * power;
      movingRef.current = true;
      soundEngine.playClack(0.9);
    }, 800);
    return () => clearTimeout(t);
  }, [mode, p1Group, turn, winner]);

  const toCanvasCoords = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (winner || movingRef.current) return;
    if (isOnline) {
      if (!online.canPlay || !online.isMyTurn) return;
    } else if (mode === 'ai' && turn === 2) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { active: true, ...toCanvasCoords(e) };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    const pt = toCanvasCoords(e);
    dragRef.current.x = pt.x;
    dragRef.current.y = pt.y;
    if (isOnline && onlineRef.current.isMyTurn) {
      const liveAim = { active: true, x: Math.round(pt.x), y: Math.round(pt.y) };
      if (onlineRef.current.isHost) {
        const prevP = (onlineRef.current.room?.statePayload || {}) as Record<string, unknown>;
        onlineRef.current.pushHostRealtimeState({
          statePayload: { ...prevP, liveAim },
          p1Score: onlineRef.current.room?.p1Score || 0,
          p2Score: onlineRef.current.room?.p2Score || 0,
        });
      } else {
        onlineRef.current.pushGuestRealtimeState({ liveAim });
      }
    }
  };

  const onPointerUp = () => {
    if (!dragRef.current.active) return;
    const cue = ballsRef.current[0];
    const dx = cue.x - dragRef.current.x;
    const dy = cue.y - dragRef.current.y;
    dragRef.current.active = false;
    const dist = Math.hypot(dx, dy);
    if (dist > 10) {
      const power = Math.min(15, dist * 0.14);
      const ang = Math.atan2(dy, dx);
      cue.vx = Math.cos(ang) * power;
      cue.vy = Math.sin(ang) * power;
      movingRef.current = true;
      soundEngine.playClack(0.95);
    }
  };

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden bg-gradient-to-b from-[#064E3B] via-[#022C22] to-[#020617] text-white select-none">
      <header className="shrink-0 px-3 pt-2.5 pb-2 flex items-center justify-between gap-2 border-b border-white/10 bg-black/30">
        <button
          type="button"
          onClick={() => {
            if (isOnline) void online.forfeitMatch();
            onBack();
          }}
          className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-1.5 text-xs font-bold"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{isOnline ? 'Exit' : 'Back'}</span>
        </button>

        {isOnline ? (
          <span className="px-3 py-1 rounded-xl bg-sky-500/20 border border-sky-400/40 text-[11px] font-black text-sky-300">
            Online 8-Ball · {online.isMyTurn ? 'Your Shot' : `${online.opponentName}'s Shot`}
          </span>
        ) : (
          <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => resetGame('ai')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 ${
                mode === 'ai' ? 'bg-amber-400 text-slate-950' : 'text-white/70'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>1P AI</span>
            </button>
            <button
              type="button"
              onClick={() => resetGame('2p')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 ${
                mode === '2p' ? 'bg-sky-400 text-slate-950' : 'text-white/70'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>2P</span>
            </button>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          {!isOnline && onOpenFriends && (
            <button
              type="button"
              onClick={onOpenFriends}
              className="h-9 px-2.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs flex items-center gap-1"
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>Online</span>
            </button>
          )}
          {!isOnline && (
            <button
              type="button"
              onClick={() => resetGame(mode)}
              className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
              aria-label="Reset Rack"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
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

      <div className="shrink-0 px-4 py-1.5 flex items-center justify-between text-xs font-black max-w-sm mx-auto w-full">
        <span className={turn === 1 ? 'text-amber-300' : 'text-white/60'}>
          P1 {p1Group ? `(${p1Group.toUpperCase()})` : ''}
        </span>
        <span className="text-[11px] text-emerald-200">{status}</span>
        <span className={turn === 2 ? 'text-sky-300' : 'text-white/60'}>
          {mode === 'ai' ? 'AI' : 'P2'}{' '}
          {p1Group ? `(${p1Group === 'solid' ? 'STRIPE' : 'SOLID'})` : ''}
        </span>
      </div>

      <main className="flex-1 min-h-0 flex items-center justify-center p-2">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="h-full max-h-full aspect-[320/520] rounded-2xl border-4 border-amber-800 shadow-2xl touch-none"
        />
      </main>

      {!isOnline && winner && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#064E3B] border-2 border-emerald-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">
              {winner === 1 ? 'Player 1 Wins!' : mode === 'ai' ? 'AI Wins!' : 'Player 2 Wins!'}
            </h2>
            <p className="text-xs text-emerald-100/80">8-Ball Match Complete!</p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => resetGame(mode)}
                className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-sm"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={onBack}
                className="w-full min-h-[42px] rounded-xl bg-white/10 text-white font-bold text-sm"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
