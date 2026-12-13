import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronLeft, Crosshair, Pause, Play, RotateCcw, Trophy, Wifi } from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';
import { VirtualJoystick } from './VirtualJoystick';

interface TanksGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const W = 360;
const H = 440;
interface Crate { x: number; y: number; hp: number }
interface Shell { x: number; y: number; vx: number; vy: number; owner: 1 | 2 }

export const TanksGame: React.FC<TanksGameProps> = ({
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
  const [p1Wins, setP1Wins] = useState(0);
  const [p2Wins, setP2Wins] = useState(0);
  const [winner, setWinner] = useState<'P1' | 'P2' | null>(null);

  const isOnline = Boolean(activeOnlineRoom && currentUserUid);
  const isHostPlayer = activeOnlineRoom?.hostUid === currentUserUid;
  const online = useOnlineMatch({
    initialRoom: activeOnlineRoom,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1, p2) => {
      onRecordOnlineResult?.(outcome, (isHostPlayer ? p1 : p2) * 100 + (outcome === 'win' ? 50 : 20), 40);
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  const t1 = useRef({ x: 180, y: H - 52, ang: -Math.PI / 2, vx: 0, vy: 0, hp: 3 });
  const t2 = useRef({ x: 180, y: 52, ang: Math.PI / 2, vx: 0, vy: 0, hp: 3 });
  const shells = useRef<Shell[]>([]);
  const crates = useRef<Crate[]>([
    { x: 100, y: 150, hp: 2 }, { x: 260, y: 150, hp: 2 },
    { x: 180, y: 220, hp: 3 },
    { x: 100, y: 290, hp: 2 }, { x: 260, y: 290, hp: 2 },
  ]);
  const winsRef = useRef({ p1: 0, p2: 0 });
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);
  const localGuestFireSeqRef = useRef(0);
  const lastHandledGuestFireSeqRef = useRef(0);

  const isOnlineRef = useRef(isOnline);
  const isHostRef = useRef(online.isHost);
  const canPlayRef = useRef(online.canPlay);
  const roomRef = useRef(online.room);

  isOnlineRef.current = isOnline;
  isHostRef.current = online.isHost;
  canPlayRef.current = online.canPlay;
  roomRef.current = online.room;

  const resetRound = useCallback(() => {
    t1.current = { x: 180, y: H - 52, ang: -Math.PI / 2, vx: 0, vy: 0, hp: 3 };
    t2.current = { x: 180, y: 52, ang: Math.PI / 2, vx: 0, vy: 0, hp: 3 };
    shells.current = [];
    crates.current = [
      { x: 100, y: 150, hp: 2 }, { x: 260, y: 150, hp: 2 },
      { x: 180, y: 220, hp: 3 },
      { x: 100, y: 290, hp: 2 }, { x: 260, y: 290, hp: 2 },
    ];
  }, []);

  const resetMatch = useCallback((nextMode: 'ai' | '2p' = mode) => {
    setMode(nextMode);
    winsRef.current = { p1: 0, p2: 0 };
    setP1Wins(0);
    setP2Wins(0);
    setWinner(null);
    setPaused(false);
    reportedRef.current = false;
    startMsRef.current = Date.now();
    resetRound();
  }, [mode, resetRound]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    lastHandledGuestFireSeqRef.current = 0;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && !online.room.statePayload?.t1) {
      winsRef.current = { p1: 0, p2: 0 };
      setP1Wins(0);
      setP2Wins(0);
      setWinner(null);
      resetRound();
    }
  }, [isOnline, online.room?.roomId, resetRound]);

  // Guest mirrors authoritative tanks, shells, crates from Host
  useEffect(() => {
    if (!isOnline || online.isHost || !online.room) return;
    const r = online.room;
    setP1Wins(r.p1Score);
    setP2Wins(r.p2Score);
    const sp = r.statePayload || {};
    if (Array.isArray(sp.t1) && sp.t1.length >= 4) {
      t1.current.x = Number(sp.t1[0]);
      t1.current.y = Number(sp.t1[1]);
      t1.current.ang = Number(sp.t1[2]);
      t1.current.hp = Number(sp.t1[3]);
    }
    if (Array.isArray(sp.t2) && sp.t2.length >= 4) {
      t2.current.x = Number(sp.t2[0]);
      t2.current.y = Number(sp.t2[1]);
      t2.current.ang = Number(sp.t2[2]);
      t2.current.hp = Number(sp.t2[3]);
    }
    if (Array.isArray(sp.sh)) {
      const rebuilt: Shell[] = [];
      for (let i = 0; i + 4 < sp.sh.length; i += 5) {
        rebuilt.push({
          x: Number(sp.sh[i]),
          y: Number(sp.sh[i + 1]),
          vx: Number(sp.sh[i + 2]),
          vy: Number(sp.sh[i + 3]),
          owner: Number(sp.sh[i + 4]) === 2 ? 2 : 1,
        });
      }
      shells.current = rebuilt;
    }
    if (Array.isArray(sp.cr)) {
      const rebuiltC: Crate[] = [];
      for (let i = 0; i + 2 < sp.cr.length; i += 3) {
        rebuiltC.push({ x: Number(sp.cr[i]), y: Number(sp.cr[i + 1]), hp: Number(sp.cr[i + 2]) });
      }
      crates.current = rebuiltC;
    }
    if (r.status === 'finished' || r.status === 'abandoned') {
      setWinner(r.winnerUid === r.hostUid ? 'P1' : 'P2');
    }
  }, [isOnline, online.isHost, online.room]);

  const fire = useCallback((owner: 1 | 2) => {
    if (winner) return;
    const onl = onlineRef.current;
    if (isOnline && !onl.canPlay) return;
    if (!isOnline && paused) return;

    if (isOnline && !onl.isHost) {
      localGuestFireSeqRef.current += 1;
      onl.pushGuestRealtimeState(
        { vx: t2.current.vx, vy: t2.current.vy, fireSeq: localGuestFireSeqRef.current },
        true
      );
      soundEngine.playClack(1.3);
      return;
    }

    const tk = owner === 1 ? t1.current : t2.current;
    shells.current.push({
      x: tk.x + Math.cos(tk.ang) * 20,
      y: tk.y + Math.sin(tk.ang) * 20,
      vx: Math.cos(tk.ang) * 5.6,
      vy: Math.sin(tk.ang) * 5.6,
      owner,
    });
    soundEngine.playClack(1.3);
  }, [winner, isOnline, paused]);
  const fireRef = useRef(fire);
  fireRef.current = fire;

  useEffect(() => {
    let raf = 0;
    let aiCooldown = 45;

    const serializeState = () => ({
      t1: [Math.round(t1.current.x), Math.round(t1.current.y), Number(t1.current.ang.toFixed(2)), t1.current.hp],
      t2: [Math.round(t2.current.x), Math.round(t2.current.y), Number(t2.current.ang.toFixed(2)), t2.current.hp],
      sh: shells.current.slice(0, 12).flatMap((s) => [Math.round(s.x), Math.round(s.y), Number(s.vx.toFixed(1)), Number(s.vy.toFixed(1)), s.owner]),
      cr: crates.current.flatMap((cr) => [cr.x, cr.y, cr.hp]),
    });

    const tick = () => {
      const canRun = isOnlineRef.current
        ? isHostRef.current && canPlayRef.current && !winner
        : !paused && !winner;

      if (isOnlineRef.current && !isHostRef.current) {
        if (canPlayRef.current && !winner) {
          for (const s of shells.current) {
            s.x += s.vx * 0.7;
            s.y += s.vy * 0.7;
          }
        }
      } else if (canRun) {
        const moveTank = (tk: typeof t1.current) => {
          tk.x = Math.max(24, Math.min(W - 24, tk.x + tk.vx * 2.4));
          tk.y = Math.max(24, Math.min(H - 24, tk.y + tk.vy * 2.4));
        };
        moveTank(t1.current);

        if (isOnlineRef.current) {
          const gs = roomRef.current?.guestState;
          if (gs) {
            const gvx = Number(gs.vx) || 0;
            const gvy = Number(gs.vy) || 0;
            t2.current.vx = gvx;
            t2.current.vy = gvy;
            if (gvx !== 0 || gvy !== 0) t2.current.ang = Math.atan2(gvy, gvx);
            if (typeof gs.fireSeq === 'number' && gs.fireSeq > lastHandledGuestFireSeqRef.current) {
              lastHandledGuestFireSeqRef.current = gs.fireSeq;
              shells.current.push({
                x: t2.current.x + Math.cos(t2.current.ang) * 20,
                y: t2.current.y + Math.sin(t2.current.ang) * 20,
                vx: Math.cos(t2.current.ang) * 5.6,
                vy: Math.sin(t2.current.ang) * 5.6,
                owner: 2,
              });
              soundEngine.playClack(1.3);
            }
          }
          moveTank(t2.current);
        } else if (mode === 'ai') {
          const dx = t1.current.x - t2.current.x;
          const dy = t1.current.y - t2.current.y;
          t2.current.ang = Math.atan2(dy, dx);
          t2.current.x = Math.max(24, Math.min(W - 24, t2.current.x + Math.sign(dx) * 1.15));
          aiCooldown--;
          if (aiCooldown <= 0) {
            aiCooldown = 52;
            fireRef.current(2);
          }
        } else {
          moveTank(t2.current);
        }

        const nextShells: Shell[] = [];
        let importantEvent = false;
        for (const s of shells.current) {
          s.x += s.vx;
          s.y += s.vy;
          if (s.x < 10 || s.x > W - 10 || s.y < 10 || s.y > H - 10) continue;

          const crateIdx = crates.current.findIndex((cr) => Math.abs(s.x - cr.x) < 18 && Math.abs(s.y - cr.y) < 18);
          if (crateIdx >= 0) {
            crates.current[crateIdx].hp -= 1;
            if (crates.current[crateIdx].hp <= 0) crates.current.splice(crateIdx, 1);
            soundEngine.playClack(0.9);
            importantEvent = true;
            continue;
          }

          if (s.owner === 1 && Math.hypot(s.x - t2.current.x, s.y - t2.current.y) < 18) {
            t2.current.hp -= 1;
            soundEngine.playPop(3);
            importantEvent = true;
            if (t2.current.hp <= 0) {
              winsRef.current.p1 += 1;
              setP1Wins(winsRef.current.p1);
              if (winsRef.current.p1 >= 3) {
                setWinner('P1');
                if (isOnlineRef.current && isHostRef.current && roomRef.current) {
                  onlineRef.current.pushHostRealtimeState({
                    statePayload: serializeState(),
                    p1Score: winsRef.current.p1,
                    p2Score: winsRef.current.p2,
                    status: 'finished',
                    winnerUid: roomRef.current.hostUid,
                    force: true,
                  });
                } else if (!isOnlineRef.current && !reportedRef.current) {
                  reportedRef.current = true;
                  soundEngine.playVictory();
                  onMatchFinish('win', winsRef.current.p1 * 100, Math.round((Date.now() - startMsRef.current) / 1000));
                }
              } else {
                resetRound();
              }
            }
            continue;
          }
          if (s.owner === 2 && Math.hypot(s.x - t1.current.x, s.y - t1.current.y) < 18) {
            t1.current.hp -= 1;
            soundEngine.playError();
            importantEvent = true;
            if (t1.current.hp <= 0) {
              winsRef.current.p2 += 1;
              setP2Wins(winsRef.current.p2);
              if (winsRef.current.p2 >= 3) {
                setWinner('P2');
                if (isOnlineRef.current && isHostRef.current && roomRef.current) {
                  onlineRef.current.pushHostRealtimeState({
                    statePayload: serializeState(),
                    p1Score: winsRef.current.p1,
                    p2Score: winsRef.current.p2,
                    status: 'finished',
                    winnerUid: roomRef.current.guestUid,
                    force: true,
                  });
                } else if (!isOnlineRef.current && !reportedRef.current) {
                  reportedRef.current = true;
                  onMatchFinish('loss', winsRef.current.p1 * 100, Math.round((Date.now() - startMsRef.current) / 1000));
                }
              } else {
                resetRound();
              }
            }
            continue;
          }
          nextShells.push(s);
        }
        shells.current = nextShells;

        if (isOnlineRef.current && isHostRef.current) {
          onlineRef.current.pushHostRealtimeState({
            statePayload: serializeState(),
            p1Score: winsRef.current.p1,
            p2Score: winsRef.current.p2,
            force: importantEvent,
          });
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
          ctx.fillStyle = '#3F2E21';
          ctx.fillRect(0, 0, W, H);
          ctx.strokeStyle = '#78350F';
          ctx.lineWidth = 6;
          ctx.strokeRect(3, 3, W - 6, H - 6);

          crates.current.forEach((cr) => {
            ctx.fillStyle = '#D97706';
            ctx.fillRect(cr.x - 15, cr.y - 15, 30, 30);
            ctx.strokeStyle = '#78350F';
            ctx.lineWidth = 2;
            ctx.strokeRect(cr.x - 15, cr.y - 15, 30, 30);
          });

          const drawTank = (tk: typeof t1.current, color: string) => {
            ctx.save();
            ctx.translate(tk.x, tk.y);
            ctx.rotate(tk.ang);
            ctx.fillStyle = color;
            ctx.strokeStyle = '#0F172A';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.roundRect(-14, -12, 28, 24, 5);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#E2E8F0';
            ctx.fillRect(4, -3, 16, 6);
            ctx.restore();
            for (let i = 0; i < tk.hp; i++) {
              ctx.fillStyle = '#22C55E';
              ctx.fillRect(tk.x - 12 + i * 9, tk.y - 22, 7, 4);
            }
          };
          drawTank(t1.current, '#38BDF8');
          drawTank(t2.current, '#EF4444');

          shells.current.forEach((s) => {
            ctx.fillStyle = '#FACC15';
            ctx.beginPath();
            ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
            ctx.fill();
          });
          ctx.restore();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, winner, mode, onMatchFinish, resetRound]);

  const steerTank = (who: 1 | 2, dx: number, dy: number) => {
    if (isOnline && !online.isHost) {
      t2.current.vx = dx;
      t2.current.vy = dy;
      if (dx !== 0 || dy !== 0) t2.current.ang = Math.atan2(dy, dx);
      online.pushGuestRealtimeState({ vx: dx, vy: dy, fireSeq: localGuestFireSeqRef.current }, true);
      return;
    }
    const tk = who === 1 ? t1.current : t2.current;
    tk.vx = dx;
    tk.vy = dy;
    if (dx !== 0 || dy !== 0) tk.ang = Math.atan2(dy, dx);
  };

  const handleExit = () => {
    if (isOnline) online.forfeitMatch().catch(() => {});
    onBack();
  };

  const myIsGuest = isOnline && !online.isHost;

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-[#1C140E] text-white select-none">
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

      <header className="px-3 py-2 bg-[#2A1E15] border-b border-amber-500/25 flex items-center justify-between gap-2 shrink-0">
        <button type="button" onClick={handleExit} className="min-h-[38px] px-2.5 rounded-xl bg-white/10 text-xs font-bold flex items-center gap-1">
          <ChevronLeft className="w-4 h-4" /><span>{isOnline ? 'Exit' : 'Menu'}</span>
        </button>

        {!isOnline ? (
          <div className="flex p-0.5 rounded-xl bg-black/40 border border-white/15">
            {(['ai', '2p'] as const).map((m) => (
              <button key={m} type="button" onClick={() => resetMatch(m)} className={`px-3 py-1 rounded-lg text-xs font-black ${mode === m ? 'bg-amber-400 text-slate-950' : 'text-slate-300'}`}>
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
            You command {myIsGuest ? 'Red Tank (Top)' : 'Blue Tank (Bottom)'}
          </div>
        )}

        {!isOnline ? (
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setPaused((p) => !p)} className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center">
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
            <button type="button" onClick={() => resetMatch()} className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center">
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="w-10" />
        )}
      </header>

      <div className="px-4 pt-1.5 grid grid-cols-2 gap-2 text-center shrink-0">
        <div className="rounded-xl bg-sky-500/15 border border-sky-400/35 py-1 text-xs font-black text-sky-300 truncate px-2">
          {isOnline ? online.room?.player1Name || 'P1' : 'P1'} Rounds: {p1Wins}/3
        </div>
        <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 py-1 text-xs font-black text-rose-300 truncate px-2">
          {isOnline ? online.room?.player2Name || 'P2' : mode === 'ai' ? 'AI' : 'P2'} Rounds: {p2Wins}/3
        </div>
      </div>

      <main className="flex-1 min-h-0 flex flex-col items-center justify-between p-2 gap-1.5 relative">
        <div className="game-stage">
          <canvas ref={canvasRef} className="fit-340-430 rounded-2xl border-4 border-amber-700/60 shadow-2xl" />
        </div>

        <div className="w-full max-w-md shrink-0 flex items-center justify-around gap-3 pt-1 pb-3">
          <div className="flex items-center gap-3.5">
            <VirtualJoystick
              size={128}
              knobSize={56}
              accentColor={myIsGuest ? 'rose' : 'sky'}
              label={myIsGuest ? 'P2 MOVE' : 'MOVE'}
              onChange={(dx, dy) => steerTank(myIsGuest ? 2 : 1, dx, dy)}
            />
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                fire(myIsGuest ? 2 : 1);
              }}
              className={`w-[72px] h-[72px] rounded-full font-black text-xs flex flex-col items-center justify-center shadow-xl border-2 border-white/25 active:scale-90 touch-none ${
                myIsGuest ? 'bg-rose-500 text-white' : 'bg-sky-500 text-slate-950'
              }`}
            >
              <Crosshair className="w-6 h-6 mb-0.5" />
              <span>FIRE</span>
            </button>
          </div>
          {!isOnline && mode === '2p' && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  fire(2);
                }}
                className="w-16 h-16 rounded-full bg-rose-500 text-white font-black text-xs flex flex-col items-center justify-center shadow-lg border-2 border-white/20 active:scale-90 touch-none"
              >
                <Crosshair className="w-5 h-5 mb-0.5" />
                <span>P2</span>
              </button>
              <div className="grid grid-cols-3 gap-1.5 w-32">
                <div />
                <button type="button" onPointerDown={() => steerTank(2, 0, -1)} onPointerUp={() => steerTank(2, 0, 0)} onPointerCancel={() => steerTank(2, 0, 0)} className="h-10 rounded-lg bg-rose-500/35 active:bg-rose-400/50 flex items-center justify-center touch-none"><ArrowUp className="w-4 h-4" /></button>
                <div />
                <button type="button" onPointerDown={() => steerTank(2, -1, 0)} onPointerUp={() => steerTank(2, 0, 0)} onPointerCancel={() => steerTank(2, 0, 0)} className="h-10 rounded-lg bg-rose-500/35 active:bg-rose-400/50 flex items-center justify-center touch-none"><ArrowLeft className="w-4 h-4" /></button>
                <button type="button" onPointerDown={() => steerTank(2, 0, 1)} onPointerUp={() => steerTank(2, 0, 0)} onPointerCancel={() => steerTank(2, 0, 0)} className="h-10 rounded-lg bg-rose-500/35 active:bg-rose-400/50 flex items-center justify-center touch-none"><ArrowDown className="w-4 h-4" /></button>
                <button type="button" onPointerDown={() => steerTank(2, 1, 0)} onPointerUp={() => steerTank(2, 0, 0)} onPointerCancel={() => steerTank(2, 0, 0)} className="h-10 rounded-lg bg-rose-500/35 active:bg-rose-400/50 flex items-center justify-center touch-none"><ArrowRight className="w-4 h-4" /></button>
              </div>
            </div>
          )}
        </div>

        {!isOnline && winner && (
          <div className="absolute inset-0 bg-black/80 flex items-center justify-center p-4 z-20">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border-2 border-amber-400/60 p-6 text-center space-y-4">
              <Trophy className="w-10 h-10 text-amber-300 mx-auto animate-bounce" />
              <h2 className="text-2xl font-black">{winner === 'P1' ? 'Player 1' : mode === 'ai' ? 'AI' : 'Player 2'} Wins!</h2>
              <div className="flex flex-col gap-2">
                <button type="button" onClick={() => resetMatch()} className="min-h-[44px] rounded-xl bg-amber-400 text-slate-950 font-black text-sm">Play Again</button>
                <button type="button" onClick={onBack} className="min-h-[44px] rounded-xl bg-slate-800 text-white font-bold text-sm">Main Menu</button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
