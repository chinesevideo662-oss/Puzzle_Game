import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, RotateCcw, Trophy, Users, Wifi, Zap } from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface SpinWarGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const SIZE = 320;
const CX = SIZE / 2;
const CY = SIZE / 2;
const ARENA_R = 142;
const TOP_R = 20;

export const SpinWarGame: React.FC<SpinWarGameProps> = ({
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
  const [p1Spin, setP1Spin] = useState(100);
  const [p2Spin, setP2Spin] = useState(100);
  const [winner, setWinner] = useState<1 | 2 | null>(null);

  const isOnline = Boolean(activeOnlineRoom && currentUserUid);
  const isHostPlayer = activeOnlineRoom?.hostUid === currentUserUid;
  const online = useOnlineMatch({
    initialRoom: activeOnlineRoom,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1, p2) => {
      onRecordOnlineResult?.(outcome, (isHostPlayer ? p1 : p2) + (outcome === 'win' ? 100 : 20), 30);
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  const s1Ref = useRef({ x: CX - 55, y: CY + 30, vx: 2.8, vy: -1.8, spin: 100, angle: 0 });
  const s2Ref = useRef({ x: CX + 55, y: CY - 30, vx: -2.8, vy: 1.8, spin: 100, angle: 0 });
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);
  const guestDashSeqRef = useRef(0);
  const lastHandledGuestDashSeqRef = useRef(0);

  const isOnlineRef = useRef(isOnline);
  const isHostRef = useRef(online.isHost);
  const canPlayRef = useRef(online.canPlay);
  const roomRef = useRef(online.room);

  isOnlineRef.current = isOnline;
  isHostRef.current = online.isHost;
  canPlayRef.current = online.canPlay;
  roomRef.current = online.room;

  const resetGame = useCallback((nextMode: 'ai' | '2p' = mode) => {
    setMode(nextMode);
    s1Ref.current = { x: CX - 55, y: CY + 30, vx: 2.8, vy: -1.8, spin: 100, angle: 0 };
    s2Ref.current = { x: CX + 55, y: CY - 30, vx: -2.8, vy: 1.8, spin: 100, angle: 0 };
    setP1Spin(100);
    setP2Spin(100);
    setWinner(null);
    reportedRef.current = false;
    startMsRef.current = Date.now();
  }, [mode]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    lastHandledGuestDashSeqRef.current = 0;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && !online.room.statePayload?.s1) {
      s1Ref.current = { x: CX - 55, y: CY + 30, vx: 2.8, vy: -1.8, spin: 100, angle: 0 };
      s2Ref.current = { x: CX + 55, y: CY - 30, vx: -2.8, vy: 1.8, spin: 100, angle: 0 };
      setP1Spin(100);
      setP2Spin(100);
      setWinner(null);
    }
  }, [isOnline, online.room?.roomId]);

  // Guest mirrors Host stadium state
  useEffect(() => {
    if (!isOnline || online.isHost || !online.room) return;
    const r = online.room;
    const sp = r.statePayload || {};
    if (Array.isArray(sp.s1) && sp.s1.length >= 3) {
      s1Ref.current.x = Number(sp.s1[0]);
      s1Ref.current.y = Number(sp.s1[1]);
      s1Ref.current.spin = Number(sp.s1[2]);
      setP1Spin(Math.round(s1Ref.current.spin));
    }
    if (Array.isArray(sp.s2) && sp.s2.length >= 3) {
      s2Ref.current.x = Number(sp.s2[0]);
      s2Ref.current.y = Number(sp.s2[1]);
      s2Ref.current.spin = Number(sp.s2[2]);
      setP2Spin(Math.round(s2Ref.current.spin));
    }
    if (r.status === 'finished' || r.status === 'abandoned') {
      setWinner(r.winnerUid === r.hostUid ? 1 : 2);
    }
  }, [isOnline, online.isHost, online.room]);

  const declareWinner = useCallback(
    (w: 1 | 2) => {
      setWinner(w);
      if (w === 1 || mode === '2p') soundEngine.playVictory();
      else soundEngine.playError();
      if (isOnlineRef.current && isHostRef.current && roomRef.current) {
        onlineRef.current.pushHostRealtimeState({
          statePayload: {
            s1: [Math.round(s1Ref.current.x), Math.round(s1Ref.current.y), Math.round(s1Ref.current.spin)],
            s2: [Math.round(s2Ref.current.x), Math.round(s2Ref.current.y), Math.round(s2Ref.current.spin)],
          },
          p1Score: Math.round(s1Ref.current.spin),
          p2Score: Math.round(s2Ref.current.spin),
          status: 'finished',
          winnerUid: w === 1 ? roomRef.current.hostUid : roomRef.current.guestUid,
          force: true,
        });
      } else if (!isOnlineRef.current && !reportedRef.current) {
        reportedRef.current = true;
        const dur = Math.max(5, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(w === 1 ? 'win' : mode === '2p' ? 'win' : 'loss', Math.round(s1Ref.current.spin) + (w === 1 ? 100 : 20), dur);
      }
    },
    [mode, onMatchFinish]
  );

  const dashPlayer = (player: 1 | 2) => {
    if (winner) return;
    if (isOnline && !online.canPlay) return;
    if (isOnline && !online.isHost) {
      guestDashSeqRef.current += 1;
      online.pushGuestRealtimeState({ dashSeq: guestDashSeqRef.current }, true);
      soundEngine.playArrowSlide();
      return;
    }
    const self = player === 1 ? s1Ref.current : s2Ref.current;
    const foe = player === 1 ? s2Ref.current : s1Ref.current;
    const ang = Math.atan2(foe.y - self.y, foe.x - self.x);
    self.vx += Math.cos(ang) * 3.6;
    self.vy += Math.sin(ang) * 3.6;
    self.spin = Math.max(5, self.spin - 2);
    soundEngine.playArrowSlide();
  };

  useEffect(() => {
    let raf = 0;
    let frame = 0;
    const loop = () => {
      frame++;
      if (isOnlineRef.current && !isHostRef.current) {
        s1Ref.current.angle += 0.35;
        s2Ref.current.angle += 0.35;
      } else if (!winner && (!isOnlineRef.current || canPlayRef.current)) {
        const s1 = s1Ref.current;
        const s2 = s2Ref.current;

        if (isOnlineRef.current) {
          const dSeq = roomRef.current?.guestState?.dashSeq;
          if (typeof dSeq === 'number' && dSeq > lastHandledGuestDashSeqRef.current) {
            lastHandledGuestDashSeqRef.current = dSeq;
            const ang = Math.atan2(s1.y - s2.y, s1.x - s2.x);
            s2.vx += Math.cos(ang) * 3.6;
            s2.vy += Math.sin(ang) * 3.6;
            s2.spin = Math.max(5, s2.spin - 2);
            soundEngine.playArrowSlide();
          }
        }

        for (const s of [s1, s2]) {
          const dx = CX - s.x;
          const dy = CY - s.y;
          s.vx += dx * 0.0012;
          s.vy += dy * 0.0012;
          s.vx *= 0.992;
          s.vy *= 0.992;
          s.x += s.vx;
          s.y += s.vy;
          s.spin = Math.max(0, s.spin - 0.035);
          s.angle += 0.35;
        }

        if (!isOnlineRef.current && mode === 'ai' && frame % 70 === 0) {
          const ang = Math.atan2(s1.y - s2.y, s1.x - s2.x);
          s2.vx += Math.cos(ang) * 2.5;
          s2.vy += Math.sin(ang) * 2.5;
        }

        let clashed = false;
        const dx = s2.x - s1.x;
        const dy = s2.y - s1.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0 && dist < TOP_R * 2) {
          clashed = true;
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = TOP_R * 2 - dist;
          s1.x -= nx * overlap * 0.5;
          s1.y -= ny * overlap * 0.5;
          s2.x += nx * overlap * 0.5;
          s2.y += ny * overlap * 0.5;

          const relSpeed = Math.hypot(s1.vx - s2.vx, s1.vy - s2.vy);
          const impulse = Math.max(3.5, relSpeed * 1.15);
          s1.vx = -nx * impulse;
          s1.vy = -ny * impulse;
          s2.vx = nx * impulse;
          s2.vy = ny * impulse;

          s1.spin = Math.max(0, s1.spin - 4);
          s2.spin = Math.max(0, s2.spin - 4);
          soundEngine.playClack(0.95);
        }

        if (frame % 6 === 0) {
          setP1Spin(Math.round(s1.spin));
          setP2Spin(Math.round(s2.spin));
        }

        const d1 = Math.hypot(s1.x - CX, s1.y - CY);
        const d2 = Math.hypot(s2.x - CX, s2.y - CY);
        if (d1 > ARENA_R - 4 || s1.spin <= 0) {
          declareWinner(2);
        } else if (d2 > ARENA_R - 4 || s2.spin <= 0) {
          declareWinner(1);
        } else if (isOnlineRef.current && isHostRef.current) {
          onlineRef.current.pushHostRealtimeState({
            statePayload: {
              s1: [Math.round(s1.x), Math.round(s1.y), Math.round(s1.spin)],
              s2: [Math.round(s2.x), Math.round(s2.y), Math.round(s2.spin)],
            },
            p1Score: Math.round(s1.spin),
            p2Score: Math.round(s2.spin),
            force: clashed,
          });
        }
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(0, 0, SIZE, SIZE);

          const grad = ctx.createRadialGradient(CX, CY, 20, CX, CY, ARENA_R);
          grad.addColorStop(0, '#334155');
          grad.addColorStop(1, '#1E293B');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(CX, CY, ARENA_R, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 4;
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255,255,255,0.12)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(CX, CY, ARENA_R * 0.55, 0, Math.PI * 2);
          ctx.stroke();

          const drawTop = (s: typeof s1Ref.current, color: string, accent: string) => {
            ctx.save();
            ctx.translate(s.x, s.y);
            ctx.rotate(s.angle);
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(0, 0, TOP_R, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = 3;
            ctx.stroke();

            ctx.fillStyle = accent;
            for (let i = 0; i < 3; i++) {
              const a = (i * Math.PI * 2) / 3;
              ctx.beginPath();
              ctx.arc(Math.cos(a) * 10, Math.sin(a) * 10, 4.5, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(0, 0, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          };

          drawTop(s1Ref.current, '#2563EB', '#38BDF8');
          drawTop(s2Ref.current, '#DC2626', '#FACC15');
        }
      }

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [declareWinner, mode, winner]);

  const handleExit = () => {
    if (isOnline) online.forfeitMatch().catch(() => {});
    onBack();
  };

  const myIsGuest = isOnline && !online.isHost;

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden bg-gradient-to-b from-[#1E1B4B] via-[#0F172A] to-[#020617] text-white select-none">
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

      <header className="shrink-0 px-3 pt-2.5 pb-2 flex items-center justify-between gap-2 border-b border-white/10 bg-black/30">
        <button
          type="button"
          onClick={handleExit}
          className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-1.5 text-xs font-bold"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{isOnline ? 'Exit' : 'Back'}</span>
        </button>

        {!isOnline ? (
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
            {onOpenFriends && (
              <button
                type="button"
                onClick={onOpenFriends}
                className="px-2.5 py-1 rounded-lg text-[11px] font-black text-emerald-300 flex items-center gap-1"
              >
                <Wifi className="w-3.5 h-3.5" />
                <span>Online</span>
              </button>
            )}
          </div>
        ) : (
          <div className="text-xs font-black text-amber-300">
            You spin {myIsGuest ? 'Red Top (P2)' : 'Blue Top (P1)'}
          </div>
        )}

        {!isOnline ? (
          <button
            type="button"
            onClick={() => resetGame(mode)}
            className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
            aria-label="Restart"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        ) : (
          <div className="w-9" />
        )}
      </header>

      <main className="flex-1 min-h-0 flex flex-col items-center justify-between py-3 px-4 max-w-md mx-auto w-full">
        <div className="w-full flex items-center justify-between gap-2">
          <div className="flex-1">
            <div className="flex justify-between text-[11px] font-black text-rose-300 mb-1">
              <span className="truncate max-w-[140px]">
                {isOnline ? `${online.room?.player2Name || 'P2'} (Red)` : mode === 'ai' ? 'AI SPINNER' : 'PLAYER 2'}
              </span>
              <span>{p2Spin}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full bg-rose-500 transition-all" style={{ width: `${p2Spin}%` }} />
            </div>
          </div>
          {!isOnline && mode === '2p' && (
            <button
              type="button"
              onPointerDown={() => dashPlayer(2)}
              className="px-4 min-h-[42px] rounded-2xl bg-rose-500 text-white font-black text-xs flex items-center gap-1 active:scale-90"
            >
              <Zap className="w-4 h-4" />
              <span>P2 CLASH</span>
            </button>
          )}
        </div>

        <canvas
          ref={canvasRef}
          width={SIZE}
          height={SIZE}
          className="w-[min(80vw,310px)] aspect-square rounded-full border-4 border-amber-400/40 shadow-2xl"
        />

        <div className="w-full flex items-center justify-between gap-3 pb-2">
          <div className="flex-1">
            <div className="flex justify-between text-[11px] font-black text-sky-300 mb-1">
              <span className="truncate max-w-[140px]">
                {isOnline ? `${online.room?.player1Name || 'P1'} (Blue)` : 'PLAYER 1'}
              </span>
              <span>{p1Spin}%</span>
            </div>
            <div className="h-3 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full bg-sky-400 transition-all" style={{ width: `${p1Spin}%` }} />
            </div>
          </div>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              dashPlayer(myIsGuest ? 2 : 1);
            }}
            className={`px-6 min-h-[56px] rounded-2xl font-black text-sm flex items-center gap-2 shadow-xl active:scale-90 touch-none ${
              myIsGuest
                ? 'bg-gradient-to-r from-rose-500 to-red-600 text-white'
                : 'bg-gradient-to-r from-sky-400 to-blue-500 text-slate-950'
            }`}
          >
            <Zap className="w-5 h-5" />
            <span>CLASH BOOST</span>
          </button>
        </div>
      </main>

      {!isOnline && winner && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#1E1B4B] border-2 border-amber-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">
              {winner === 1 ? 'Player 1 Wins Spin War!' : mode === 'ai' ? 'AI Spinner Wins!' : 'Player 2 Wins!'}
            </h2>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => resetGame(mode)}
                className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-sm"
              >
                Battle Again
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
