import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Cpu, Pause, Play, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface BasketballGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const W = 340;
const H = 540;
const HOOP_R = 20;
const BALL_R = 16;
const TOP_HOOP_Y = 48;
const BOT_HOOP_Y = H - 48;
const WIN_POINTS = 5;

export const BasketballGame: React.FC<BasketballGameProps> = ({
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
  const [mode, setMode] = useState<'2p' | 'bot'>('2p');
  const [phase, setPhase] = useState<'playing' | 'paused' | 'ended'>('playing');
  const [p1Score, setP1Score] = useState(0); // Bottom (Red/P1) shoots at Top Hoop
  const [p2Score, setP2Score] = useState(0); // Top (Blue/P2) shoots at Bottom Hoop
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
      onRecordOnlineResult?.(outcome, (isHostPlayer ? p1 : p2) * 45 + (outcome === 'win' ? 80 : 15), 45);
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  const simRef = useRef({
    ball: { x: W / 2, y: H - 135, z: 0, vx: 0, vy: 0, vz: 0 },
    holder: 1 as 1 | 2 | null,
    drag: { active: false, curX: W / 2, curY: H / 2 },
    botCooldown: 40,
  });

  const scoreRef = useRef({ p1: 0, p2: 0 });
  const phaseRef = useRef(phase);
  const modeRef = useRef(mode);
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);
  const lastHandledGuestSeqRef = useRef(0);
  const localGuestSeqRef = useRef(0);
  const roomRef = useRef(online.room);
  const canPlayRef = useRef(online.canPlay);
  const isOnlineRef = useRef(isOnline);
  const isHostRef = useRef(online.isHost);

  phaseRef.current = phase;
  modeRef.current = mode;
  roomRef.current = online.room;
  canPlayRef.current = online.canPlay;
  isOnlineRef.current = isOnline;
  isHostRef.current = online.isHost;

  const resetMatch = useCallback((nextMode: '2p' | 'bot') => {
    scoreRef.current = { p1: 0, p2: 0 };
    reportedRef.current = false;
    startMsRef.current = Date.now();
    simRef.current = {
      ball: { x: W / 2, y: H - 135, z: 0, vx: 0, vy: 0, vz: 0 },
      holder: null,
      drag: { active: false, curX: W / 2, curY: H - 135 },
      botCooldown: 40,
    };
    setMode(nextMode);
    setP1Score(0);
    setP2Score(0);
    setWinner(null);
    setPhase('playing');
  }, []);

  // Reset local physics on rematch room swap
  useEffect(() => {
    if (!isOnline || !online.room) return;
    lastHandledGuestSeqRef.current = 0;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0) {
      scoreRef.current = { p1: 0, p2: 0 };
      setP1Score(0);
      setP2Score(0);
      setWinner(null);
      setPhase('playing');
      simRef.current.ball = { x: W / 2, y: H - 135, z: 0, vx: 0, vy: 0, vz: 0 };
    }
  }, [isOnline, online.room?.roomId]);

  // Guest mirrors authoritative state from Host
  useEffect(() => {
    if (!isOnline || online.isHost || !online.room) return;
    const r = online.room;
    setP1Score(r.p1Score);
    setP2Score(r.p2Score);
    const sp = r.statePayload || {};
    if (typeof sp.bx === 'number' && typeof sp.by === 'number' && !simRef.current.drag.active) {
      simRef.current.ball.x = sp.bx;
      simRef.current.ball.y = sp.by;
      if (typeof sp.bz === 'number') simRef.current.ball.z = sp.bz;
      if (typeof sp.vx === 'number') simRef.current.ball.vx = sp.vx;
      if (typeof sp.vy === 'number') simRef.current.ball.vy = sp.vy;
      if (typeof sp.vz === 'number') simRef.current.ball.vz = sp.vz;
    }
    if (r.status === 'finished' || r.status === 'abandoned') {
      setWinner(r.winnerUid === r.hostUid ? 1 : 2);
      setPhase('ended');
    }
  }, [isOnline, online.isHost, online.room]);

  useEffect(() => {
    let raf = 0;

    const scorePoint = (scorer: 1 | 2) => {
      if (scorer === 1) scoreRef.current.p1++;
      else scoreRef.current.p2++;
      const { p1, p2 } = scoreRef.current;
      setP1Score(p1);
      setP2Score(p2);
      soundEngine.playPocket();

      if (p1 >= WIN_POINTS || p2 >= WIN_POINTS) {
        const winP: 1 | 2 = p1 >= WIN_POINTS ? 1 : 2;
        setWinner(winP);
        setPhase('ended');
        if (isOnlineRef.current && isHostRef.current && roomRef.current) {
          onlineRef.current.pushHostRealtimeState({
            statePayload: {
              bx: simRef.current.ball.x,
              by: simRef.current.ball.y,
              bz: simRef.current.ball.z,
              vx: 0,
              vy: 0,
              vz: 0,
            },
            p1Score: p1,
            p2Score: p2,
            status: 'finished',
            winnerUid: winP === 1 ? roomRef.current.hostUid : roomRef.current.guestUid,
            force: true,
          });
        } else if (!isOnlineRef.current && !reportedRef.current) {
          reportedRef.current = true;
          soundEngine.playVictory();
          const dur = Math.max(5, Math.round((Date.now() - startMsRef.current) / 1000));
          onMatchFinish(winP === 1 ? 'win' : 'loss', p1 * 45 + (winP === 1 ? 80 : 15), dur);
        }
        return;
      }

      simRef.current.ball = {
        x: W / 2 + (Math.random() - 0.5) * 80,
        y: scorer === 1 ? 130 : H - 130,
        z: 10,
        vx: 0,
        vy: 0,
        vz: 0,
      };

      if (isOnlineRef.current && isHostRef.current) {
        onlineRef.current.pushHostRealtimeState({
          statePayload: {
            bx: Math.round(simRef.current.ball.x),
            by: Math.round(simRef.current.ball.y),
            bz: 10,
            vx: 0,
            vy: 0,
            vz: 0,
          },
          p1Score: p1,
          p2Score: p2,
          force: true,
        });
      }
    };

    const step = () => {
      const s = simRef.current;
      const b = s.ball;

      if (isOnlineRef.current && !isHostRef.current) {
        // Guest does lightweight dead-reckoning between 150ms Host snapshots
        if (!s.drag.active) {
          b.x = Math.max(BALL_R + 10, Math.min(W - BALL_R - 10, b.x + b.vx * 0.65));
          b.y = Math.max(BALL_R + 10, Math.min(H - BALL_R - 10, b.y + b.vy * 0.65));
          b.z = Math.max(0, b.z + b.vz * 0.65);
          if (b.z > 0 || b.vz > 0) b.vz -= 0.16;
        }
        return;
      }

      // Apply incoming Guest shot on Host
      if (isOnlineRef.current && isHostRef.current) {
        const gShot = roomRef.current?.guestState?.shot as
          | { vx?: number; vy?: number; vz?: number; seq?: number }
          | undefined;
        if (gShot && typeof gShot.seq === 'number' && gShot.seq > lastHandledGuestSeqRef.current) {
          lastHandledGuestSeqRef.current = gShot.seq;
          b.vx = Number(gShot.vx) || 0;
          b.vy = Number(gShot.vy) || 0;
          b.vz = Number(gShot.vz) || 5;
          b.z = 2;
          soundEngine.playThrow();
        }
      }

      if (!s.drag.active) {
        b.x += b.vx;
        b.y += b.vy;
        b.z += b.vz;
        if (b.z > 0 || b.vz > 0) {
          b.vz -= 0.25;
          if (b.z <= 0) {
            b.z = 0;
            b.vz = Math.abs(b.vz) > 1.8 ? Math.abs(b.vz) * 0.45 : 0;
            soundEngine.playClack(0.4);
          }
        }
        b.vx *= b.z > 0 ? 0.992 : 0.92;
        b.vy *= b.z > 0 ? 0.992 : 0.92;

        if (b.x < BALL_R + 10) {
          b.x = BALL_R + 10;
          b.vx = Math.abs(b.vx) * 0.78;
        } else if (b.x > W - BALL_R - 10) {
          b.x = W - BALL_R - 10;
          b.vx = -Math.abs(b.vx) * 0.78;
        }
        if (b.y < BALL_R + 10) {
          b.y = BALL_R + 10;
          b.vy = Math.abs(b.vy) * 0.78;
        } else if (b.y > H - BALL_R - 10) {
          b.y = H - BALL_R - 10;
          b.vy = -Math.abs(b.vy) * 0.78;
        }

        if (b.z > 10 && b.vz < 1.2) {
          if (Math.hypot(b.x - W / 2, b.y - TOP_HOOP_Y) < HOOP_R - 2) {
            scorePoint(1);
            return;
          }
          if (Math.hypot(b.x - W / 2, b.y - BOT_HOOP_Y) < HOOP_R - 2) {
            scorePoint(2);
            return;
          }
        }
      }

      if (
        !isOnlineRef.current &&
        modeRef.current === 'bot' &&
        !s.drag.active &&
        b.y < H / 2 &&
        Math.hypot(b.vx, b.vy) < 1.3 &&
        b.z < 4
      ) {
        s.botCooldown--;
        if (s.botCooldown <= 0) {
          s.botCooldown = 48;
          const dx = W / 2 + (Math.random() - 0.5) * 30 - b.x;
          const dy = BOT_HOOP_Y - b.y;
          const frames = 44;
          b.vx = dx / frames;
          b.vy = dy / frames;
          b.vz = 5.6;
          b.z = 2;
          soundEngine.playThrow();
        }
      }

      if (isOnlineRef.current && isHostRef.current) {
        onlineRef.current.pushHostRealtimeState({
          statePayload: {
            bx: Math.round(b.x * 10) / 10,
            by: Math.round(b.y * 10) / 10,
            bz: Math.round(b.z * 10) / 10,
            vx: Math.round(b.vx * 100) / 100,
            vy: Math.round(b.vy * 100) / 100,
            vz: Math.round(b.vz * 100) / 100,
          },
          p1Score: scoreRef.current.p1,
          p2Score: scoreRef.current.p2,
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

      // Vibrant court with bold vector outlines
      ctx.fillStyle = '#0F254A';
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 42, 0, Math.PI * 2);
      ctx.stroke();

      // Top & Bottom Backboards & Hoops
      const drawHoop = (y: number, isTop: boolean) => {
        ctx.fillStyle = '#E2E8F0';
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 3;
        ctx.fillRect(W / 2 - 44, isTop ? y - 28 : y + 20, 88, 9);
        ctx.strokeRect(W / 2 - 44, isTop ? y - 28 : y + 20, 88, 9);
        ctx.strokeStyle = isTop ? '#EF4444' : '#38BDF8';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(W / 2, y, HOOP_R, 0, Math.PI * 2);
        ctx.stroke();
      };
      drawHoop(TOP_HOOP_Y, true);
      drawHoop(BOT_HOOP_Y, false);

      const s = simRef.current;
      const b = s.ball;

      if (s.drag.active) {
        const dx = b.x - s.drag.curX;
        const dy = b.y - s.drag.curY;
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
        ctx.lineWidth = 3.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x + dx * 2.2, b.y + dy * 2.2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.arc(b.x + 2, b.y + 4, BALL_R * 0.9, 0, Math.PI * 2);
      ctx.fill();

      // Basketball
      const rScale = 1 + b.z * 0.012;
      ctx.fillStyle = '#F97316';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(b.x, b.y - b.z * 0.5, BALL_R * rScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    };

    const tick = () => {
      const active = isOnlineRef.current ? canPlayRef.current && phaseRef.current === 'playing' : phaseRef.current === 'playing';
      if (active) step();
      draw();
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [onMatchFinish]);

  const toPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * W,
      y: ((e.clientY - r.top) / r.height) * H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phase !== 'playing') return;
    if (isOnline && !online.canPlay) return;
    const pt = toPt(e);
    const b = simRef.current.ball;
    if (b.z > 6) return;
    if (!isOnline && mode === 'bot' && b.y < H / 2) return;
    if (isOnline) {
      if (online.isHost && b.y < H / 2 - 25) return;
      if (!online.isHost && b.y > H / 2 + 25) return;
    }
    if (Math.hypot(pt.x - b.x, pt.y - b.y) < 56) {
      e.currentTarget.setPointerCapture(e.pointerId);
      simRef.current.drag = { active: true, curX: pt.x, curY: pt.y };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!simRef.current.drag.active) return;
    const pt = toPt(e);
    simRef.current.drag.curX = pt.x;
    simRef.current.drag.curY = pt.y;
  };

  const handlePointerUp = () => {
    if (!simRef.current.drag.active) return;
    const b = simRef.current.ball;
    const { curX, curY } = simRef.current.drag;
    simRef.current.drag.active = false;
    const dx = b.x - curX;
    const dy = b.y - curY;
    const dist = Math.hypot(dx, dy);
    if (dist < 10) return;

    const power = Math.min(120, dist);
    const vx = (dx / dist) * (power * 0.085);
    const vy = (dy / dist) * (power * 0.085);
    const vz = 4.2 + (power / 120) * 3.2;

    if (isOnline && !online.isHost) {
      localGuestSeqRef.current += 1;
      b.vx = vx;
      b.vy = vy;
      b.vz = vz;
      b.z = 2;
      soundEngine.playThrow();
      online.pushGuestRealtimeState(
        {
          shot: {
            vx: Math.round(vx * 100) / 100,
            vy: Math.round(vy * 100) / 100,
            vz: Math.round(vz * 100) / 100,
            seq: localGuestSeqRef.current,
          },
        },
        true
      );
      return;
    }

    b.vx = vx;
    b.vy = vy;
    b.vz = vz;
    b.z = 2;
    soundEngine.playThrow();
  };

  const handleExit = () => {
    if (isOnline) {
      online.forfeitMatch().catch(() => {});
    }
    onBack();
  };

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-slate-950 text-white select-none">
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

      <header className="px-3 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={handleExit}
          className="min-h-[38px] px-2.5 rounded-xl bg-slate-800 text-xs font-bold flex items-center gap-1"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{isOnline ? 'Exit' : 'Menu'}</span>
        </button>

        {!isOnline ? (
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
            {onOpenFriends && (
              <button
                type="button"
                onClick={onOpenFriends}
                className="px-2.5 py-1 rounded-lg text-xs font-bold text-emerald-300 flex items-center gap-1"
              >
                <Wifi className="w-3.5 h-3.5" />
                <span>Online</span>
              </button>
            )}
          </div>
        ) : (
          <div className="text-xs font-black text-amber-300">
            {online.isHost ? 'You (Red) shoot UP ↑' : 'You (Blue) shoot DOWN ↓'}
          </div>
        )}

        {!isOnline ? (
          <div className="flex items-center gap-1.5">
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
          </div>
        ) : (
          <div className="text-xs font-black tabular-nums px-2 py-1 rounded-lg bg-slate-800">
            {p1Score} - {p2Score}
          </div>
        )}
      </header>

      <div className="w-full px-3 sm:px-6 pt-1.5 flex items-center justify-between text-xs font-black shrink-0">
        <span className="text-sky-400">
          {isOnline ? `${online.room?.player2Name || 'P2'} (Blue)` : mode === 'bot' ? 'Bot Top' : 'P2 Top'}: {p2Score}/{WIN_POINTS}
        </span>
        <span className="text-amber-300">Grab ball &amp; flick to hoop!</span>
        <span className="text-rose-400">
          {isOnline ? `${online.room?.player1Name || 'P1'} (Red)` : 'P1 Bot'}: {p1Score}/{WIN_POINTS}
        </span>
      </div>

      <main className="game-stage p-1 sm:p-2 relative">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="fit-340-540 rounded-2xl border-2 border-blue-800 shadow-2xl touch-none"
        />

        {!isOnline && phase === 'paused' && (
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
                Final Score: {p1Score} — {p2Score}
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
