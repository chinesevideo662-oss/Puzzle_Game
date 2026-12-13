import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface StarCatcherGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

interface FallingStar {
  id: number;
  x: number;
  y: number;
  vy: number;
  kind: 'gold' | 'rainbow' | 'meteor';
}

const W = 340;
const H = 480;
const KIND_CODES: FallingStar['kind'][] = ['gold', 'rainbow', 'meteor'];

export const StarCatcherGame: React.FC<StarCatcherGameProps> = ({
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
  const [mode, setMode] = useState<'1p' | '2p'>('1p');
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [timeLeft, setTimeLeft] = useState(40);
  const [winner, setWinner] = useState<'P1' | 'P2' | 'DRAW' | null>(null);

  const isOnline = Boolean(activeOnlineRoom && currentUserUid);
  const isHostPlayer = activeOnlineRoom?.hostUid === currentUserUid;
  const online = useOnlineMatch({
    initialRoom: activeOnlineRoom,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1, p2) => {
      onRecordOnlineResult?.(outcome, isHostPlayer ? p1 : p2, 40);
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  const p1XRef = useRef(W / 2);
  const p2XRef = useRef(245);
  const starsRef = useRef<FallingStar[]>([]);
  const p1ScoreRef = useRef(0);
  const p2ScoreRef = useRef(0);
  const timeLeftRef = useRef(40);
  const nextIdRef = useRef(1);
  const keysRef = useRef<Set<string>>(new Set());
  const reportedRef = useRef(false);

  const isOnlineRef = useRef(isOnline);
  const isHostRef = useRef(online.isHost);
  const canPlayRef = useRef(online.canPlay);
  const roomRef = useRef(online.room);

  isOnlineRef.current = isOnline;
  isHostRef.current = online.isHost;
  canPlayRef.current = online.canPlay;
  roomRef.current = online.room;

  const resetGame = useCallback((nextMode: '1p' | '2p' = mode) => {
    setMode(nextMode);
    p1XRef.current = nextMode === '2p' ? 95 : W / 2;
    p2XRef.current = 245;
    starsRef.current = [];
    p1ScoreRef.current = 0;
    p2ScoreRef.current = 0;
    timeLeftRef.current = 40;
    setP1Score(0);
    setP2Score(0);
    setTimeLeft(40);
    setWinner(null);
    reportedRef.current = false;
  }, [mode]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && !online.room.statePayload?.stars) {
      p1XRef.current = 95;
      p2XRef.current = 245;
      starsRef.current = [];
      p1ScoreRef.current = 0;
      p2ScoreRef.current = 0;
      timeLeftRef.current = 40;
      setP1Score(0);
      setP2Score(0);
      setTimeLeft(40);
      setWinner(null);
    }
  }, [isOnline, online.room?.roomId]);

  // Guest mirrors authoritative stars & P1 ship from Host
  useEffect(() => {
    if (!isOnline || online.isHost || !online.room) return;
    const r = online.room;
    setP1Score(r.p1Score);
    setP2Score(r.p2Score);
    const sp = r.statePayload || {};
    if (typeof sp.p1X === 'number') p1XRef.current = sp.p1X;
    if (typeof sp.t === 'number') setTimeLeft(sp.t);
    if (Array.isArray(sp.stars)) {
      const rebuilt: FallingStar[] = [];
      for (let i = 0; i + 2 < sp.stars.length; i += 3) {
        rebuilt.push({
          id: i,
          x: Number(sp.stars[i]),
          y: Number(sp.stars[i + 1]),
          vy: 2.8,
          kind: KIND_CODES[Number(sp.stars[i + 2])] || 'gold',
        });
      }
      starsRef.current = rebuilt;
    }
    if (r.status === 'finished' || r.status === 'abandoned') {
      setWinner(!r.winnerUid || r.winnerUid === 'draw' ? 'DRAW' : r.winnerUid === r.hostUid ? 'P1' : 'P2');
    }
  }, [isOnline, online.isHost, online.room]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => keysRef.current.add(e.key);
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  useEffect(() => {
    if (winner) return;
    if (isOnline && (!online.isHost || !online.canPlay)) return;

    if (timeLeft <= 0) {
      const activeMode = isOnline ? '2p' : mode;
      const w =
        activeMode === '1p'
          ? 'P1'
          : p1ScoreRef.current > p2ScoreRef.current
            ? 'P1'
            : p2ScoreRef.current > p1ScoreRef.current
              ? 'P2'
              : 'DRAW';
      setWinner(w);
      soundEngine.playVictory();
      if (isOnline && onlineRef.current.isHost && roomRef.current) {
        onlineRef.current.pushHostRealtimeState({
          statePayload: { stars: [], p1X: Math.round(p1XRef.current), t: 0 },
          p1Score: p1ScoreRef.current,
          p2Score: p2ScoreRef.current,
          status: 'finished',
          winnerUid: w === 'DRAW' ? 'draw' : w === 'P1' ? roomRef.current.hostUid : roomRef.current.guestUid,
          force: true,
        });
      } else if (!isOnline && !reportedRef.current) {
        reportedRef.current = true;
        onMatchFinish(w === 'DRAW' ? 'draw' : 'win', Math.max(p1ScoreRef.current, p2ScoreRef.current), 40);
      }
      return;
    }

    const t = window.setTimeout(() => {
      setTimeLeft((s) => {
        const nxt = s - 1;
        timeLeftRef.current = Math.max(0, nxt);
        return nxt;
      });
    }, 1000);
    return () => clearTimeout(t);
  }, [mode, onMatchFinish, timeLeft, winner, isOnline, online.isHost, online.canPlay]);

  useEffect(() => {
    let raf = 0;
    let tick = 0;
    const activeMode = isOnline ? '2p' : mode;

    const loop = () => {
      if (isOnlineRef.current && !isHostRef.current) {
        if (canPlayRef.current && !winner) {
          if (keysRef.current.has('a') || keysRef.current.has('A') || keysRef.current.has('ArrowLeft')) {
            p2XRef.current = Math.max(26, p2XRef.current - 5);
            onlineRef.current.pushGuestRealtimeState({ x: Math.round(p2XRef.current) });
          }
          if (keysRef.current.has('d') || keysRef.current.has('D') || keysRef.current.has('ArrowRight')) {
            p2XRef.current = Math.min(W - 26, p2XRef.current + 5);
            onlineRef.current.pushGuestRealtimeState({ x: Math.round(p2XRef.current) });
          }
          for (const s of starsRef.current) s.y += s.vy * 0.65;
        }
      } else if (!winner && (!isOnlineRef.current || canPlayRef.current)) {
        tick++;
        if (isOnlineRef.current) {
          const gx = roomRef.current?.guestState?.x;
          if (typeof gx === 'number') p2XRef.current = Math.max(26, Math.min(W - 26, gx));
        }

        if (keysRef.current.has('a') || keysRef.current.has('A') || ((activeMode === '1p' || isOnlineRef.current) && keysRef.current.has('ArrowLeft'))) {
          p1XRef.current = Math.max(26, p1XRef.current - 5);
        }
        if (keysRef.current.has('d') || keysRef.current.has('D') || ((activeMode === '1p' || isOnlineRef.current) && keysRef.current.has('ArrowRight'))) {
          p1XRef.current = Math.min(W - 26, p1XRef.current + 5);
        }
        if (!isOnlineRef.current && activeMode === '2p') {
          if (keysRef.current.has('ArrowLeft')) p2XRef.current = Math.max(26, p2XRef.current - 5);
          if (keysRef.current.has('ArrowRight')) p2XRef.current = Math.min(W - 26, p2XRef.current + 5);
        }

        if (tick % 24 === 0) {
          const r = Math.random();
          starsRef.current.push({
            id: nextIdRef.current++,
            x: 24 + Math.random() * (W - 48),
            y: -15,
            vy: 2.3 + Math.random() * 2.2,
            kind: r < 0.16 ? 'rainbow' : r < 0.34 ? 'meteor' : 'gold',
          });
        }

        const kept: FallingStar[] = [];
        let scored = false;
        for (const s of starsRef.current) {
          s.y += s.vy;
          let caught = false;
          if (s.y >= H - 54 && s.y <= H - 18) {
            if (Math.abs(s.x - p1XRef.current) < 30) {
              caught = true;
              scored = true;
              if (s.kind === 'meteor') {
                p1ScoreRef.current = Math.max(0, p1ScoreRef.current - 20);
                soundEngine.playError();
              } else {
                p1ScoreRef.current += s.kind === 'rainbow' ? 30 : 10;
                soundEngine.playPop(s.kind === 'rainbow' ? 4 : 1);
              }
              setP1Score(p1ScoreRef.current);
            } else if (activeMode === '2p' && Math.abs(s.x - p2XRef.current) < 30) {
              caught = true;
              scored = true;
              if (s.kind === 'meteor') {
                p2ScoreRef.current = Math.max(0, p2ScoreRef.current - 20);
                soundEngine.playError();
              } else {
                p2ScoreRef.current += s.kind === 'rainbow' ? 30 : 10;
                soundEngine.playPop(s.kind === 'rainbow' ? 4 : 1);
              }
              setP2Score(p2ScoreRef.current);
            }
          }
          if (!caught && s.y < H + 20) kept.push(s);
        }
        starsRef.current = kept;

        if (isOnlineRef.current && isHostRef.current) {
          onlineRef.current.pushHostRealtimeState({
            statePayload: {
              p1X: Math.round(p1XRef.current),
              t: timeLeftRef.current,
              stars: kept.slice(0, 18).flatMap((s) => [Math.round(s.x), Math.round(s.y), KIND_CODES.indexOf(s.kind)]),
            },
            p1Score: p1ScoreRef.current,
            p2Score: p2ScoreRef.current,
            force: scored,
          });
        }
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const g = ctx.createLinearGradient(0, 0, 0, H);
          g.addColorStop(0, '#020617');
          g.addColorStop(1, '#1E1B4B');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);

          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          for (let i = 0; i < 18; i++) {
            ctx.fillRect(((i * 73) % (W - 20)) + 10, ((i * 119) % (H - 80)) + 10, 2, 2);
          }

          for (const s of starsRef.current) {
            ctx.font = '24px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(s.kind === 'rainbow' ? '🌟' : s.kind === 'meteor' ? '☄️' : '⭐', s.x, s.y);
          }

          ctx.fillStyle = '#38BDF8';
          ctx.beginPath();
          ctx.roundRect(p1XRef.current - 26, H - 42, 52, 16, 8);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(activeMode === '2p' ? 'P1' : 'SHIP', p1XRef.current, H - 34);

          if (activeMode === '2p') {
            ctx.fillStyle = '#F43F5E';
            ctx.beginPath();
            ctx.roundRect(p2XRef.current - 26, H - 42, 52, 16, 8);
            ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText('P2', p2XRef.current, H - 34);
          }
        }
      }

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode, winner, isOnline]);

  const handleTouchMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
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
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const clamped = Math.max(26, Math.min(W - 26, x));

    if (isOnline) {
      if (onl.isHost) {
        p1XRef.current = clamped;
      } else {
        p2XRef.current = clamped;
        onl.pushGuestRealtimeState({ x: Math.round(clamped) });
      }
      return;
    }

    if (mode === '1p') {
      p1XRef.current = clamped;
    } else {
      const yPct = (e.clientY - rect.top) / rect.height;
      if (yPct < 0.5) p2XRef.current = clamped;
      else p1XRef.current = clamped;
    }
  };

  const handleExit = () => {
    if (isOnline) online.forfeitMatch().catch(() => {});
    onBack();
  };

  const activeMode = isOnline ? '2p' : mode;

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden bg-gradient-to-b from-[#020617] via-[#1E1B4B] to-[#312E81] text-white select-none">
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
              onClick={() => resetGame('1p')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 ${
                mode === '1p' ? 'bg-amber-400 text-slate-950' : 'text-white/70'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>1P Solo</span>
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
          <div className="text-xs font-black text-sky-300">
            Drag to steer {online.isHost ? 'Blue Ship (P1)' : 'Red Ship (P2)'}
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

      <div className="shrink-0 px-4 py-1.5 flex items-center justify-between text-xs font-black max-w-sm mx-auto w-full">
        <span className="text-sky-300 truncate max-w-[110px]">{isOnline ? online.room?.player1Name || 'P1' : 'P1'}: {p1Score}</span>
        <span className="px-3 py-0.5 rounded-full bg-black/40 text-amber-300 tabular-nums">⏱ {timeLeft}s</span>
        {activeMode === '2p' ? (
          <span className="text-rose-300 truncate max-w-[110px]">{isOnline ? online.room?.player2Name || 'P2' : 'P2'}: {p2Score}</span>
        ) : (
          <span className="text-white/70 text-[11px]">Drag to Steer</span>
        )}
      </div>

      <main className="flex-1 min-h-0 flex items-center justify-center p-2">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          onPointerDown={handleTouchMove}
          onPointerMove={handleTouchMove}
          className="h-full max-h-full aspect-[340/480] rounded-2xl border-4 border-indigo-400/50 shadow-2xl touch-none"
        />
      </main>

      {!isOnline && winner && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#1E1B4B] border-2 border-amber-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">
              {mode === '1p'
                ? 'Cosmic Run Complete!'
                : winner === 'DRAW'
                  ? 'Tie Game!'
                  : winner === 'P1'
                    ? 'Player 1 Wins!'
                    : 'Player 2 Wins!'}
            </h2>
            <p className="text-xs text-indigo-200">
              {mode === '1p' ? `Final Score: ${p1Score} pts` : `P1: ${p1Score} vs P2: ${p2Score}`}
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
