import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronLeft, Pause, Play, RotateCcw, Trophy, Wifi } from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface SnakesGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

type Dir = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
interface Pt { x: number; y: number }

const GRID = 20;
const DIRS: Record<Dir, Pt> = {
  UP: { x: 0, y: -1 },
  DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 },
  RIGHT: { x: 1, y: 0 },
};
const OPPOSITE: Record<Dir, Dir> = { UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' };

const OBSTACLES: Pt[] = [
  { x: 5, y: 5 }, { x: 6, y: 5 }, { x: 14, y: 5 }, { x: 13, y: 5 },
  { x: 5, y: 14 }, { x: 6, y: 14 }, { x: 14, y: 14 }, { x: 13, y: 14 },
];

function unflattenPts(arr: unknown): Pt[] | null {
  if (!Array.isArray(arr) || arr.length < 2) return null;
  const pts: Pt[] = [];
  for (let i = 0; i + 1 < arr.length; i += 2) {
    pts.push({ x: Number(arr[i]), y: Number(arr[i + 1]) });
  }
  return pts;
}

export const SnakesGame: React.FC<SnakesGameProps> = ({
  onBack,
  onMatchFinish,
  activeOnlineRoom,
  currentUserUid,
  currentPlayerAvatar,
  onReplaceOnlineRoom,
  onOpenFriends,
  onRecordOnlineResult,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<'ai' | '2p'>('ai');
  const [paused, setPaused] = useState(false);
  const [winner, setWinner] = useState<'P1' | 'P2' | 'DRAW' | null>(null);
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);

  const isOnline = Boolean(activeOnlineRoom && currentUserUid);
  const isHostPlayer = activeOnlineRoom?.hostUid === currentUserUid;
  const online = useOnlineMatch({
    initialRoom: activeOnlineRoom,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1, p2) => {
      onRecordOnlineResult?.(outcome, isHostPlayer ? p1 : p2, 35);
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  const p1Ref = useRef<Pt[]>([{ x: 4, y: 10 }, { x: 3, y: 10 }, { x: 2, y: 10 }]);
  const p2Ref = useRef<Pt[]>([{ x: 15, y: 10 }, { x: 16, y: 10 }, { x: 17, y: 10 }]);
  const d1Ref = useRef<Dir>('RIGHT');
  const d2Ref = useRef<Dir>('LEFT');
  const foodRef = useRef<Pt>({ x: 10, y: 6 });
  const bonusFoodRef = useRef<Pt | null>(null);
  const p1ScoreRef = useRef(0);
  const p2ScoreRef = useRef(0);
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);
  const roomRef = useRef(online.room);
  roomRef.current = online.room;

  const spawnFood = useCallback((exclude: Pt[]): Pt => {
    for (let i = 0; i < 200; i++) {
      const fx = Math.floor(Math.random() * GRID);
      const fy = Math.floor(Math.random() * GRID);
      const hit = exclude.some((p) => p.x === fx && p.y === fy) || OBSTACLES.some((o) => o.x === fx && o.y === fy);
      if (!hit) return { x: fx, y: fy };
    }
    return { x: 10, y: 3 };
  }, []);

  const resetGame = useCallback((nextMode: 'ai' | '2p' = mode) => {
    setMode(nextMode);
    p1Ref.current = [{ x: 4, y: 10 }, { x: 3, y: 10 }, { x: 2, y: 10 }];
    p2Ref.current = [{ x: 15, y: 10 }, { x: 16, y: 10 }, { x: 17, y: 10 }];
    d1Ref.current = 'RIGHT';
    d2Ref.current = 'LEFT';
    foodRef.current = { x: 10, y: 6 };
    bonusFoodRef.current = null;
    p1ScoreRef.current = 0;
    p2ScoreRef.current = 0;
    setP1Score(0);
    setP2Score(0);
    setWinner(null);
    setPaused(false);
    reportedRef.current = false;
    startMsRef.current = Date.now();
  }, [mode]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && !online.room.statePayload?.p1) {
      p1Ref.current = [{ x: 4, y: 10 }, { x: 3, y: 10 }, { x: 2, y: 10 }];
      p2Ref.current = [{ x: 15, y: 10 }, { x: 16, y: 10 }, { x: 17, y: 10 }];
      d1Ref.current = 'RIGHT';
      d2Ref.current = 'LEFT';
      foodRef.current = { x: 10, y: 6 };
      bonusFoodRef.current = null;
      p1ScoreRef.current = 0;
      p2ScoreRef.current = 0;
      setP1Score(0);
      setP2Score(0);
      setWinner(null);
    }
  }, [isOnline, online.room?.roomId]);

  // Guest receives authoritative snakes/food positions from Host
  useEffect(() => {
    if (!isOnline || online.isHost || !online.room) return;
    const r = online.room;
    setP1Score(r.p1Score);
    setP2Score(r.p2Score);
    const sp = r.statePayload || {};
    const pts1 = unflattenPts(sp.p1);
    const pts2 = unflattenPts(sp.p2);
    if (pts1) p1Ref.current = pts1;
    if (pts2) p2Ref.current = pts2;
    if (Array.isArray(sp.food) && sp.food.length >= 2) {
      foodRef.current = { x: Number(sp.food[0]), y: Number(sp.food[1]) };
    }
    if (Array.isArray(sp.bonus) && sp.bonus.length >= 2) {
      bonusFoodRef.current = { x: Number(sp.bonus[0]), y: Number(sp.bonus[1]) };
    } else if (sp.bonus === null) {
      bonusFoodRef.current = null;
    }
    if (r.status === 'finished' || r.status === 'abandoned') {
      setWinner(!r.winnerUid || r.winnerUid === 'draw' ? 'DRAW' : r.winnerUid === r.hostUid ? 'P1' : 'P2');
    }
  }, [isOnline, online.isHost, online.room]);

  const setP1Dir = (nd: Dir) => {
    if (OPPOSITE[d1Ref.current] !== nd) d1Ref.current = nd;
  };
  const setP2Dir = (nd: Dir) => {
    if (OPPOSITE[d2Ref.current] !== nd) {
      d2Ref.current = nd;
      if (isOnline && !online.isHost) {
        online.pushGuestRealtimeState({ dir: nd }, true);
      }
    }
  };

  const handleMyOnlineDpad = (nd: Dir) => {
    if (!isOnline) {
      setP1Dir(nd);
      return;
    }
    if (online.isHost) setP1Dir(nd);
    else setP2Dir(nd);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const steer = (nd: Dir, isArrow = false) => {
        if (isOnline) {
          if (online.isHost) setP1Dir(nd);
          else setP2Dir(nd);
          return;
        }
        if (isArrow && mode === '2p') setP2Dir(nd);
        else setP1Dir(nd);
      };
      if (e.key === 'w' || e.key === 'W') steer('UP');
      else if (e.key === 's' || e.key === 'S') steer('DOWN');
      else if (e.key === 'a' || e.key === 'A') steer('LEFT');
      else if (e.key === 'd' || e.key === 'D') steer('RIGHT');
      else if (e.key === 'ArrowUp') steer('UP', true);
      else if (e.key === 'ArrowDown') steer('DOWN', true);
      else if (e.key === 'ArrowLeft') steer('LEFT', true);
      else if (e.key === 'ArrowRight') steer('RIGHT', true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, isOnline, online.isHost]);

  const speedTier = Math.floor((p1Score + p2Score) / 40);

  useEffect(() => {
    if (isOnline && (!online.isHost || !online.canPlay || winner)) return;
    if (!isOnline && (paused || winner)) return;

    const speedMs = Math.max(95, 165 - speedTier * 6);
    const id = window.setInterval(() => {
      // Pull Guest direction if online
      if (isOnline && online.isHost) {
        const gDir = roomRef.current?.guestState?.dir as Dir | undefined;
        if (gDir && DIRS[gDir] && OPPOSITE[d2Ref.current] !== gDir) {
          d2Ref.current = gDir;
        }
      } else if (!isOnline && mode === 'ai') {
        const head = p2Ref.current[0];
        const target = bonusFoodRef.current || foodRef.current;
        const candidates: Dir[] = (['UP', 'DOWN', 'LEFT', 'RIGHT'] as Dir[]).filter((d) => d !== OPPOSITE[d2Ref.current]);
        const safe = candidates.filter((d) => {
          const nx = head.x + DIRS[d].x;
          const ny = head.y + DIRS[d].y;
          if (nx < 0 || nx >= GRID || ny < 0 || ny >= GRID) return false;
          if (OBSTACLES.some((o) => o.x === nx && o.y === ny)) return false;
          if (p1Ref.current.some((p) => p.x === nx && p.y === ny)) return false;
          if (p2Ref.current.some((p) => p.x === nx && p.y === ny)) return false;
          return true;
        });
        if (safe.length > 0) {
          safe.sort((a, b) => {
            const da = Math.abs(head.x + DIRS[a].x - target.x) + Math.abs(head.y + DIRS[a].y - target.y);
            const db = Math.abs(head.x + DIRS[b].x - target.x) + Math.abs(head.y + DIRS[b].y - target.y);
            return da - db;
          });
          d2Ref.current = safe[0];
        }
      }

      const nh1 = { x: p1Ref.current[0].x + DIRS[d1Ref.current].x, y: p1Ref.current[0].y + DIRS[d1Ref.current].y };
      const nh2 = { x: p2Ref.current[0].x + DIRS[d2Ref.current].x, y: p2Ref.current[0].y + DIRS[d2Ref.current].y };

      const hitsWallOrObs = (h: Pt) =>
        h.x < 0 || h.x >= GRID || h.y < 0 || h.y >= GRID || OBSTACLES.some((o) => o.x === h.x && o.y === h.y);

      const p1Dead =
        hitsWallOrObs(nh1) ||
        p1Ref.current.some((p) => p.x === nh1.x && p.y === nh1.y) ||
        p2Ref.current.some((p) => p.x === nh1.x && p.y === nh1.y) ||
        (nh1.x === nh2.x && nh1.y === nh2.y);

      const p2Dead =
        hitsWallOrObs(nh2) ||
        p2Ref.current.some((p) => p.x === nh2.x && p.y === nh2.y) ||
        p1Ref.current.some((p) => p.x === nh2.x && p.y === nh2.y) ||
        (nh1.x === nh2.x && nh1.y === nh2.y);

      if (p1Dead || p2Dead) {
        const res: 'P1' | 'P2' | 'DRAW' =
          p1Dead && p2Dead
            ? p1ScoreRef.current > p2ScoreRef.current
              ? 'P1'
              : p2ScoreRef.current > p1ScoreRef.current
                ? 'P2'
                : 'DRAW'
            : p1Dead
              ? 'P2'
              : 'P1';
        setWinner(res);
        soundEngine.playError();
        if (isOnline && onlineRef.current.isHost && roomRef.current) {
          onlineRef.current.pushHostRealtimeState({
            statePayload: {
              p1: p1Ref.current.flatMap((p) => [p.x, p.y]),
              p2: p2Ref.current.flatMap((p) => [p.x, p.y]),
              food: [foodRef.current.x, foodRef.current.y],
              bonus: bonusFoodRef.current ? [bonusFoodRef.current.x, bonusFoodRef.current.y] : null,
            },
            p1Score: p1ScoreRef.current,
            p2Score: p2ScoreRef.current,
            status: 'finished',
            winnerUid:
              res === 'DRAW' ? 'draw' : res === 'P1' ? roomRef.current.hostUid : roomRef.current.guestUid,
            force: true,
          });
        } else if (!isOnline && !reportedRef.current) {
          reportedRef.current = true;
          const dur = Math.max(5, Math.round((Date.now() - startMsRef.current) / 1000));
          onMatchFinish(res === 'DRAW' ? 'draw' : res === 'P1' ? 'win' : 'loss', p1ScoreRef.current, dur);
        }
        return;
      }

      const next1 = [nh1, ...p1Ref.current];
      const next2 = [nh2, ...p2Ref.current];

      let ate1 = false;
      let ate2 = false;
      if (nh1.x === foodRef.current.x && nh1.y === foodRef.current.y) {
        ate1 = true;
        p1ScoreRef.current += 10;
        setP1Score(p1ScoreRef.current);
        soundEngine.playPop(2);
      } else if (bonusFoodRef.current && nh1.x === bonusFoodRef.current.x && nh1.y === bonusFoodRef.current.y) {
        ate1 = true;
        bonusFoodRef.current = null;
        p1ScoreRef.current += 25;
        setP1Score(p1ScoreRef.current);
        soundEngine.playVictory();
      }
      if (nh2.x === foodRef.current.x && nh2.y === foodRef.current.y) {
        ate2 = true;
        p2ScoreRef.current += 10;
        setP2Score(p2ScoreRef.current);
        soundEngine.playPop(1);
      } else if (bonusFoodRef.current && nh2.x === bonusFoodRef.current.x && nh2.y === bonusFoodRef.current.y) {
        ate2 = true;
        bonusFoodRef.current = null;
        p2ScoreRef.current += 25;
        setP2Score(p2ScoreRef.current);
        soundEngine.playPop(3);
      }

      if (!ate1) next1.pop();
      if (!ate2) next2.pop();
      p1Ref.current = next1;
      p2Ref.current = next2;

      if ((nh1.x === foodRef.current.x && nh1.y === foodRef.current.y) || (nh2.x === foodRef.current.x && nh2.y === foodRef.current.y)) {
        foodRef.current = spawnFood([...next1, ...next2]);
        if (!bonusFoodRef.current && Math.random() < 0.25) {
          bonusFoodRef.current = spawnFood([...next1, ...next2, foodRef.current]);
        }
      }

      if (isOnline && onlineRef.current.isHost) {
        onlineRef.current.pushHostRealtimeState({
          statePayload: {
            p1: next1.flatMap((p) => [p.x, p.y]),
            p2: next2.flatMap((p) => [p.x, p.y]),
            food: [foodRef.current.x, foodRef.current.y],
            bonus: bonusFoodRef.current ? [bonusFoodRef.current.x, bonusFoodRef.current.y] : null,
          },
          p1Score: p1ScoreRef.current,
          p2Score: p2ScoreRef.current,
          force: ate1 || ate2,
        });
      }
    }, speedMs);

    return () => clearInterval(id);
  }, [paused, winner, mode, speedTier, onMatchFinish, spawnFood, isOnline, online.isHost, online.canPlay]);

  // Draw Board
  useEffect(() => {
    let raf = 0;
    const render = () => {
      const c = canvasRef.current;
      if (c) {
        const S = 360;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (c.width !== S * dpr) {
          c.width = S * dpr;
          c.height = S * dpr;
        }
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          const cell = S / GRID;
          ctx.fillStyle = '#071324';
          ctx.fillRect(0, 0, S, S);
          ctx.strokeStyle = 'rgba(255,255,255,0.05)';
          ctx.lineWidth = 1;
          for (let i = 0; i <= GRID; i++) {
            ctx.beginPath();
            ctx.moveTo(i * cell, 0);
            ctx.lineTo(i * cell, S);
            ctx.moveTo(0, i * cell);
            ctx.lineTo(S, i * cell);
            ctx.stroke();
          }

          ctx.fillStyle = '#475569';
          OBSTACLES.forEach((o) => {
            ctx.fillRect(o.x * cell + 2, o.y * cell + 2, cell - 4, cell - 4);
          });

          ctx.fillStyle = '#22C55E';
          ctx.beginPath();
          ctx.arc((foodRef.current.x + 0.5) * cell, (foodRef.current.y + 0.5) * cell, cell * 0.36, 0, Math.PI * 2);
          ctx.fill();

          if (bonusFoodRef.current) {
            ctx.fillStyle = '#FACC15';
            ctx.beginPath();
            ctx.arc((bonusFoodRef.current.x + 0.5) * cell, (bonusFoodRef.current.y + 0.5) * cell, cell * 0.42, 0, Math.PI * 2);
            ctx.fill();
          }

          p1Ref.current.forEach((p, idx) => {
            ctx.fillStyle = idx === 0 ? '#38BDF8' : '#0284C7';
            ctx.beginPath();
            ctx.roundRect(p.x * cell + 1.5, p.y * cell + 1.5, cell - 3, cell - 3, 5);
            ctx.fill();
          });
          p2Ref.current.forEach((p, idx) => {
            ctx.fillStyle = idx === 0 ? '#FB7185' : '#E11D48';
            ctx.beginPath();
            ctx.roundRect(p.x * cell + 1.5, p.y * cell + 1.5, cell - 3, cell - 3, 5);
            ctx.fill();
          });
          ctx.restore();
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleExit = () => {
    if (isOnline) online.forfeitMatch().catch(() => {});
    onBack();
  };

  const myIsBlue = !isOnline || online.isHost;

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-[#040B1A] text-white select-none">
      {isOnline && (
        <OnlineRoomOverlays
          room={online.room}
          currentUserUid={currentUserUid}
          countdown={online.countdown}
          browserOffline={online.browserOffline}
          reconnecting={online.reconnecting}
          onReconnect={online.handleReconnect}
          onPlayAgain={online.triggerRematch}
          onExitRoom={handleExit}
        />
      )}

      <header className="px-3 py-2 bg-[#07142C] border-b border-sky-500/25 flex items-center justify-between gap-2 shrink-0">
        <button type="button" onClick={handleExit} className="min-h-[38px] px-2.5 rounded-xl bg-white/10 text-xs font-bold flex items-center gap-1">
          <ChevronLeft className="w-4 h-4" />
          <span>{isOnline ? 'Exit' : 'Menu'}</span>
        </button>

        {!isOnline ? (
          <div className="flex p-0.5 rounded-xl bg-black/40 border border-white/15">
            {(['ai', '2p'] as const).map((m) => (
              <button key={m} type="button" onClick={() => resetGame(m)} className={`px-3 py-1 rounded-lg text-xs font-black ${mode === m ? 'bg-sky-400 text-slate-950' : 'text-slate-300'}`}>
                {m === 'ai' ? '1P vs AI' : '2P Local'}
              </button>
            ))}
            {onOpenFriends && (
              <button type="button" onClick={onOpenFriends} className="px-2.5 py-1 rounded-lg text-xs font-black text-emerald-300 flex items-center gap-1">
                <Wifi className="w-3.5 h-3.5" />
                <span>Online</span>
              </button>
            )}
          </div>
        ) : (
          <div className="text-xs font-black text-sky-300">
            You control {myIsBlue ? 'Blue Snake' : 'Red Snake'}
          </div>
        )}

        {!isOnline ? (
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setPaused((p) => !p)} className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center">
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
            <button type="button" onClick={() => resetGame()} className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center">
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="w-10" />
        )}
      </header>

      <div className="px-4 pt-1.5 grid grid-cols-2 gap-2 shrink-0">
        <div className="rounded-xl bg-sky-500/15 border border-sky-400/40 px-3 py-1.5 flex items-center justify-between">
          <span className="text-xs font-bold text-sky-300">{isOnline ? `${online.room?.player1Name || 'P1'} (Blue)` : 'P1 (Blue)'}</span>
          <span className="text-base font-black tabular-nums">{p1Score}</span>
        </div>
        <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-1.5 flex items-center justify-between">
          <span className="text-xs font-bold text-rose-300">{isOnline ? `${online.room?.player2Name || 'P2'} (Red)` : mode === 'ai' ? 'AI (Red)' : 'P2 (Red)'}</span>
          <span className="text-base font-black tabular-nums">{p2Score}</span>
        </div>
      </div>

      <main className="flex-1 min-h-0 flex flex-col items-center justify-between p-2 gap-2 relative">
        <div className="game-stage">
          <canvas ref={canvasRef} className="fit-square rounded-2xl border-4 border-sky-500/35 shadow-2xl" />
        </div>

        <div className="w-full max-w-md shrink-0 flex items-center justify-around gap-3 pb-3 pt-1">
          <div className="grid grid-cols-3 gap-1.5 w-44 touch-none">
            <div />
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                handleMyOnlineDpad('UP');
              }}
              className={`h-12 rounded-xl border-2 flex items-center justify-center active:scale-90 ${myIsBlue ? 'bg-sky-500/25 border-sky-400/60' : 'bg-rose-500/25 border-rose-400/60'}`}
              aria-label="Turn Up"
            >
              <ArrowUp className="w-5 h-5" />
            </button>
            <div />
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                handleMyOnlineDpad('LEFT');
              }}
              className={`h-12 rounded-xl border-2 flex items-center justify-center active:scale-90 ${myIsBlue ? 'bg-sky-500/25 border-sky-400/60' : 'bg-rose-500/25 border-rose-400/60'}`}
              aria-label="Turn Left"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                handleMyOnlineDpad('DOWN');
              }}
              className={`h-12 rounded-xl border-2 flex items-center justify-center active:scale-90 ${myIsBlue ? 'bg-sky-500/25 border-sky-400/60' : 'bg-rose-500/25 border-rose-400/60'}`}
              aria-label="Turn Down"
            >
              <ArrowDown className="w-5 h-5" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                handleMyOnlineDpad('RIGHT');
              }}
              className={`h-12 rounded-xl border-2 flex items-center justify-center active:scale-90 ${myIsBlue ? 'bg-sky-500/25 border-sky-400/60' : 'bg-rose-500/25 border-rose-400/60'}`}
              aria-label="Turn Right"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>

          {!isOnline && mode === '2p' && (
            <div className="grid grid-cols-3 gap-1.5 w-44 touch-none">
              <div />
              <button type="button" onPointerDown={(e) => { e.preventDefault(); setP2Dir('UP'); }} className="h-12 rounded-xl bg-rose-500/25 border-2 border-rose-400/60 flex items-center justify-center active:scale-90" aria-label="P2 Up"><ArrowUp className="w-5 h-5" /></button>
              <div />
              <button type="button" onPointerDown={(e) => { e.preventDefault(); setP2Dir('LEFT'); }} className="h-12 rounded-xl bg-rose-500/25 border-2 border-rose-400/60 flex items-center justify-center active:scale-90" aria-label="P2 Left"><ArrowLeft className="w-5 h-5" /></button>
              <button type="button" onPointerDown={(e) => { e.preventDefault(); setP2Dir('DOWN'); }} className="h-12 rounded-xl bg-rose-500/25 border-2 border-rose-400/60 flex items-center justify-center active:scale-90" aria-label="P2 Down"><ArrowDown className="w-5 h-5" /></button>
              <button type="button" onPointerDown={(e) => { e.preventDefault(); setP2Dir('RIGHT'); }} className="h-12 rounded-xl bg-rose-500/25 border-2 border-rose-400/60 flex items-center justify-center active:scale-90" aria-label="P2 Right"><ArrowRight className="w-5 h-5" /></button>
            </div>
          )}
        </div>

        {!isOnline && winner && (
          <div className="absolute inset-0 bg-black/80 flex items-center justify-center p-4 z-20">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border-2 border-amber-400/60 p-6 text-center space-y-4">
              <Trophy className="w-10 h-10 text-amber-300 mx-auto animate-bounce" />
              <h2 className="text-2xl font-black">{winner === 'DRAW' ? 'Draw Match!' : `${winner === 'P2' && mode === 'ai' ? 'AI' : winner} Wins!`}</h2>
              <p className="text-xs text-slate-300">Blue {p1Score} — Red {p2Score}</p>
              <div className="flex flex-col gap-2">
                <button type="button" onClick={() => resetGame()} className="min-h-[44px] rounded-xl bg-sky-500 text-slate-950 font-black text-sm">Play Again</button>
                <button type="button" onClick={onBack} className="min-h-[44px] rounded-xl bg-slate-800 text-white font-bold text-sm">Main Menu</button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
