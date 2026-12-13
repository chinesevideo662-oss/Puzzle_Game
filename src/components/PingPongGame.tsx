import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { soundEngine } from '../utils/sound';
import { OnlineMultiplayerProps } from '../types/game';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface PingPongGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const W = 320;
const H = 500;
const PADDLE_W = 68;
const PADDLE_H = 12;
const BALL_R = 8;
const WIN_SCORE = 11;

export const PingPongGame: React.FC<PingPongGameProps> = ({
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
  const [mode, setMode] = useState<'ai' | '2p'>(isOnline ? '2p' : 'ai');
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [winner, setWinner] = useState<1 | 2 | null>(null);

  const p1XRef = useRef(W / 2);
  const p2XRef = useRef(W / 2);
  const ballRef = useRef({ x: W / 2, y: H / 2, vx: 3.2, vy: 4.5, spin: 0 });
  const trailRef = useRef<Array<{ x: number; y: number }>>([]);
  const p1ScoreRef = useRef(0);
  const p2ScoreRef = useRef(0);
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
        const dur = Math.max(8, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(outcome, p1s * 20, dur);
      }
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  useEffect(() => {
    if (!isOnline || !online.room) return;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && !online.room.statePayload?.bx) {
      p1XRef.current = W / 2;
      p2XRef.current = W / 2;
      p1ScoreRef.current = 0;
      p2ScoreRef.current = 0;
      trailRef.current = [];
      reportedRef.current = false;
      startMsRef.current = Date.now();
      setP1Score(0);
      setP2Score(0);
      setWinner(null);
    }
  }, [isOnline, online.room?.roomId]);

  // Sync incoming online room state
  useEffect(() => {
    if (!isOnline || !online.room) return;
    setMode('2p');
    const payload = (online.room.statePayload || {}) as {
      bx?: number;
      by?: number;
      bvx?: number;
      bvy?: number;
      p1x?: number;
    };
    const guest = (online.room.guestState || {}) as { x?: number };
    if (online.isHost) {
      if (typeof guest.x === 'number') {
        p2XRef.current = guest.x;
      }
    } else {
      if (typeof payload.p1x === 'number') p1XRef.current = payload.p1x;
      if (typeof payload.bx === 'number' && typeof payload.by === 'number') {
        ballRef.current.x = payload.bx;
        ballRef.current.y = payload.by;
        if (typeof payload.bvx === 'number') ballRef.current.vx = payload.bvx;
        if (typeof payload.bvy === 'number') ballRef.current.vy = payload.bvy;
      }
      p1ScoreRef.current = online.room.p1Score;
      p2ScoreRef.current = online.room.p2Score;
      setP1Score(online.room.p1Score);
      setP2Score(online.room.p2Score);
    }
    if (online.room.status === 'finished' || online.room.status === 'abandoned') {
      setWinner(online.room.winnerUid === online.room.hostUid ? 1 : 2);
    } else {
      setWinner(null);
    }
  }, [isOnline, online.isHost, online.room]);

  const serveBall = useCallback((towardsBottom: boolean) => {
    const dirX = (Math.random() < 0.5 ? -1 : 1) * (2.2 + Math.random() * 1.4);
    ballRef.current = {
      x: W / 2,
      y: H / 2,
      vx: dirX,
      vy: (towardsBottom ? 1 : -1) * 4.5,
      spin: 0,
    };
  }, []);

  const resetGame = useCallback(
    (nextMode: 'ai' | '2p' = mode) => {
      setMode(nextMode);
      p1XRef.current = W / 2;
      p2XRef.current = W / 2;
      p1ScoreRef.current = 0;
      p2ScoreRef.current = 0;
      setP1Score(0);
      setP2Score(0);
      setWinner(null);
      reportedRef.current = false;
      startMsRef.current = Date.now();
      serveBall(true);
    },
    [mode, serveBall]
  );

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const onl = onlineRef.current;
      const activeSim = !winner && (!isOnline || (onl.canPlay && onl.isHost));
      if (activeSim) {
        const b = ballRef.current;

        // AI tracking
        if (!isOnline && mode === 'ai') {
          const speed = difficulty === 'easy' ? 2.7 : difficulty === 'medium' ? 4.1 : 5.8;
          const target = b.vy < 0 ? b.x : W / 2;
          if (p2XRef.current < target - 4) p2XRef.current = Math.min(W - PADDLE_W / 2 - 8, p2XRef.current + speed);
          else if (p2XRef.current > target + 4) p2XRef.current = Math.max(PADDLE_W / 2 + 8, p2XRef.current - speed);
        }

        b.x += b.vx + b.spin * 0.25;
        b.y += b.vy;
        b.spin *= 0.99;

        if (b.x - BALL_R < 10) {
          b.x = 10 + BALL_R;
          b.vx = Math.abs(b.vx);
          soundEngine.playClack(0.3);
        } else if (b.x + BALL_R > W - 10) {
          b.x = W - 10 - BALL_R;
          b.vx = -Math.abs(b.vx);
          soundEngine.playClack(0.3);
        }

        // Bottom paddle (P1)
        const p1Y = H - 36;
        if (b.vy > 0 && b.y + BALL_R >= p1Y && b.y - BALL_R <= p1Y + PADDLE_H) {
          if (Math.abs(b.x - p1XRef.current) <= PADDLE_W / 2 + BALL_R) {
            const offset = (b.x - p1XRef.current) / (PADDLE_W / 2);
            const speed = Math.min(9.5, Math.hypot(b.vx, b.vy) * 1.04);
            b.vx = offset * 5.2;
            b.vy = -Math.max(4.4, Math.sqrt(Math.max(16, speed * speed - b.vx * b.vx)));
            b.spin = offset * 1.8;
            b.y = p1Y - BALL_R;
            soundEngine.playRacketHit();
          }
        }

        // Top paddle (P2 / AI)
        const p2Y = 24;
        if (b.vy < 0 && b.y - BALL_R <= p2Y + PADDLE_H && b.y + BALL_R >= p2Y) {
          if (Math.abs(b.x - p2XRef.current) <= PADDLE_W / 2 + BALL_R) {
            const offset = (b.x - p2XRef.current) / (PADDLE_W / 2);
            const speed = Math.min(9.5, Math.hypot(b.vx, b.vy) * 1.04);
            b.vx = offset * 5.2;
            b.vy = Math.max(4.4, Math.sqrt(Math.max(16, speed * speed - b.vx * b.vx)));
            b.spin = offset * 1.8;
            b.y = p2Y + PADDLE_H + BALL_R;
            soundEngine.playRacketHit();
          }
        }

        let scored = false;
        let winSide: 1 | 2 | null = null;
        if (b.y < -BALL_R) {
          p1ScoreRef.current += 1;
          setP1Score(p1ScoreRef.current);
          soundEngine.playPop(3);
          scored = true;
          if (p1ScoreRef.current >= WIN_SCORE) {
            winSide = 1;
          } else {
            serveBall(false);
          }
        } else if (b.y > H + BALL_R) {
          p2ScoreRef.current += 1;
          setP2Score(p2ScoreRef.current);
          if (mode === '2p') soundEngine.playPop(3);
          else soundEngine.playError();
          scored = true;
          if (p2ScoreRef.current >= WIN_SCORE) {
            winSide = 2;
          } else {
            serveBall(true);
          }
        }

        if (winSide) {
          setWinner(winSide);
          if (!isOnline) {
            if (winSide === 1 || mode === '2p') soundEngine.playVictory();
            if (!reportedRef.current) {
              reportedRef.current = true;
              const dur = Math.max(8, Math.round((Date.now() - startMsRef.current) / 1000));
              onMatchFinish(winSide === 1 ? 'win' : mode === '2p' ? 'win' : 'loss', p1ScoreRef.current * 20, dur);
            }
          }
        }

        if (isOnline && onl.room) {
          onl.pushHostRealtimeState({
            statePayload: {
              bx: Math.round(b.x * 10) / 10,
              by: Math.round(b.y * 10) / 10,
              bvx: Math.round(b.vx * 100) / 100,
              bvy: Math.round(b.vy * 100) / 100,
              p1x: Math.round(p1XRef.current * 10) / 10,
            },
            p1Score: p1ScoreRef.current,
            p2Score: p2ScoreRef.current,
            status: winSide ? 'finished' : 'playing',
            winnerUid: winSide ? (winSide === 1 ? onl.room.hostUid : onl.room.guestUid) : '',
            force: scored || Boolean(winSide),
          });
        }
      } else if (isOnline && !onl.isHost && onl.canPlay && !winner) {
        // Guest light visual prediction between snapshots
        const b = ballRef.current;
        b.x += b.vx * 0.65;
        b.y += b.vy * 0.65;
        if (b.x < 10 + BALL_R || b.x > W - 10 - BALL_R) b.vx = -b.vx;
      }

      // Update ball trail
      trailRef.current.push({ x: ballRef.current.x, y: ballRef.current.y });
      if (trailRef.current.length > 9) trailRef.current.shift();

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          // Golden table surround + green court matching attached screenshot
          ctx.fillStyle = '#F3C353';
          ctx.fillRect(0, 0, W, H);

          const padX = 16;
          const padY = 58;
          const courtW = W - padX * 2;
          const courtH = H - padY * 2;

          ctx.fillStyle = '#62C335';
          ctx.fillRect(padX, padY, courtW, courtH);
          ctx.strokeStyle = '#0B0F17';
          ctx.lineWidth = 6;
          ctx.strokeRect(padX, padY, courtW, courtH);

          // Crisp white center stripe
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(W / 2 - 4, padY + 3, 8, courtH - 6);

          // Center net with black outline
          ctx.fillStyle = '#0B0F17';
          ctx.fillRect(padX, H / 2 - 3, courtW, 6);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(padX, H / 2 - 1.5, courtW, 3);

          // Ball trail
          if (trailRef.current.length > 1) {
            for (let i = 0; i < trailRef.current.length - 1; i++) {
              const t = trailRef.current[i];
              const alpha = ((i + 1) / trailRef.current.length) * 0.45;
              ctx.fillStyle = `rgba(255,255,255,${alpha})`;
              ctx.beginPath();
              ctx.arc(t.x, t.y, BALL_R * (0.45 + (i / trailRef.current.length) * 0.55), 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Cartoon Paddles (Top Blue, Bottom Red)
          const drawCartoonPaddle = (cx: number, cy: number, color: string, isTop: boolean) => {
            ctx.fillStyle = 'rgba(0,0,0,0.16)';
            ctx.beginPath();
            ctx.arc(cx + 4, cy + 4, 24, 0, Math.PI * 2);
            ctx.fill();

            // Handle
            ctx.fillStyle = color;
            ctx.strokeStyle = '#0B0F17';
            ctx.lineWidth = 4;
            const hx = cx - 6;
            const hy = isTop ? cy - 36 : cy + 16;
            ctx.fillRect(hx, hy, 12, 20);
            ctx.strokeRect(hx, hy, 12, 20);

            // Paddle head
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(cx, cy, 24, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            // Black cross grip bar
            ctx.beginPath();
            ctx.moveTo(cx - 21, isTop ? cy - 6 : cy + 6);
            ctx.lineTo(cx + 21, isTop ? cy - 6 : cy + 6);
            ctx.stroke();
          };

          drawCartoonPaddle(p2XRef.current, 66, '#0EA5E9', true);
          drawCartoonPaddle(p1XRef.current, H - 66, '#EF4444', false);

          // Bold black-outlined white ping pong ball
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          ctx.beginPath();
          ctx.arc(ballRef.current.x + 26, ballRef.current.y + 4, 6, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#0B0F17';
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.arc(ballRef.current.x, ballRef.current.y, BALL_R + 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [difficulty, isOnline, mode, onMatchFinish, serveBall, winner]);

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (winner || !canvasRef.current) return;
    const onl = onlineRef.current;
    if (isOnline && !onl.canPlay) return;
    if (e.type === 'pointerdown') {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure
      }
    }
    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.max(PADDLE_W / 2 + 12, Math.min(W - PADDLE_W / 2 - 12, ((e.clientX - rect.left) / rect.width) * W));
    if (isOnline) {
      if (onl.isHost) {
        p1XRef.current = x;
      } else {
        p2XRef.current = x;
        onl.pushGuestRealtimeState({ x: Math.round(x * 10) / 10 });
      }
      return;
    }
    const yPct = (e.clientY - rect.top) / rect.height;
    if (mode === '2p' && yPct < 0.5) {
      p2XRef.current = x;
    } else {
      p1XRef.current = x;
    }
  };

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden bg-gradient-to-b from-[#0C4A6E] via-[#0F172A] to-[#020617] text-white select-none">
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
            Online Ping Pong · {online.isHost ? 'Bottom Red' : 'Top Blue'}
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
              aria-label="Restart"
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
        <span className="text-sky-300">P1: {p1Score}</span>
        {mode === 'ai' ? (
          <div className="flex gap-1">
            {(['easy', 'medium', 'hard'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDifficulty(d)}
                className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                  difficulty === d ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white/70'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-amber-300">First to {WIN_SCORE}</span>
        )}
        <span className="text-rose-300">
          {mode === 'ai' ? 'AI' : 'P2'}: {p2Score}
        </span>
      </div>

      <main className="flex-1 min-h-0 flex items-center justify-center p-2 relative bg-[#F3C353]">
        <div className="absolute left-0 top-1/2 -translate-y-1/2 z-10 bg-white text-slate-900 font-black text-xs px-2 py-4 rounded-r-full shadow-md border-y-2 border-r-2 border-slate-900/10 flex flex-col items-center gap-0.5 leading-none">
          <span className="text-rose-500">{p1Score}</span>
          <span className="text-slate-400 text-[10px]">•</span>
          <span className="text-sky-500">{p2Score}</span>
        </div>

        <button
          type="button"
          onClick={() => {
            if (isOnline) void online.forfeitMatch();
            onBack();
          }}
          className="absolute right-0 top-1/2 -translate-y-1/2 z-10 bg-white text-slate-700 font-black text-[10px] tracking-wider px-1.5 py-4 rounded-l-full shadow-md border-y-2 border-l-2 border-slate-900/10"
        >
          EXIT
        </button>

        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          onPointerDown={onPointerMove}
          onPointerMove={onPointerMove}
          className="h-full max-h-full aspect-[320/500] rounded-2xl touch-none"
        />
      </main>

      {!isOnline && winner && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#0F172A] border-2 border-sky-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">
              {winner === 1 ? 'Player 1 Wins!' : mode === 'ai' ? 'AI Wins!' : 'Player 2 Wins!'}
            </h2>
            <p className="text-xs text-sky-200">
              Final Score: {p1Score} – {p2Score}
            </p>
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
