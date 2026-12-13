import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Cpu, Flame, Pause, Play, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { soundEngine } from '../utils/sound';
import { OnlineMultiplayerProps } from '../types/game';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface SlotCarsGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const W = 340;
const H = 520;
const TOTAL_LAPS = 3;

// Closed looping circuit spline sampled into smooth track waypoints
function buildTrackPoints(): { x: number; y: number; tight: boolean }[] {
  const raw: [number, number, boolean][] = [
    [95, 160, false],
    [95, 85, true],
    [165, 58, true],
    [255, 85, true],
    [265, 165, false],
    [225, 235, true],
    [260, 320, true],
    [265, 425, true],
    [185, 465, true],
    [100, 430, true],
    [95, 315, false],
    [135, 240, true],
  ];
  const pts: { x: number; y: number; tight: boolean }[] = [];
  const N = raw.length;
  for (let i = 0; i < N; i++) {
    const p0 = raw[(i - 1 + N) % N];
    const p1 = raw[i];
    const p2 = raw[(i + 1) % N];
    const p3 = raw[(i + 2) % N];
    const steps = 20;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      pts.push({ x, y, tight: Boolean(p1[2]) });
    }
  }
  return pts;
}

const TRACK_PTS = buildTrackPoints();

export const SlotCarsGame: React.FC<SlotCarsGameProps> = ({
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
  const [mode, setMode] = useState<'2p' | 'bot'>('2p');
  const [phase, setPhase] = useState<'countdown' | 'playing' | 'paused' | 'ended'>(isOnline ? 'playing' : 'countdown');
  const [countdown, setCountdown] = useState<'3' | '2' | '1' | 'GO!'>('3');
  const [p1Lap, setP1Lap] = useState(1);
  const [p2Lap, setP2Lap] = useState(1);
  const [winner, setWinner] = useState<1 | 2 | null>(null);

  const throttleRef = useRef({ p1: false, p2: false });
  const simRef = useRef({
    c1: { idx: 0, speed: 0, lap: 1, spinOut: 0, heat: 0 },
    c2: { idx: 0, speed: 0, lap: 1, spinOut: 0, heat: 0 },
  });
  const phaseRef = useRef(phase);
  const modeRef = useRef(mode);
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);

  phaseRef.current = phase;
  modeRef.current = mode;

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
        onMatchFinish(outcome, outcome === 'win' ? 220 : Math.max(60, p1s * 60), dur);
      }
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  useEffect(() => {
    if (!isOnline || !online.room) return;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && !online.room.statePayload?.i1) {
      simRef.current = {
        c1: { idx: 0, speed: 0, lap: 1, spinOut: 0, heat: 0 },
        c2: { idx: 0, speed: 0, lap: 1, spinOut: 0, heat: 0 },
      };
      throttleRef.current = { p1: false, p2: false };
      reportedRef.current = false;
      startMsRef.current = Date.now();
      setP1Lap(1);
      setP2Lap(1);
      setWinner(null);
    }
  }, [isOnline, online.room?.roomId]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    setMode('2p');
    const payload = (online.room.statePayload || {}) as {
      i1?: number;
      i2?: number;
      s1?: number;
      s2?: number;
      h1?: number;
      h2?: number;
      l1?: number;
      l2?: number;
    };
    const guest = (online.room.guestState || {}) as { gas?: boolean };
    if (online.isHost) {
      throttleRef.current.p2 = Boolean(guest.gas);
    } else {
      if (typeof payload.i1 === 'number') simRef.current.c1.idx = payload.i1;
      if (typeof payload.i2 === 'number') simRef.current.c2.idx = payload.i2;
      if (typeof payload.s1 === 'number') simRef.current.c1.spinOut = payload.s1;
      if (typeof payload.s2 === 'number') simRef.current.c2.spinOut = payload.s2;
      if (typeof payload.h1 === 'number') simRef.current.c1.heat = payload.h1;
      if (typeof payload.h2 === 'number') simRef.current.c2.heat = payload.h2;
      if (typeof payload.l1 === 'number') {
        simRef.current.c1.lap = payload.l1;
        setP1Lap(Math.min(TOTAL_LAPS, payload.l1));
      }
      if (typeof payload.l2 === 'number') {
        simRef.current.c2.lap = payload.l2;
        setP2Lap(Math.min(TOTAL_LAPS, payload.l2));
      }
    }
    if (online.room.status === 'finished' || online.room.status === 'abandoned') {
      setPhase('ended');
    } else {
      setPhase('playing');
    }
  }, [isOnline, online.isHost, online.room]);

  const resetMatch = useCallback((nextMode: '2p' | 'bot') => {
    simRef.current = {
      c1: { idx: 0, speed: 0, lap: 1, spinOut: 0, heat: 0 },
      c2: { idx: 0, speed: 0, lap: 1, spinOut: 0, heat: 0 },
    };
    throttleRef.current = { p1: false, p2: false };
    reportedRef.current = false;
    startMsRef.current = Date.now();
    setMode(nextMode);
    setP1Lap(1);
    setP2Lap(1);
    setWinner(null);
    setCountdown('3');
    setPhase('countdown');
  }, []);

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

    const advanceCar = (
      car: { idx: number; speed: number; lap: number; spinOut: number; heat: number },
      gas: boolean,
      playerNum: 1 | 2
    ) => {
      const pt = TRACK_PTS[Math.floor(car.idx) % TRACK_PTS.length];
      if (car.spinOut > 0) {
        car.spinOut--;
        car.speed *= 0.88;
        return;
      }

      if (gas) {
        car.speed = Math.min(2.35, car.speed + 0.085);
      } else {
        car.speed = Math.max(0, car.speed - 0.06);
      }

      if (pt.tight && car.speed > 1.75) {
        car.heat += 3.5;
        if (car.heat >= 100) {
          car.spinOut = 48;
          car.heat = 0;
          car.speed = 0.2;
          soundEngine.playError();
        }
      } else {
        car.heat = Math.max(0, car.heat - 4);
      }

      const prevIdx = Math.floor(car.idx);
      car.idx += car.speed;
      if (car.idx >= TRACK_PTS.length) {
        car.idx -= TRACK_PTS.length;
        if (prevIdx > TRACK_PTS.length - 12) {
          car.lap++;
          if (playerNum === 1) setP1Lap(Math.min(TOTAL_LAPS, car.lap));
          else setP2Lap(Math.min(TOTAL_LAPS, car.lap));
          soundEngine.playPop(car.lap);

          if (car.lap > TOTAL_LAPS) {
            setWinner(playerNum);
            setPhase('ended');
            const onl = onlineRef.current;
            if (isOnline && onl.room) {
              onl.pushHostRealtimeState({
                statePayload: {
                  i1: Math.round(simRef.current.c1.idx),
                  i2: Math.round(simRef.current.c2.idx),
                  s1: simRef.current.c1.spinOut,
                  s2: simRef.current.c2.spinOut,
                  h1: Math.round(simRef.current.c1.heat),
                  h2: Math.round(simRef.current.c2.heat),
                  l1: simRef.current.c1.lap,
                  l2: simRef.current.c2.lap,
                },
                p1Score: Math.min(TOTAL_LAPS, simRef.current.c1.lap),
                p2Score: Math.min(TOTAL_LAPS, simRef.current.c2.lap),
                status: 'finished',
                winnerUid: playerNum === 1 ? onl.room.hostUid : onl.room.guestUid,
                force: true,
              });
              return;
            }
            if (!reportedRef.current) {
              reportedRef.current = true;
              soundEngine.playVictory();
              const dur = Math.max(5, Math.round((Date.now() - startMsRef.current) / 1000));
              onMatchFinish(playerNum === 1 ? 'win' : 'loss', playerNum === 1 ? 220 : 60, dur);
            }
          }
        }
      }
    };

    const drawCar = (
      ctx: CanvasRenderingContext2D,
      idx: number,
      laneOffset: number,
      color: string,
      car: { spinOut: number; heat: number }
    ) => {
      const len = TRACK_PTS.length;
      const i0 = Math.floor(idx) % len;
      const i1 = (i0 + 1) % len;
      const p0 = TRACK_PTS[i0];
      const p1 = TRACK_PTS[i1];
      const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const nx = -Math.sin(angle);
      const ny = Math.cos(angle);
      const x = p0.x + nx * laneOffset;
      const y = p0.y + ny * laneOffset;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle + (car.spinOut > 0 ? car.spinOut * 0.45 : 0));

      ctx.fillStyle = color;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-11, -6.5, 22, 13, 3.5);
      ctx.fill();
      ctx.stroke();

      // Windshield
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(1, -4, 5, 8);

      // Flame warning on curve overheat
      if (car.heat > 55) {
        ctx.fillStyle = '#F97316';
        ctx.beginPath();
        ctx.arc(-14, 0, 4 + Math.random() * 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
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

      ctx.fillStyle = '#141B29';
      ctx.fillRect(0, 0, W, H);

      // Draw Red/White Outer Curbs + Dark Asphalt Track
      const tracePath = () => {
        ctx.beginPath();
        TRACK_PTS.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.closePath();
      };

      tracePath();
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 52;
      ctx.lineJoin = 'round';
      ctx.stroke();

      tracePath();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 52;
      ctx.setLineDash([10, 10]);
      ctx.stroke();
      ctx.setLineDash([]);

      tracePath();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 42;
      ctx.stroke();

      // Inner two-lane divider slots
      tracePath();
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Start / Finish Line
      const s0 = TRACK_PTS[0];
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(s0.x - 22, s0.y - 4, 44, 8);

      drawCar(ctx, simRef.current.c2.idx, -9, '#EF4444', simRef.current.c2);
      drawCar(ctx, simRef.current.c1.idx, 9, '#38BDF8', simRef.current.c1);

      ctx.restore();
    };

    const tick = () => {
      const onl = onlineRef.current;
      if (phaseRef.current === 'playing' && (!isOnline || (onl.canPlay && onl.isHost))) {
        const s = simRef.current;
        const botPt = TRACK_PTS[Math.floor(s.c2.idx) % TRACK_PTS.length];
        const botGas = !isOnline && modeRef.current === 'bot' ? !botPt.tight || s.c2.speed < 1.6 : throttleRef.current.p2;
        advanceCar(s.c1, throttleRef.current.p1, 1);
        advanceCar(s.c2, botGas, 2);
        if (isOnline && onl.room && onl.isHost) {
          onl.pushHostRealtimeState({
            statePayload: {
              i1: Math.round(s.c1.idx),
              i2: Math.round(s.c2.idx),
              s1: s.c1.spinOut,
              s2: s.c2.spinOut,
              h1: Math.round(s.c1.heat),
              h2: Math.round(s.c2.heat),
              l1: s.c1.lap,
              l2: s.c2.lap,
            },
            p1Score: Math.min(TOTAL_LAPS, s.c1.lap),
            p2Score: Math.min(TOTAL_LAPS, s.c2.lap),
            status: 'playing',
          });
        }
      }
      draw();
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isOnline, onMatchFinish]);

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
            Online Slot Cars · {online.isHost ? 'Blue Car' : 'Red Car'}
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
        <span className="text-rose-400">{mode === 'bot' ? 'Bot' : 'P2'} Red: Lap {p2Lap}/{TOTAL_LAPS}</span>
        <span className="text-amber-300 flex items-center gap-1">
          <Flame className="w-3.5 h-3.5" />
          Ease off in curves!
        </span>
        <span className="text-sky-400">P1 Blue: Lap {p1Lap}/{TOTAL_LAPS}</span>
      </div>

      {/* Top Throttle (P2 Local only) */}
      {!isOnline && mode === '2p' && (
        <div className="w-full px-3 sm:px-6 pt-1.5 shrink-0">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              throttleRef.current.p2 = true;
            }}
            onPointerUp={() => {
              throttleRef.current.p2 = false;
            }}
            onPointerLeave={() => {
              throttleRef.current.p2 = false;
            }}
            onPointerCancel={() => {
              throttleRef.current.p2 = false;
            }}
            className="w-full h-11 rounded-2xl bg-rose-600 active:bg-rose-500 font-black text-sm shadow touch-none"
          >
            HOLD: P2 RED GAS
          </button>
        </div>
      )}

      <main className="game-stage p-1.5 sm:p-2 relative">
        <canvas
          ref={canvasRef}
          className="fit-340-520 rounded-2xl border-2 border-slate-800 shadow-2xl"
        />

        {phase === 'countdown' && (
          <div className="absolute inset-0 bg-black/55 flex items-center justify-center pointer-events-none">
            <span className="text-6xl font-black text-amber-300 animate-bounce">{countdown}</span>
          </div>
        )}

        {phase === 'paused' && (
          <div className="absolute inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-slate-700 p-6 text-center space-y-4">
              <h2 className="text-xl font-black">Race Paused</h2>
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

      {/* Bottom Throttle (Host Blue locally/online, Guest Red online) */}
      <div className="w-full px-3 sm:px-6 pb-3 pt-1.5 shrink-0">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            if (isOnline && !online.isHost) {
              online.pushGuestRealtimeState({ gas: true }, true);
            } else {
              throttleRef.current.p1 = true;
            }
          }}
          onPointerUp={() => {
            if (isOnline && !online.isHost) {
              online.pushGuestRealtimeState({ gas: false }, true);
            } else {
              throttleRef.current.p1 = false;
            }
          }}
          onPointerLeave={() => {
            if (isOnline && !online.isHost) {
              online.pushGuestRealtimeState({ gas: false }, true);
            } else {
              throttleRef.current.p1 = false;
            }
          }}
          onPointerCancel={() => {
            if (isOnline && !online.isHost) {
              online.pushGuestRealtimeState({ gas: false }, true);
            } else {
              throttleRef.current.p1 = false;
            }
          }}
          className={`w-full h-16 rounded-2xl font-black text-base shadow-xl border-2 border-white/25 active:scale-[0.98] touch-none ${
            isOnline && !online.isHost ? 'bg-rose-600 active:bg-rose-500' : 'bg-blue-600 active:bg-blue-500'
          }`}
        >
          {isOnline && !online.isHost ? 'HOLD: P2 RED GAS' : 'HOLD: P1 BLUE GAS'}
        </button>
      </div>
    </div>
  );
};
