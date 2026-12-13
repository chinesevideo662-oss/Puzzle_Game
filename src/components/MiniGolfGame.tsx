import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, Flag, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { soundEngine } from '../utils/sound';
import { OnlineMultiplayerProps } from '../types/game';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface MiniGolfGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

interface Wall { x: number; y: number; w: number; h: number }
interface Sand { x: number; y: number; r: number }
interface HoleSpec {
  par: number;
  start: { x: number; y: number };
  cup: { x: number; y: number };
  walls: Wall[];
  sand: Sand[];
}

const W = 320;
const H = 480;
const BALL_R = 8;
const CUP_R = 13;

const HOLES: HoleSpec[] = [
  {
    par: 2,
    start: { x: 160, y: 410 },
    cup: { x: 160, y: 78 },
    walls: [{ x: 110, y: 225, w: 100, h: 16 }],
    sand: [],
  },
  {
    par: 3,
    start: { x: 80, y: 410 },
    cup: { x: 240, y: 80 },
    walls: [
      { x: 145, y: 160, w: 18, h: 180 },
      { x: 163, y: 240, w: 75, h: 16 },
    ],
    sand: [{ x: 240, y: 165, r: 28 }],
  },
  {
    par: 3,
    start: { x: 160, y: 420 },
    cup: { x: 160, y: 75 },
    walls: [
      { x: 30, y: 290, w: 170, h: 16 },
      { x: 120, y: 175, w: 170, h: 16 },
    ],
    sand: [{ x: 85, y: 235, r: 26 }],
  },
  {
    par: 3,
    start: { x: 65, y: 415 },
    cup: { x: 65, y: 75 },
    walls: [
      { x: 120, y: 140, w: 16, h: 210 },
      { x: 20, y: 240, w: 100, h: 16 },
    ],
    sand: [{ x: 240, y: 245, r: 34 }],
  },
  {
    par: 4,
    start: { x: 245, y: 415 },
    cup: { x: 75, y: 75 },
    walls: [
      { x: 160, y: 290, w: 140, h: 16 },
      { x: 20, y: 190, w: 160, h: 16 },
      { x: 135, y: 100, w: 16, h: 90 },
    ],
    sand: [
      { x: 70, y: 310, r: 26 },
      { x: 245, y: 145, r: 26 },
    ],
  },
];

export const MiniGolfGame: React.FC<MiniGolfGameProps> = ({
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
  const [mode, setMode] = useState<'1p' | '2p'>(isOnline ? '2p' : '1p');
  const [holeIdx, setHoleIdx] = useState(0);
  const [turn, setTurn] = useState<1 | 2>(1);
  const [p1Strokes, setP1Strokes] = useState(0);
  const [p2Strokes, setP2Strokes] = useState(0);
  const [holeStrokes, setHoleStrokes] = useState(0);
  const [finished, setFinished] = useState(false);

  const hole = HOLES[holeIdx];
  const ball1Ref = useRef({ x: hole.start.x, y: hole.start.y, vx: 0, vy: 0, sunk: false });
  const ball2Ref = useRef({ x: hole.start.x + 18, y: hole.start.y, vx: 0, vy: 0, sunk: false });
  const movingRef = useRef(false);
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
  const turnRef = useRef<1 | 2>(1);
  const holeIdxRef = useRef(0);
  const p1TotalRef = useRef(0);
  const p2TotalRef = useRef(0);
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
        onMatchFinish(outcome, Math.max(60, 260 - p1s * 10), dur);
      }
    },
  });

  const onlineRef = useRef(online);
  onlineRef.current = online;

  useEffect(() => {
    turnRef.current = turn;
  }, [turn]);

  useEffect(() => {
    if (!isOnline || !online.room || movingRef.current) return;
    setMode('2p');
    const payload = (online.room.statePayload || {}) as {
      holeIdx?: number;
      b1?: number[];
      b2?: number[];
      liveB1?: number[];
      liveB2?: number[];
      p1Strokes?: number;
      p2Strokes?: number;
    };
    const guestSt = (online.room.guestState || {}) as {
      liveB1?: number[];
      liveB2?: number[];
    };
    const nextHole = typeof payload.holeIdx === 'number' ? Math.max(0, Math.min(HOLES.length - 1, payload.holeIdx)) : 0;
    const h = HOLES[nextHole] || HOLES[0];
    holeIdxRef.current = nextHole;
    setHoleIdx(nextHole);

    const b1Src = !online.isMyTurn ? (!online.isHost ? payload.liveB1 || payload.b1 : guestSt.liveB1 || payload.b1) : payload.b1;
    const b2Src = !online.isMyTurn ? (!online.isHost ? payload.liveB2 || payload.b2 : guestSt.liveB2 || payload.b2) : payload.b2;

    if (Array.isArray(b1Src) && b1Src.length >= 3) {
      ball1Ref.current = { x: b1Src[0], y: b1Src[1], vx: 0, vy: 0, sunk: Boolean(b1Src[2]) };
    } else {
      ball1Ref.current = { x: h.start.x, y: h.start.y, vx: 0, vy: 0, sunk: false };
    }
    if (Array.isArray(b2Src) && b2Src.length >= 3) {
      ball2Ref.current = { x: b2Src[0], y: b2Src[1], vx: 0, vy: 0, sunk: Boolean(b2Src[2]) };
    } else {
      ball2Ref.current = { x: h.start.x + 18, y: h.start.y, vx: 0, vy: 0, sunk: false };
    }
    const p1S = typeof payload.p1Strokes === 'number' ? payload.p1Strokes : online.room.p1Score;
    const p2S = typeof payload.p2Strokes === 'number' ? payload.p2Strokes : online.room.p2Score;
    p1TotalRef.current = p1S;
    p2TotalRef.current = p2S;
    setP1Strokes(p1S);
    setP2Strokes(p2S);
    setTurn(online.room.currentTurnUid === online.room.hostUid ? 1 : 2);
    setFinished(online.room.status === 'finished' || online.room.status === 'abandoned');
  }, [isOnline, online.room, online.isHost, online.isMyTurn]);

  const loadHole = useCallback((idx: number, nextMode: '1p' | '2p') => {
    const h = HOLES[idx];
    holeIdxRef.current = idx;
    setHoleIdx(idx);
    ball1Ref.current = { x: h.start.x, y: h.start.y, vx: 0, vy: 0, sunk: false };
    ball2Ref.current = { x: h.start.x + 18, y: h.start.y, vx: 0, vy: 0, sunk: nextMode === '1p' };
    movingRef.current = false;
    setTurn(1);
    setHoleStrokes(0);
  }, []);

  const resetMatch = useCallback((nextMode: '1p' | '2p' = mode) => {
    setMode(nextMode);
    p1TotalRef.current = 0;
    p2TotalRef.current = 0;
    setP1Strokes(0);
    setP2Strokes(0);
    setFinished(false);
    reportedRef.current = false;
    startMsRef.current = Date.now();
    loadHole(0, nextMode);
  }, [loadHole, mode]);

  useEffect(() => {
    let raf = 0;
    const step = () => {
      const h = HOLES[holeIdxRef.current];
      const activeBalls = mode === '2p' ? [ball1Ref.current, ball2Ref.current] : [ball1Ref.current];
      let anyMoving = false;

      if (movingRef.current) {
        for (let bi = 0; bi < activeBalls.length; bi++) {
          const b = activeBalls[bi];
          if (b.sunk) continue;
          b.x += b.vx;
          b.y += b.vy;

          const inSand = h.sand.some((s) => Math.hypot(b.x - s.x, b.y - s.y) < s.r);
          const friction = inSand ? 0.91 : 0.982;
          b.vx *= friction;
          b.vy *= friction;

          if (Math.hypot(b.vx, b.vy) < 0.09) {
            b.vx = 0;
            b.vy = 0;
          } else {
            anyMoving = true;
          }

          // Arena walls
          if (b.x - BALL_R < 20) {
            b.x = 20 + BALL_R;
            b.vx = Math.abs(b.vx) * 0.8;
          } else if (b.x + BALL_R > W - 20) {
            b.x = W - 20 - BALL_R;
            b.vx = -Math.abs(b.vx) * 0.8;
          }
          if (b.y - BALL_R < 20) {
            b.y = 20 + BALL_R;
            b.vy = Math.abs(b.vy) * 0.8;
          } else if (b.y + BALL_R > H - 20) {
            b.y = H - 20 - BALL_R;
            b.vy = -Math.abs(b.vy) * 0.8;
          }

          // Obstacle bricks
          for (const w of h.walls) {
            const cx = Math.max(w.x, Math.min(b.x, w.x + w.w));
            const cy = Math.max(w.y, Math.min(b.y, w.y + w.h));
            const dx = b.x - cx;
            const dy = b.y - cy;
            const d = Math.hypot(dx, dy);
            if (d < BALL_R) {
              if (Math.abs(dx) > Math.abs(dy)) {
                b.vx = -b.vx * 0.82;
                b.x = cx + (dx >= 0 ? BALL_R : -BALL_R);
              } else {
                b.vy = -b.vy * 0.82;
                b.y = cy + (dy >= 0 ? BALL_R : -BALL_R);
              }
              soundEngine.playClack(0.4);
            }
          }

          // Cup capture
          const distCup = Math.hypot(b.x - h.cup.x, b.y - h.cup.y);
          if (distCup < CUP_R && Math.hypot(b.vx, b.vy) < 6.5) {
            b.sunk = true;
            b.vx = 0;
            b.vy = 0;
            soundEngine.playPocket();
          }
        }

        if (anyMoving) {
          const ol = onlineRef.current;
          if (isOnline && ol.isMyTurn) {
            const liveB1 = [Math.round(ball1Ref.current.x * 10) / 10, Math.round(ball1Ref.current.y * 10) / 10, ball1Ref.current.sunk ? 1 : 0];
            const liveB2 = [Math.round(ball2Ref.current.x * 10) / 10, Math.round(ball2Ref.current.y * 10) / 10, ball2Ref.current.sunk ? 1 : 0];
            if (ol.isHost) {
              const prevP = (ol.room?.statePayload || {}) as Record<string, unknown>;
              ol.pushHostRealtimeState({
                statePayload: { ...prevP, liveB1, liveB2 },
                p1Score: p1TotalRef.current,
                p2Score: p2TotalRef.current,
              });
            } else {
              ol.pushGuestRealtimeState({ liveB1, liveB2 });
            }
          }
        } else {
          movingRef.current = false;
          const allSunk = mode === '1p' ? ball1Ref.current.sunk : ball1Ref.current.sunk && ball2Ref.current.sunk;
          const ol = onlineRef.current;

          if (isOnline && ol.room && ol.isMyTurn) {
            if (allSunk) {
              if (holeIdxRef.current + 1 < HOLES.length) {
                const nextH = holeIdxRef.current + 1;
                const nh = HOLES[nextH];
                loadHole(nextH, '2p');
                ol.submitTurnMove({
                  nextTurnUid: ol.room.hostUid,
                  p1Score: p1TotalRef.current,
                  p2Score: p2TotalRef.current,
                  status: 'playing',
                  winnerUid: '',
                  statePayload: {
                    holeIdx: nextH,
                    b1: [nh.start.x, nh.start.y, 0],
                    b2: [nh.start.x + 18, nh.start.y, 0],
                    liveB1: [nh.start.x, nh.start.y, 0],
                    liveB2: [nh.start.x + 18, nh.start.y, 0],
                    p1Strokes: p1TotalRef.current,
                    p2Strokes: p2TotalRef.current,
                  },
                }).catch(() => {});
              } else {
                setFinished(true);
                const winUid =
                  p1TotalRef.current < p2TotalRef.current
                    ? ol.room.hostUid
                    : p2TotalRef.current < p1TotalRef.current
                      ? ol.room.guestUid
                      : 'draw';
                ol.submitTurnMove({
                  nextTurnUid: ol.room.hostUid,
                  p1Score: p1TotalRef.current,
                  p2Score: p2TotalRef.current,
                  status: 'finished',
                  winnerUid: winUid,
                  statePayload: {
                    holeIdx: holeIdxRef.current,
                    b1: [ball1Ref.current.x, ball1Ref.current.y, 1],
                    b2: [ball2Ref.current.x, ball2Ref.current.y, 1],
                    p1Strokes: p1TotalRef.current,
                    p2Strokes: p2TotalRef.current,
                  },
                }).catch(() => {});
              }
            } else {
              const nextT = turnRef.current === 1 ? 2 : 1;
              const targetBall = nextT === 1 ? ball1Ref.current : ball2Ref.current;
              const resolvedT = targetBall.sunk ? turnRef.current : nextT;
              setTurn(resolvedT);
              const b1Arr = [Math.round(ball1Ref.current.x * 10) / 10, Math.round(ball1Ref.current.y * 10) / 10, ball1Ref.current.sunk ? 1 : 0];
              const b2Arr = [Math.round(ball2Ref.current.x * 10) / 10, Math.round(ball2Ref.current.y * 10) / 10, ball2Ref.current.sunk ? 1 : 0];
              ol.submitTurnMove({
                nextTurnUid: resolvedT === 1 ? ol.room.hostUid : ol.room.guestUid,
                p1Score: p1TotalRef.current,
                p2Score: p2TotalRef.current,
                status: 'playing',
                winnerUid: '',
                statePayload: {
                  holeIdx: holeIdxRef.current,
                  b1: b1Arr,
                  b2: b2Arr,
                  liveB1: b1Arr,
                  liveB2: b2Arr,
                  p1Strokes: p1TotalRef.current,
                  p2Strokes: p2TotalRef.current,
                },
              }).catch(() => {});
            }
          } else if (allSunk) {
            if (holeIdxRef.current + 1 < HOLES.length) {
              setTimeout(() => loadHole(holeIdxRef.current + 1, mode), 450);
            } else {
              setFinished(true);
              soundEngine.playVictory();
              if (!reportedRef.current) {
                reportedRef.current = true;
                const dur = Math.max(10, Math.round((Date.now() - startMsRef.current) / 1000));
                const totalPar = HOLES.reduce((a, b) => a + b.par, 0);
                const p1Score = Math.max(60, 260 - Math.max(0, p1TotalRef.current - totalPar) * 20);
                const res =
                  mode === '1p'
                    ? 'win'
                    : p1TotalRef.current < p2TotalRef.current
                      ? 'win'
                      : p1TotalRef.current > p2TotalRef.current
                        ? 'loss'
                        : 'draw';
                onMatchFinish(res, p1Score, dur);
              }
            }
          } else if (mode === '2p') {
            const nextT = turnRef.current === 1 ? 2 : 1;
            const targetBall = nextT === 1 ? ball1Ref.current : ball2Ref.current;
            setTurn(targetBall.sunk ? turnRef.current : nextT);
          }
        }
      }

      // Render course
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#065F46';
          ctx.fillRect(0, 0, W, H);
          ctx.fillStyle = '#16A34A';
          ctx.fillRect(20, 20, W - 40, H - 40);

          // Turf stripes
          ctx.fillStyle = 'rgba(255,255,255,0.05)';
          for (let y = 20; y < H - 20; y += 36) {
            ctx.fillRect(20, y, W - 40, 18);
          }

          // Sand bunkers
          for (const s of h.sand) {
            ctx.fillStyle = '#FDE68A';
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#D97706';
            ctx.lineWidth = 2;
            ctx.stroke();
          }

          // Walls
          for (const w of h.walls) {
            ctx.fillStyle = '#B45309';
            ctx.fillRect(w.x, w.y, w.w, w.h);
            ctx.strokeStyle = '#FDE68A';
            ctx.lineWidth = 2;
            ctx.strokeRect(w.x, w.y, w.w, w.h);
          }

          // Cup
          ctx.fillStyle = '#0F172A';
          ctx.beginPath();
          ctx.arc(h.cup.x, h.cup.y, CUP_R, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Flag pole
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(h.cup.x, h.cup.y);
          ctx.lineTo(h.cup.x, h.cup.y - 34);
          ctx.stroke();
          ctx.fillStyle = '#EF4444';
          ctx.beginPath();
          ctx.moveTo(h.cup.x, h.cup.y - 34);
          ctx.lineTo(h.cup.x + 18, h.cup.y - 27);
          ctx.lineTo(h.cup.x, h.cup.y - 20);
          ctx.closePath();
          ctx.fill();

          // Balls
          if (!ball1Ref.current.sunk) {
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(ball1Ref.current.x, ball1Ref.current.y, BALL_R, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0F172A';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
          if (mode === '2p' && !ball2Ref.current.sunk) {
            ctx.fillStyle = '#38BDF8';
            ctx.beginPath();
            ctx.arc(ball2Ref.current.x, ball2Ref.current.y, BALL_R, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#0F172A';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }

          // Drag aim arrow
          const activeBall = turnRef.current === 1 ? ball1Ref.current : ball2Ref.current;
          if (dragRef.current.active && !movingRef.current && !activeBall.sunk) {
            const dx = activeBall.x - dragRef.current.x;
            const dy = activeBall.y - dragRef.current.y;
            const len = Math.min(100, Math.hypot(dx, dy));
            if (len > 5) {
              const ang = Math.atan2(dy, dx);
              ctx.strokeStyle = '#FACC15';
              ctx.lineWidth = 3;
              ctx.setLineDash([4, 4]);
              ctx.beginPath();
              ctx.moveTo(activeBall.x, activeBall.y);
              ctx.lineTo(activeBall.x + Math.cos(ang) * len * 1.4, activeBall.y + Math.sin(ang) * len * 1.4);
              ctx.stroke();
              ctx.setLineDash([]);
            }
          }
        }
      }

      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [isOnline, loadHole, mode, onMatchFinish]);

  const toCoords = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  };

  const handleDown = (e: React.PointerEvent) => {
    if (finished || movingRef.current) return;
    if (isOnline && (!online.canPlay || !online.isMyTurn)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { active: true, ...toCoords(e) };
  };

  const handleMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    const pt = toCoords(e);
    dragRef.current.x = pt.x;
    dragRef.current.y = pt.y;
  };

  const handleUp = () => {
    if (!dragRef.current.active) return;
    const activeBall = turn === 1 ? ball1Ref.current : ball2Ref.current;
    const dx = activeBall.x - dragRef.current.x;
    const dy = activeBall.y - dragRef.current.y;
    dragRef.current.active = false;
    const dist = Math.hypot(dx, dy);
    if (dist > 8 && !activeBall.sunk) {
      const power = Math.min(13, dist * 0.12);
      const ang = Math.atan2(dy, dx);
      activeBall.vx = Math.cos(ang) * power;
      activeBall.vy = Math.sin(ang) * power;
      movingRef.current = true;
      setHoleStrokes((s) => s + 1);
      if (turn === 1) {
        p1TotalRef.current += 1;
        setP1Strokes(p1TotalRef.current);
      } else {
        p2TotalRef.current += 1;
        setP2Strokes(p2TotalRef.current);
      }
      soundEngine.playClack(0.7);
    }
  };

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden bg-gradient-to-b from-[#064E3B] via-[#042F2E] to-[#020617] text-white select-none">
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
            Online Mini Golf · {online.isMyTurn ? 'Your Putt' : `${online.opponentName}'s Putt`}
          </span>
        ) : (
          <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => resetMatch('1p')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 ${
                mode === '1p' ? 'bg-amber-400 text-slate-950' : 'text-white/70'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>1P Solo</span>
            </button>
            <button
              type="button"
              onClick={() => resetMatch('2p')}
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
              onClick={() => resetMatch(mode)}
              className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
              aria-label="Restart Course"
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
        <span className="flex items-center gap-1 text-amber-300">
          <Flag className="w-3.5 h-3.5" />
          Hole {holeIdx + 1}/{HOLES.length} (Par {hole.par})
        </span>
        <span className={turn === 1 ? 'text-white' : 'text-sky-300'}>
          {mode === '2p' ? `P${turn} Putting` : `Strokes: ${holeStrokes}`}
        </span>
        <span className="tabular-nums text-emerald-200">
          {mode === '2p' ? `P1:${p1Strokes} | P2:${p2Strokes}` : `Total: ${p1Strokes}`}
        </span>
      </div>

      <main className="flex-1 min-h-0 flex items-center justify-center p-2">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className="h-full max-h-full aspect-[320/480] rounded-2xl border-4 border-emerald-400/60 shadow-2xl touch-none"
        />
      </main>

      {!isOnline && finished && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#064E3B] border-2 border-emerald-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">
              {mode === '1p'
                ? 'Course Complete!'
                : p1Strokes < p2Strokes
                  ? 'Player 1 Wins!'
                  : p2Strokes < p1Strokes
                    ? 'Player 2 Wins!'
                    : 'Tie Match!'}
            </h2>
            <p className="text-xs text-emerald-100/80">
              {mode === '1p'
                ? `Total Strokes: ${p1Strokes} (Par ${HOLES.reduce((a, b) => a + b.par, 0)})`
                : `P1: ${p1Strokes} strokes vs P2: ${p2Strokes} strokes`}
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => resetMatch(mode)}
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
