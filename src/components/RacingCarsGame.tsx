import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Trophy, Wifi } from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface RacingCarsGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const W = 360;
const H = 500;
const TOTAL_LAPS = 3;

export const RacingCarsGame: React.FC<RacingCarsGameProps> = ({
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
  const [p1Lap, setP1Lap] = useState(1);
  const [p2Lap, setP2Lap] = useState(1);
  const [winner, setWinner] = useState<'P1' | 'P2' | null>(null);

  const isOnline = Boolean(activeOnlineRoom && currentUserUid);
  const online = useOnlineMatch({
    initialRoom: activeOnlineRoom,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1, p2) => {
      onRecordOnlineResult?.(outcome, outcome === 'win' ? 300 : Math.max(p1, p2) * 80, 35);
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  // Track oval parameterized by angle theta around (W/2, H/2)
  const p1Ref = useRef({ ang: -Math.PI / 2, lane: -18, laps: 0, speed: 0.026, steer: 0 });
  const p2Ref = useRef({ ang: -Math.PI / 2, lane: 18, laps: 0, speed: 0.025, steer: 0 });
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);

  const isOnlineRef = useRef(isOnline);
  const isHostRef = useRef(online.isHost);
  const canPlayRef = useRef(online.canPlay);
  const roomRef = useRef(online.room);

  isOnlineRef.current = isOnline;
  isHostRef.current = online.isHost;
  canPlayRef.current = online.canPlay;
  roomRef.current = online.room;

  const resetRace = useCallback((nextMode: 'ai' | '2p' = mode) => {
    setMode(nextMode);
    p1Ref.current = { ang: -Math.PI / 2, lane: -18, laps: 0, speed: 0.026, steer: 0 };
    p2Ref.current = { ang: -Math.PI / 2, lane: 18, laps: 0, speed: 0.025, steer: 0 };
    setP1Lap(1);
    setP2Lap(1);
    setWinner(null);
    setPaused(false);
    reportedRef.current = false;
    startMsRef.current = Date.now();
  }, [mode]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && !online.room.statePayload?.p1) {
      p1Ref.current = { ang: -Math.PI / 2, lane: -18, laps: 0, speed: 0.026, steer: 0 };
      p2Ref.current = { ang: -Math.PI / 2, lane: 18, laps: 0, speed: 0.025, steer: 0 };
      setP1Lap(1);
      setP2Lap(1);
      setWinner(null);
    }
  }, [isOnline, online.room?.roomId]);

  // Guest mirrors authoritative race positions from Host
  useEffect(() => {
    if (!isOnline || online.isHost || !online.room) return;
    const r = online.room;
    const sp = r.statePayload || {};
    if (Array.isArray(sp.p1) && sp.p1.length >= 3) {
      p1Ref.current.ang = Number(sp.p1[0]);
      p1Ref.current.lane = Number(sp.p1[1]);
      p1Ref.current.laps = Number(sp.p1[2]);
      setP1Lap(Math.min(TOTAL_LAPS, p1Ref.current.laps + 1));
    }
    if (Array.isArray(sp.p2) && sp.p2.length >= 3) {
      p2Ref.current.ang = Number(sp.p2[0]);
      p2Ref.current.lane = Number(sp.p2[1]);
      p2Ref.current.laps = Number(sp.p2[2]);
      setP2Lap(Math.min(TOTAL_LAPS, p2Ref.current.laps + 1));
    }
    if (r.status === 'finished' || r.status === 'abandoned') {
      setWinner(r.winnerUid === r.hostUid ? 'P1' : 'P2');
    }
  }, [isOnline, online.isHost, online.room]);

  useEffect(() => {
    let raf = 0;
    const hazards = [0.6, 2.5, 4.4];
    const boosts = [1.4, 3.6, 5.2];

    const stepCar = (c: typeof p1Ref.current, isAi: boolean) => {
      if (isAi) {
        c.lane += Math.sin(c.ang * 2) * 0.4;
      } else {
        c.lane += c.steer * 1.9;
      }
      c.lane = Math.max(-34, Math.min(34, c.lane));

      let mod = 1;
      for (const h of hazards) {
        if (Math.abs((c.ang % (Math.PI * 2)) - h) < 0.14 && Math.abs(c.lane) < 14) mod = 0.65;
      }
      for (const b of boosts) {
        if (Math.abs((c.ang % (Math.PI * 2)) - b) < 0.14 && Math.abs(c.lane) > 12) mod = 1.45;
      }
      const prevAng = c.ang;
      c.ang += c.speed * mod;
      const prevTurns = Math.floor((prevAng + Math.PI / 2) / (Math.PI * 2));
      const curTurns = Math.floor((c.ang + Math.PI / 2) / (Math.PI * 2));
      if (curTurns > prevTurns) {
        c.laps += 1;
        soundEngine.playPop(c.laps);
      }
    };

    const tick = () => {
      if (isOnlineRef.current && !isHostRef.current) {
        if (canPlayRef.current && !winner) {
          p1Ref.current.ang += p1Ref.current.speed * 0.72;
          p2Ref.current.ang += p2Ref.current.speed * 0.72;
        }
      } else {
        const active = isOnlineRef.current ? canPlayRef.current && !winner : !paused && !winner;
        if (active) {
          if (isOnlineRef.current) {
            const gSteer = roomRef.current?.guestState?.steer;
            if (typeof gSteer === 'number') p2Ref.current.steer = gSteer;
          }

          stepCar(p1Ref.current, false);
          stepCar(p2Ref.current, !isOnlineRef.current && mode === 'ai');

          setP1Lap(Math.min(TOTAL_LAPS, p1Ref.current.laps + 1));
          setP2Lap(Math.min(TOTAL_LAPS, p2Ref.current.laps + 1));

          if (p1Ref.current.laps >= TOTAL_LAPS || p2Ref.current.laps >= TOTAL_LAPS) {
            const w: 'P1' | 'P2' = p1Ref.current.laps >= TOTAL_LAPS ? 'P1' : 'P2';
            setWinner(w);
            if (isOnlineRef.current && isHostRef.current && roomRef.current) {
              onlineRef.current.pushHostRealtimeState({
                statePayload: {
                  p1: [Number(p1Ref.current.ang.toFixed(3)), Math.round(p1Ref.current.lane), p1Ref.current.laps],
                  p2: [Number(p2Ref.current.ang.toFixed(3)), Math.round(p2Ref.current.lane), p2Ref.current.laps],
                },
                p1Score: p1Ref.current.laps,
                p2Score: p2Ref.current.laps,
                status: 'finished',
                winnerUid: w === 'P1' ? roomRef.current.hostUid : roomRef.current.guestUid,
                force: true,
              });
            } else if (!isOnlineRef.current && !reportedRef.current) {
              reportedRef.current = true;
              if (w === 'P1') soundEngine.playVictory();
              else soundEngine.playError();
              const dur = Math.max(8, Math.round((Date.now() - startMsRef.current) / 1000));
              onMatchFinish(w === 'P1' ? 'win' : 'loss', w === 'P1' ? 300 : 100, dur);
            }
          } else if (isOnlineRef.current && isHostRef.current) {
            onlineRef.current.pushHostRealtimeState({
              statePayload: {
                p1: [Number(p1Ref.current.ang.toFixed(3)), Math.round(p1Ref.current.lane), p1Ref.current.laps],
                p2: [Number(p2Ref.current.ang.toFixed(3)), Math.round(p2Ref.current.lane), p2Ref.current.laps],
              },
              p1Score: p1Ref.current.laps,
              p2Score: p2Ref.current.laps,
            });
          }
        }
      }

      const c = canvasRef.current;
      if (c) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (c.width !== W * dpr) { c.width = W * dpr; c.height = H * dpr; }
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          // Cyan infield/outfield matching IMG-20261212-WA0083.jpg
          ctx.fillStyle = '#00B8E6';
          ctx.fillRect(0, 0, W, H);

          const cx = W / 2;
          const cy = H / 2;
          const rx = 122;
          const ry = 190;

          // Bold black track border
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = 96;
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();

          // Dark asphalt loop
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 84;
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 4;
          ctx.setLineDash([14, 14]);
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          // Start/Finish line
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(cx, cy - ry - 42);
          ctx.lineTo(cx, cy - ry + 42);
          ctx.stroke();

          // Boost pads & cones
          [1.4, 3.6, 5.2].forEach((a) => {
            const x = cx + Math.cos(a) * (rx + 18);
            const y = cy + Math.sin(a) * (ry + 18);
            ctx.fillStyle = '#22D3EE';
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(x, y, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          });
          [0.6, 2.5, 4.4].forEach((a) => {
            const x = cx + Math.cos(a) * rx;
            const y = cy + Math.sin(a) * ry;
            ctx.fillStyle = '#F97316';
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(x, y, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          });

          const drawCar = (car: typeof p1Ref.current, color: string) => {
            const x = cx + Math.cos(car.ang) * (rx + car.lane);
            const y = cy + Math.sin(car.ang) * (ry + car.lane);
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(car.ang + Math.PI / 2);
            // Black outline body + racing stripe matching IMG-20261212-WA0083.jpg
            ctx.fillStyle = '#000000';
            ctx.beginPath();
            ctx.roundRect(-11, -17, 22, 34, 6);
            ctx.fill();
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.roundRect(-8, -14, 16, 28, 4);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(-2.5, -13, 5, 26);
            ctx.fillStyle = color;
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(-6, -5, 12, 11, 3);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          };
          drawCar(p2Ref.current, '#EF4444');
          drawCar(p1Ref.current, '#38BDF8');

          ctx.restore();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, winner, mode, onMatchFinish]);

  const setMySteer = (val: number) => {
    if (isOnline && !online.isHost) {
      p2Ref.current.steer = val;
      online.pushGuestRealtimeState({ steer: val }, true);
      return;
    }
    p1Ref.current.steer = val;
  };

  const handleExit = () => {
    if (isOnline) online.forfeitMatch().catch(() => {});
    onBack();
  };

  const isGuestOnline = isOnline && !online.isHost;

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-[#00B8E6] text-white select-none">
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

      <header className="px-3 py-2 bg-slate-900/90 border-b border-black/30 flex items-center justify-between gap-2 shrink-0">
        <button type="button" onClick={handleExit} className="min-h-[38px] px-2.5 rounded-xl bg-white/15 text-xs font-bold flex items-center gap-1">
          <ChevronLeft className="w-4 h-4" />
          <span>{isOnline ? 'Exit' : 'Menu'}</span>
        </button>

        {!isOnline ? (
          <div className="flex p-0.5 rounded-xl bg-black/40 border border-white/15">
            {(['ai', '2p'] as const).map((m) => (
              <button key={m} type="button" onClick={() => resetRace(m)} className={`px-3 py-1 rounded-lg text-xs font-black ${mode === m ? 'bg-emerald-400 text-slate-950' : 'text-slate-300'}`}>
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
          <div className="text-xs font-black text-amber-300">
            You drive {isGuestOnline ? 'Red Car (P2)' : 'Blue Car (P1)'}
          </div>
        )}

        {!isOnline ? (
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setPaused((p) => !p)} className="min-h-[36px] min-w-[36px] rounded-xl bg-white/15 flex items-center justify-center">
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
            <button type="button" onClick={() => resetRace()} className="min-h-[36px] min-w-[36px] rounded-xl bg-white/15 flex items-center justify-center">
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="w-10" />
        )}
      </header>

      <div className="px-4 pt-1.5 grid grid-cols-2 gap-2 shrink-0">
        <div className="rounded-xl bg-slate-900/85 border-2 border-black px-3 py-1 flex items-center justify-between">
          <span className="text-xs font-bold text-sky-300 truncate">{isOnline ? `${online.room?.player1Name || 'P1'} (Blue)` : 'P1 Blue'}</span>
          <span className="text-sm font-black">Lap {p1Lap}/{TOTAL_LAPS}</span>
        </div>
        <div className="rounded-xl bg-slate-900/85 border-2 border-black px-3 py-1 flex items-center justify-between">
          <span className="text-xs font-bold text-rose-300 truncate">{isOnline ? `${online.room?.player2Name || 'P2'} (Red)` : mode === 'ai' ? 'AI Red' : 'P2 Red'}</span>
          <span className="text-sm font-black">Lap {p2Lap}/{TOTAL_LAPS}</span>
        </div>
      </div>

      <main className="flex-1 min-h-0 flex flex-col items-center justify-between p-2 gap-2 relative">
        <div className="game-stage">
          <canvas ref={canvasRef} className="fit-360-500 rounded-2xl border-4 border-black shadow-2xl" />
        </div>

        <div className="w-full max-w-md shrink-0 flex items-center justify-between gap-2 pb-3 touch-none">
          <div className="flex items-center gap-2 flex-1">
            <button
              type="button"
              onPointerDown={() => setMySteer(-1)}
              onPointerUp={() => setMySteer(0)}
              onPointerLeave={() => setMySteer(0)}
              onPointerCancel={() => setMySteer(0)}
              className={`flex-1 min-h-[56px] rounded-2xl border-2 border-black font-black text-sm flex items-center justify-center gap-1 active:scale-95 shadow-lg ${
                isGuestOnline ? 'bg-rose-500 text-white' : 'bg-sky-400 text-slate-950'
              }`}
            >
              <ChevronLeft className="w-5 h-5" /> {isGuestOnline ? 'P2 In' : 'Steer In'}
            </button>
            <button
              type="button"
              onPointerDown={() => setMySteer(1)}
              onPointerUp={() => setMySteer(0)}
              onPointerLeave={() => setMySteer(0)}
              onPointerCancel={() => setMySteer(0)}
              className={`flex-1 min-h-[56px] rounded-2xl border-2 border-black font-black text-sm flex items-center justify-center gap-1 active:scale-95 shadow-lg ${
                isGuestOnline ? 'bg-rose-500 text-white' : 'bg-sky-400 text-slate-950'
              }`}
            >
              {isGuestOnline ? 'P2 Out' : 'Steer Out'} <ChevronRight className="w-5 h-5" />
            </button>
          </div>
          {!isOnline && mode === '2p' && (
            <div className="flex items-center gap-2 flex-1">
              <button type="button" onPointerDown={() => { p2Ref.current.steer = -1; }} onPointerUp={() => { p2Ref.current.steer = 0; }} onPointerLeave={() => { p2Ref.current.steer = 0; }} onPointerCancel={() => { p2Ref.current.steer = 0; }} className="flex-1 min-h-[56px] rounded-2xl bg-rose-500 border-2 border-black text-white font-black text-sm active:scale-95 shadow-lg">P2 In</button>
              <button type="button" onPointerDown={() => { p2Ref.current.steer = 1; }} onPointerUp={() => { p2Ref.current.steer = 0; }} onPointerLeave={() => { p2Ref.current.steer = 0; }} onPointerCancel={() => { p2Ref.current.steer = 0; }} className="flex-1 min-h-[56px] rounded-2xl bg-rose-500 border-2 border-black text-white font-black text-sm active:scale-95 shadow-lg">P2 Out</button>
            </div>
          )}
        </div>

        {!isOnline && winner && (
          <div className="absolute inset-0 bg-black/80 flex items-center justify-center p-4 z-20">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border-2 border-amber-400/60 p-6 text-center space-y-4">
              <Trophy className="w-10 h-10 text-amber-300 mx-auto animate-bounce" />
              <h2 className="text-2xl font-black">{winner === 'P1' ? 'Player 1' : mode === 'ai' ? 'AI' : 'Player 2'} Wins!</h2>
              <div className="flex flex-col gap-2">
                <button type="button" onClick={() => resetRace()} className="min-h-[44px] rounded-xl bg-emerald-400 text-slate-950 font-black text-sm">Race Again</button>
                <button type="button" onClick={onBack} className="min-h-[44px] rounded-xl bg-slate-800 text-white font-bold text-sm">Main Menu</button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
