import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Cpu, Pause, Play, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { soundEngine } from '../utils/sound';
import { OnlineMultiplayerProps } from '../types/game';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface AirHockeyGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const W = 350;
const H = 560;
const WALL = 12;
const GOAL_HALF = 62;
const MALLET_R = 26;
const PUCK_R = 16;
const WIN_GOALS = 3;

export const AirHockeyGame: React.FC<AirHockeyGameProps> = ({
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
  const [mode, setMode] = useState<'2p' | 'bot'>(isOnline ? '2p' : '2p');
  const [botDiff, setBotDiff] = useState<'easy' | 'normal' | 'hard'>('normal');
  const [phase, setPhase] = useState<'countdown' | 'playing' | 'paused' | 'ended'>(isOnline ? 'playing' : 'countdown');
  const [countdown, setCountdown] = useState<'3' | '2' | '1' | 'GO!'>('3');
  const [p1Goals, setP1Goals] = useState(0); // Bottom Red
  const [p2Goals, setP2Goals] = useState(0); // Top Blue
  const [winner, setWinner] = useState<1 | 2 | null>(null);

  const simRef = useRef({
    p1: { x: W / 2, y: H - 90, vx: 0, vy: 0 },
    p2: { x: W / 2, y: 90, vx: 0, vy: 0 },
    puck: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
    sparks: [] as { x: number; y: number; vx: number; vy: number; life: number }[],
    pauseFrames: 0,
  });

  const pointersRef = useRef<Map<number, 1 | 2>>(new Map());
  const goalsRef = useRef({ p1: 0, p2: 0 });
  const phaseRef = useRef(phase);
  const modeRef = useRef(mode);
  const diffRef = useRef(botDiff);
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);

  phaseRef.current = phase;
  modeRef.current = mode;
  diffRef.current = botDiff;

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
        const dur = Math.max(5, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(outcome, p1s * 70 + (outcome === 'win' ? 100 : 20), dur);
      }
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  useEffect(() => {
    if (!isOnline || !online.room) return;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && !online.room.statePayload?.px) {
      goalsRef.current = { p1: 0, p2: 0 };
      reportedRef.current = false;
      startMsRef.current = Date.now();
      pointersRef.current.clear();
      setP1Goals(0);
      setP2Goals(0);
      setWinner(null);
      simRef.current = {
        p1: { x: W / 2, y: H - 90, vx: 0, vy: 0 },
        p2: { x: W / 2, y: 90, vx: 0, vy: 0 },
        puck: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
        sparks: [],
        pauseFrames: 20,
      };
    }
  }, [isOnline, online.room?.roomId]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    setMode('2p');
    const payload = (online.room.statePayload || {}) as {
      p1x?: number;
      p1y?: number;
      px?: number;
      py?: number;
      pvx?: number;
      pvy?: number;
    };
    const guest = (online.room.guestState || {}) as { x?: number; y?: number; vx?: number; vy?: number };
    if (online.isHost) {
      if (typeof guest.x === 'number' && typeof guest.y === 'number') {
        simRef.current.p2.x = guest.x;
        simRef.current.p2.y = guest.y;
        simRef.current.p2.vx = guest.vx || 0;
        simRef.current.p2.vy = guest.vy || 0;
      }
    } else {
      if (typeof payload.p1x === 'number' && typeof payload.p1y === 'number') {
        simRef.current.p1.x = payload.p1x;
        simRef.current.p1.y = payload.p1y;
      }
      if (typeof payload.px === 'number' && typeof payload.py === 'number') {
        simRef.current.puck.x = payload.px;
        simRef.current.puck.y = payload.py;
        simRef.current.puck.vx = payload.pvx || 0;
        simRef.current.puck.vy = payload.pvy || 0;
      }
      goalsRef.current = { p1: online.room.p1Score, p2: online.room.p2Score };
      setP1Goals(online.room.p1Score);
      setP2Goals(online.room.p2Score);
    }
    if (online.room.status === 'finished' || online.room.status === 'abandoned') {
      setPhase('ended');
    } else {
      setPhase('playing');
    }
  }, [isOnline, online.isHost, online.room]);

  const resetRoundPositions = useCallback((serveTo: 1 | 2) => {
    const s = simRef.current;
    s.p1 = { x: W / 2, y: H - 90, vx: 0, vy: 0 };
    s.p2 = { x: W / 2, y: 90, vx: 0, vy: 0 };
    s.puck = { x: W / 2, y: serveTo === 1 ? H / 2 + 34 : H / 2 - 34, vx: 0, vy: 0 };
    s.pauseFrames = 26;
  }, []);

  const resetMatch = useCallback(
    (nextMode: '2p' | 'bot') => {
      goalsRef.current = { p1: 0, p2: 0 };
      reportedRef.current = false;
      startMsRef.current = Date.now();
      pointersRef.current.clear();
      setMode(nextMode);
      setP1Goals(0);
      setP2Goals(0);
      setWinner(null);
      resetRoundPositions(1);
      setCountdown('3');
      setPhase('countdown');
    },
    [resetRoundPositions]
  );

  useEffect(() => {
    if (isOnline || phase !== 'countdown') return;
    soundEngine.playCountdownTick(false);
    const t1 = window.setTimeout(() => {
      setCountdown('2');
      soundEngine.playCountdownTick(false);
    }, 550);
    const t2 = window.setTimeout(() => {
      setCountdown('1');
      soundEngine.playCountdownTick(false);
    }, 1100);
    const t3 = window.setTimeout(() => {
      setCountdown('GO!');
      soundEngine.playCountdownTick(true);
    }, 1650);
    const t4 = window.setTimeout(() => {
      startMsRef.current = Date.now();
      setPhase('playing');
    }, 2050);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [isOnline, phase]);

  useEffect(() => {
    let raf = 0;

    const addSparks = (x: number, y: number) => {
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 1.5 + Math.random() * 3.5;
        simRef.current.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 14 });
      }
    };

    const scoreGoal = (scorer: 1 | 2) => {
      if (scorer === 1) goalsRef.current.p1++;
      else goalsRef.current.p2++;
      const { p1, p2 } = goalsRef.current;
      setP1Goals(p1);
      setP2Goals(p2);
      soundEngine.playPocket();

      if (p1 >= WIN_GOALS || p2 >= WIN_GOALS) {
        const winP: 1 | 2 = p1 >= WIN_GOALS ? 1 : 2;
        setWinner(winP);
        setPhase('ended');
        const onl = onlineRef.current;
        if (isOnline && onl.room) {
          onl.pushHostRealtimeState({
            statePayload: {
              p1x: Math.round(simRef.current.p1.x),
              p1y: Math.round(simRef.current.p1.y),
              px: Math.round(simRef.current.puck.x),
              py: Math.round(simRef.current.puck.y),
              pvx: 0,
              pvy: 0,
            },
            p1Score: p1,
            p2Score: p2,
            status: 'finished',
            winnerUid: winP === 1 ? onl.room.hostUid : onl.room.guestUid,
            force: true,
          });
          return;
        }
        if (!reportedRef.current) {
          reportedRef.current = true;
          soundEngine.playVictory();
          const dur = Math.max(5, Math.round((Date.now() - startMsRef.current) / 1000));
          onMatchFinish(winP === 1 ? 'win' : 'loss', p1 * 70 + (winP === 1 ? 100 : 20), dur);
        }
        return;
      }

      resetRoundPositions(scorer === 1 ? 2 : 1);
      if (isOnline && onlineRef.current.room) {
        onlineRef.current.pushHostRealtimeState({
          statePayload: {
            p1x: Math.round(simRef.current.p1.x),
            p1y: Math.round(simRef.current.p1.y),
            px: Math.round(simRef.current.puck.x),
            py: Math.round(simRef.current.puck.y),
            pvx: 0,
            pvy: 0,
          },
          p1Score: p1,
          p2Score: p2,
          status: 'playing',
          force: true,
        });
      }
    };

    const step = () => {
      const s = simRef.current;

      // Update sparks
      s.sparks = s.sparks.filter((sp) => {
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.life--;
        return sp.life > 0;
      });

      if (s.pauseFrames > 0) {
        s.pauseFrames--;
        return;
      }

      // Smart Bot AI for Top Blue Mallet
      if (modeRef.current === 'bot') {
        const speed = diffRef.current === 'easy' ? 3.2 : diffRef.current === 'normal' ? 4.9 : 6.8;
        const targetX = s.puck.y < H / 2 ? s.puck.x : W / 2 + Math.sin(Date.now() / 450) * 32;
        const targetY =
          s.puck.y < H / 2 && s.puck.y > 42
            ? Math.min(H / 2 - MALLET_R - 8, s.puck.y - 10)
            : 82;
        const dx = targetX - s.p2.x;
        const dy = targetY - s.p2.y;
        const d = Math.hypot(dx, dy) || 1;
        const move = Math.min(speed, d);
        s.p2.vx = (dx / d) * move;
        s.p2.vy = (dy / d) * move;
        s.p2.x = Math.max(WALL + MALLET_R, Math.min(W - WALL - MALLET_R, s.p2.x + s.p2.vx));
        s.p2.y = Math.max(WALL + MALLET_R, Math.min(H / 2 - MALLET_R, s.p2.y + s.p2.vy));
      }

      const SUB = 4;
      for (let i = 0; i < SUB; i++) {
        s.puck.x += s.puck.vx / SUB;
        s.puck.y += s.puck.vy / SUB;

        // Side Walls
        if (s.puck.x < WALL + PUCK_R) {
          s.puck.x = WALL + PUCK_R;
          s.puck.vx = Math.abs(s.puck.vx) * 0.88;
          soundEngine.playClack(0.5);
        } else if (s.puck.x > W - WALL - PUCK_R) {
          s.puck.x = W - WALL - PUCK_R;
          s.puck.vx = -Math.abs(s.puck.vx) * 0.88;
          soundEngine.playClack(0.5);
        }

        // Top / Bottom Goals or Walls
        const inGoalGap = Math.abs(s.puck.x - W / 2) < GOAL_HALF - PUCK_R * 0.25;
        if (s.puck.y < WALL + PUCK_R) {
          if (inGoalGap) {
            if (s.puck.y < 0) {
              scoreGoal(1); // Bottom Red scores in Top Blue goal!
              return;
            }
          } else {
            s.puck.y = WALL + PUCK_R;
            s.puck.vy = Math.abs(s.puck.vy) * 0.88;
            soundEngine.playClack(0.5);
          }
        } else if (s.puck.y > H - WALL - PUCK_R) {
          if (inGoalGap) {
            if (s.puck.y > H) {
              scoreGoal(2); // Top Blue scores in Bottom Red goal!
              return;
            }
          } else {
            s.puck.y = H - WALL - PUCK_R;
            s.puck.vy = -Math.abs(s.puck.vy) * 0.88;
            soundEngine.playClack(0.5);
          }
        }

        // Mallet-Puck Collisions
        for (const mallet of [s.p1, s.p2]) {
          const dx = s.puck.x - mallet.x;
          const dy = s.puck.y - mallet.y;
          const minD = MALLET_R + PUCK_R;
          const dSq = dx * dx + dy * dy;
          if (dSq < minD * minD) {
            const d = Math.sqrt(dSq) || 0.001;
            const nx = dx / d;
            const ny = dy / d;
            s.puck.x = mallet.x + nx * (minD + 0.5);
            s.puck.y = mallet.y + ny * (minD + 0.5);
            const rvx = s.puck.vx - mallet.vx;
            const rvy = s.puck.vy - mallet.vy;
            const vn = rvx * nx + rvy * ny;
            if (vn < 0) {
              s.puck.vx -= 1.85 * vn * nx;
              s.puck.vy -= 1.85 * vn * ny;
            } else {
              s.puck.vx += nx * 4 + mallet.vx * 0.6;
              s.puck.vy += ny * 4 + mallet.vy * 0.6;
            }
            const sp = Math.hypot(s.puck.vx, s.puck.vy);
            if (sp > 16) {
              s.puck.vx = (s.puck.vx / sp) * 16;
              s.puck.vy = (s.puck.vy / sp) * 16;
            }
            addSparks(s.puck.x - nx * PUCK_R, s.puck.y - ny * PUCK_R);
            soundEngine.playRacketHit();
          }
        }
      }

      // Ice friction
      s.puck.vx *= 0.992;
      s.puck.vy *= 0.992;
      s.p1.vx *= 0.7;
      s.p1.vy *= 0.7;
      s.p2.vx *= 0.7;
      s.p2.vy *= 0.7;

      if (isOnline && onlineRef.current.room && onlineRef.current.isHost) {
        onlineRef.current.pushHostRealtimeState({
          statePayload: {
            p1x: Math.round(s.p1.x),
            p1y: Math.round(s.p1.y),
            px: Math.round(s.puck.x),
            py: Math.round(s.puck.y),
            pvx: Math.round(s.puck.vx * 10) / 10,
            pvy: Math.round(s.puck.vy * 10) / 10,
          },
          p1Score: goalsRef.current.p1,
          p2Score: goalsRef.current.p2,
          status: 'playing',
        });
      }
    };

    const draw = () => {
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

      // Outer Rink Frame (Top Blue, Bottom Red matching VID-20261210-WA0109)
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#2563EB';
      ctx.fillRect(0, 0, W, H / 2);
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(0, H / 2, W, H / 2);

      // Crisp White Ice Rink Surface
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.roundRect(WALL, WALL, W - WALL * 2, H - WALL * 2, 18);
      ctx.fill();

      // Center Line & Center Circle
      ctx.strokeStyle = '#EC4899';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(WALL, H / 2);
      ctx.lineTo(W - WALL, H / 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(236, 72, 153, 0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 52, 0, Math.PI * 2);
      ctx.stroke();

      // Top & Bottom Goal Slots
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(W / 2 - GOAL_HALF, 0, GOAL_HALF * 2, WALL + 6);
      ctx.fillRect(W / 2 - GOAL_HALF, H - WALL - 6, GOAL_HALF * 2, WALL + 6);

      ctx.strokeStyle = '#60A5FA';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(W / 2, WALL, GOAL_HALF, 0, Math.PI);
      ctx.stroke();

      ctx.strokeStyle = '#F87171';
      ctx.beginPath();
      ctx.arc(W / 2, H - WALL, GOAL_HALF, Math.PI, Math.PI * 2);
      ctx.stroke();

      const s = simRef.current;

      // Sparks
      for (const sp of s.sparks) {
        ctx.fillStyle = `rgba(15, 23, 42, ${sp.life / 14})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw Puck
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.arc(s.puck.x + 2, s.puck.y + 3, PUCK_R, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(s.puck.x, s.puck.y, PUCK_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Draw Mallets (Blue Top, Red Bottom)
      const drawMallet = (x: number, y: number, color: string, ring: string) => {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.arc(x + 2, y + 4, MALLET_R, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = color;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, MALLET_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = ring;
        ctx.beginPath();
        ctx.arc(x, y, MALLET_R * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      };

      drawMallet(s.p2.x, s.p2.y, '#3B82F6', '#93C5FD');
      drawMallet(s.p1.x, s.p1.y, '#EF4444', '#FCA5A5');

      ctx.restore();
    };

    const tick = () => {
      const onl = onlineRef.current;
      if (phaseRef.current === 'playing' && (!isOnline || (onl.canPlay && onl.isHost))) {
        step();
      } else if (isOnline && !onl.isHost && onl.canPlay && phaseRef.current === 'playing') {
        const s = simRef.current;
        s.puck.x = Math.max(WALL + PUCK_R, Math.min(W - WALL - PUCK_R, s.puck.x + s.puck.vx * 0.45));
        s.puck.y = Math.max(WALL + PUCK_R, Math.min(H - WALL - PUCK_R, s.puck.y + s.puck.vy * 0.45));
      }
      draw();
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isOnline, onMatchFinish, resetRoundPositions]);

  const toCanvasPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * W,
      y: ((e.clientY - r.top) / r.height) * H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phase !== 'playing') return;
    if (isOnline && !online.canPlay) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (isOnline) {
      pointersRef.current.set(e.pointerId, online.isHost ? 1 : 2);
      return;
    }
    const pt = toCanvasPt(e);
    const side: 1 | 2 = pt.y >= H / 2 ? 1 : 2;
    if (side === 2 && mode === 'bot') return;
    pointersRef.current.set(e.pointerId, side);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const side = pointersRef.current.get(e.pointerId);
    if (!side || phase !== 'playing') return;
    const pt = toCanvasPt(e);
    const mallet = side === 1 ? simRef.current.p1 : simRef.current.p2;
    const minX = WALL + MALLET_R;
    const maxX = W - WALL - MALLET_R;
    const minY = side === 1 ? H / 2 + MALLET_R : WALL + MALLET_R;
    const maxY = side === 1 ? H - WALL - MALLET_R : H / 2 - MALLET_R;

    const nx = Math.max(minX, Math.min(maxX, pt.x));
    const ny = Math.max(minY, Math.min(maxY, pt.y));
    mallet.vx = Math.max(-14, Math.min(14, nx - mallet.x));
    mallet.vy = Math.max(-14, Math.min(14, ny - mallet.y));
    mallet.x = nx;
    mallet.y = ny;

    if (isOnline && !online.isHost && side === 2) {
      online.pushGuestRealtimeState({
        x: Math.round(nx),
        y: Math.round(ny),
        vx: Math.round(mallet.vx * 10) / 10,
        vy: Math.round(mallet.vy * 10) / 10,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
  };

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-slate-950 text-white select-none">
      <header className="px-3 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (isOnline) void online.forfeitMatch();
            onBack();
          }}
          className="min-h-[38px] px-2.5 rounded-xl bg-slate-800 text-xs font-bold flex items-center gap-1"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{isOnline ? 'Exit' : 'Menu'}</span>
        </button>

        {isOnline ? (
          <span className="px-3 py-1 rounded-xl bg-sky-500/20 border border-sky-400/40 text-[11px] font-black text-sky-300">
            Online Hockey · {online.isHost ? 'Bottom Red' : 'Top Blue'}
          </span>
        ) : (
          <div className="flex items-center bg-slate-950 rounded-xl p-0.5 border border-slate-800">
            <button
              type="button"
              onClick={() => resetMatch('2p')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 ${
                mode === '2p' ? 'bg-blue-600 text-white' : 'text-slate-400'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>2P</span>
            </button>
            <button
              type="button"
              onClick={() => resetMatch('bot')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 ${
                mode === 'bot' ? 'bg-blue-600 text-white' : 'text-slate-400'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>vs Bot</span>
            </button>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          {!isOnline && onOpenFriends && (
            <button
              type="button"
              onClick={onOpenFriends}
              className="min-h-[38px] px-2.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs flex items-center gap-1"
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
                className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-800 flex items-center justify-center"
                aria-label="Pause or Resume"
              >
                {phase === 'paused' ? <Play className="w-4 h-4 text-emerald-400" /> : <Pause className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => resetMatch(mode)}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-800 flex items-center justify-center"
                aria-label="Restart"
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

      <div className="w-full px-3 sm:px-6 pt-1.5 flex items-center justify-between text-xs font-black shrink-0">
        <span className="text-sky-400">{mode === 'bot' ? 'Bot' : 'P2'} Blue: {p2Goals}/{WIN_GOALS}</span>
        {mode === 'bot' && (
          <div className="flex items-center gap-1">
            {(['easy', 'normal', 'hard'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setBotDiff(d)}
                className={`px-2 py-0.5 rounded text-[10px] uppercase ${
                  botDiff === d ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        )}
        <span className="text-rose-400">P1 Red: {p1Goals}/{WIN_GOALS}</span>
      </div>

      <main className="game-stage p-1 sm:p-2 relative">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="fit-350-560 rounded-2xl shadow-2xl touch-none"
        />

        {phase === 'countdown' && (
          <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px] flex flex-col items-center justify-center pointer-events-none">
            <span className="text-6xl font-black text-amber-300 animate-bounce">{countdown}</span>
          </div>
        )}

        {phase === 'paused' && (
          <div className="absolute inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-slate-700 p-6 text-center space-y-4">
              <h2 className="text-xl font-black">Match Paused</h2>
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
                  onClick={() => resetMatch(mode)}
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

        {!isOnline && phase === 'ended' && (
          <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border-2 border-amber-400/60 p-6 text-center space-y-4 shadow-2xl">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
                <Trophy className="w-8 h-8 text-amber-300 animate-bounce" />
              </div>
              <h2 className="text-2xl font-black">
                {winner === 1 ? 'Player 1 Wins!' : mode === 'bot' ? 'Bot Wins!' : 'Player 2 Wins!'}
              </h2>
              <p className="text-sm font-bold text-slate-300 tabular-nums">
                Score: {p1Goals} — {p2Goals}
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => resetMatch(mode)}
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
