import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, Pause, Play, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface PinballGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const W = 340;
const H = 540;
const WIN_GOALS = 5;

const CLASSIC_BUMPERS = [
  { x: 110, y: 150, r: 22, pts: 100, color: '#F43F5E' },
  { x: 220, y: 150, r: 22, pts: 100, color: '#38BDF8' },
  { x: 165, y: 225, r: 24, pts: 150, color: '#FACC15' },
  { x: 95, y: 285, r: 16, pts: 75, color: '#A855F7' },
  { x: 235, y: 285, r: 16, pts: 75, color: '#22C55E' },
];

export const PinballGame: React.FC<PinballGameProps> = ({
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
  const [mode, setMode] = useState<'2p' | 'ai' | '1p'>('2p');
  const [p1Goals, setP1Goals] = useState(0); // Red Bottom (scores at Top)
  const [p2Goals, setP2Goals] = useState(0); // Blue Top (scores at Bottom)
  const [classicScore, setClassicScore] = useState(0);
  const [ballsLeft, setBallsLeft] = useState(3);
  const [multiplier, setMultiplier] = useState(1);
  const [paused, setPaused] = useState(false);
  const [ended, setEnded] = useState(false);
  const [winnerSide, setWinnerSide] = useState<1 | 2 | null>(null);

  const isOnline = Boolean(activeOnlineRoom && currentUserUid);
  const isHostPlayer = activeOnlineRoom?.hostUid === currentUserUid;
  const online = useOnlineMatch({
    initialRoom: activeOnlineRoom,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1, p2) => {
      onRecordOnlineResult?.(outcome, (isHostPlayer ? p1 : p2) * 50 + (outcome === 'win' ? 80 : 15), 40);
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  // Ball state: in 2p/ai/online starts in center; in 1p starts in launch lane
  const ballRef = useRef({ x: W / 2, y: H / 2, vx: 3.1, vy: 4.4, inLane: false });
  const botLUp = useRef(false);
  const botRUp = useRef(false);
  const topLUp = useRef(false);
  const topRUp = useRef(false);

  const p1Ref = useRef(0);
  const p2Ref = useRef(0);
  const scoreRef = useRef(0);
  const multRef = useRef(1);
  const ballsRef = useRef(3);
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);

  const modeRef = useRef(mode);
  const isOnlineRef = useRef(isOnline);
  const isHostRef = useRef(online.isHost);
  const canPlayRef = useRef(online.canPlay);
  const roomRef = useRef(online.room);

  modeRef.current = isOnline ? '2p' : mode;
  isOnlineRef.current = isOnline;
  isHostRef.current = online.isHost;
  canPlayRef.current = online.canPlay;
  roomRef.current = online.room;

  const serveDuelBall = useCallback((towardBottom: boolean) => {
    const angle = (Math.random() - 0.5) * 1.1;
    const speed = 5.4;
    ballRef.current = {
      x: W / 2,
      y: H / 2,
      vx: Math.sin(angle) * speed,
      vy: (towardBottom ? 1 : -1) * Math.cos(angle) * speed,
      inLane: false,
    };
  }, []);

  const launchClassicBall = useCallback(() => {
    const b = ballRef.current;
    if (!b.inLane) return;
    b.inLane = false;
    b.vx = -2.2 - Math.random() * 1.4;
    b.vy = -13.5 - Math.random() * 2;
    soundEngine.playThrow();
  }, []);

  const resetGame = useCallback((nextMode: '2p' | 'ai' | '1p' = mode) => {
    setMode(nextMode);
    p1Ref.current = 0;
    p2Ref.current = 0;
    scoreRef.current = 0;
    multRef.current = 1;
    ballsRef.current = 3;
    setP1Goals(0);
    setP2Goals(0);
    setClassicScore(0);
    setMultiplier(1);
    setBallsLeft(3);
    setPaused(false);
    setEnded(false);
    setWinnerSide(null);
    reportedRef.current = false;
    startMsRef.current = Date.now();
    if (nextMode === '1p') {
      ballRef.current = { x: 312, y: 455, vx: 0, vy: 0, inLane: true };
    } else {
      serveDuelBall(Math.random() < 0.5);
    }
  }, [mode, serveDuelBall]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && !online.room.statePayload?.bx) {
      p1Ref.current = 0;
      p2Ref.current = 0;
      setP1Goals(0);
      setP2Goals(0);
      setEnded(false);
      setWinnerSide(null);
      serveDuelBall(true);
    }
  }, [isOnline, online.room?.roomId, serveDuelBall]);

  // Guest mirrors authoritative Host pinball state
  useEffect(() => {
    if (!isOnline || online.isHost || !online.room) return;
    const r = online.room;
    setP1Goals(r.p1Score);
    setP2Goals(r.p2Score);
    const sp = r.statePayload || {};
    if (typeof sp.bx === 'number' && typeof sp.by === 'number') {
      ballRef.current.x = sp.bx;
      ballRef.current.y = sp.by;
      if (typeof sp.vx === 'number') ballRef.current.vx = sp.vx;
      if (typeof sp.vy === 'number') ballRef.current.vy = sp.vy;
    }
    if (typeof sp.bl === 'boolean') botLUp.current = sp.bl;
    if (typeof sp.br === 'boolean') botRUp.current = sp.br;
    if (r.status === 'finished' || r.status === 'abandoned') {
      setEnded(true);
      setWinnerSide(r.winnerUid === r.hostUid ? 1 : 2);
    }
  }, [isOnline, online.isHost, online.room]);

  const setMyFlipper = useCallback(
    (side: 'left' | 'right', down: boolean) => {
      const onl = onlineRef.current;
      if (isOnline && !onl.isHost) {
        if (side === 'left') topLUp.current = down;
        else topRUp.current = down;
        onl.pushGuestRealtimeState({ fl: topLUp.current, fr: topRUp.current }, true);
        return;
      }
      if (side === 'left') botLUp.current = down;
      else botRUp.current = down;
    },
    [isOnline]
  );

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a') setMyFlipper('left', true);
      if (e.key === 'ArrowRight' || e.key === 'd') setMyFlipper('right', true);
      if (e.key === ' ') launchClassicBall();
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a') setMyFlipper('left', false);
      if (e.key === 'ArrowRight' || e.key === 'd') setMyFlipper('right', false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [launchClassicBall, setMyFlipper]);

  useEffect(() => {
    let raf = 0;

    const step = () => {
      const activeMode = modeRef.current;
      const b = ballRef.current;

      // Guest smooth dead reckoning between snapshots
      if (isOnlineRef.current && !isHostRef.current) {
        if (canPlayRef.current && !ended) {
          b.x = Math.max(40, Math.min(W - 40, b.x + b.vx * 0.55));
          b.y = Math.max(30, Math.min(H - 30, b.y + b.vy * 0.55));
        }
        return;
      }

      if (paused || ended) return;
      if (isOnlineRef.current && !canPlayRef.current) return;

      if (activeMode === '1p') {
        if (!b.inLane) {
          b.vy += 0.24;
          b.x += b.vx;
          b.y += b.vy;

          if (b.y < 140) {
            const cx = 170;
            const cy = 140;
            const dx = b.x - cx;
            const dy = b.y - cy;
            const dist = Math.hypot(dx, dy);
            if (dist > 152) {
              const nx = dx / dist;
              const ny = dy / dist;
              b.x = cx + nx * 152;
              b.y = cy + ny * 152;
              const dot = b.vx * nx + b.vy * ny;
              if (dot > 0) {
                b.vx -= 1.85 * dot * nx;
                b.vy -= 1.85 * dot * ny;
              }
            }
          }

          if (b.x < 18) { b.x = 18; b.vx = Math.abs(b.vx) * 0.85; }
          if (b.x > 292 && b.y > 140) { b.x = 292; b.vx = -Math.abs(b.vx) * 0.85; }
          if (b.y < 18) { b.y = 18; b.vy = Math.abs(b.vy) * 0.85; }

          for (const bmp of CLASSIC_BUMPERS) {
            const dx = b.x - bmp.x;
            const dy = b.y - bmp.y;
            const dist = Math.hypot(dx, dy);
            const minD = bmp.r + 8;
            if (dist < minD && dist > 0.01) {
              const nx = dx / dist;
              const ny = dy / dist;
              b.x = bmp.x + nx * minD;
              b.y = bmp.y + ny * minD;
              b.vx = nx * 7.8;
              b.vy = ny * 7.8;
              scoreRef.current += bmp.pts * multRef.current;
              setClassicScore(scoreRef.current);
              if (scoreRef.current > 1000 && multRef.current < 3) {
                multRef.current = Math.min(3, multRef.current + 1);
                setMultiplier(multRef.current);
              }
              soundEngine.playPop(3);
            }
          }

          const flipY = 472;
          if (b.y > flipY - 12 && b.y < flipY + 18) {
            if (b.x > 55 && b.x < 145) {
              if (botLUp.current) { b.vy = -10.5; b.vx += 2.6; soundEngine.playClack(1.2); }
              else if (b.vy > 0) { b.y = flipY - 12; b.vy = -b.vy * 0.55; b.vx += 1.6; }
            } else if (b.x >= 165 && b.x < 255) {
              if (botRUp.current) { b.vy = -10.5; b.vx -= 2.6; soundEngine.playClack(1.2); }
              else if (b.vy > 0) { b.y = flipY - 12; b.vy = -b.vy * 0.55; b.vx -= 1.6; }
            }
          }

          if (b.y > H + 10) {
            ballsRef.current -= 1;
            setBallsLeft(ballsRef.current);
            soundEngine.playError();
            if (ballsRef.current <= 0) {
              setEnded(true);
              if (!reportedRef.current) {
                reportedRef.current = true;
                const dur = Math.max(8, Math.round((Date.now() - startMsRef.current) / 1000));
                onMatchFinish(scoreRef.current >= 500 ? 'win' : 'loss', scoreRef.current, dur);
              }
            } else {
              ballRef.current = { x: 312, y: 455, vx: 0, vy: 0, inLane: true };
            }
          }
        }
        return;
      }

      // --- 2P / vs AI / Online Red-vs-Blue Duel Pinball (matching IMG-20261212-WA0089.jpg) ---
      if (isOnlineRef.current && isHostRef.current) {
        const gs = roomRef.current?.guestState;
        if (gs) {
          topLUp.current = Boolean(gs.fl);
          topRUp.current = Boolean(gs.fr);
        }
      } else if (activeMode === 'ai') {
        topLUp.current = b.y < 145 && b.x < W / 2 + 12 && b.vy < 0;
        topRUp.current = b.y < 145 && b.x >= W / 2 - 12 && b.vy < 0;
      }

      b.x += b.vx;
      b.y += b.vy;
      // Gentle center acceleration keeping duel lively
      const spd = Math.hypot(b.vx, b.vy);
      if (spd < 4.5) {
        const scale = 4.6 / Math.max(0.1, spd);
        b.vx *= scale;
        b.vy *= scale;
      } else if (spd > 10.5) {
        const scale = 10.5 / spd;
        b.vx *= scale;
        b.vy *= scale;
      }

      // Playfield side walls (black framed inner box x: 48..292)
      const leftWall = 48 + 11;
      const rightWall = W - 48 - 11;
      if (b.x < leftWall) {
        b.x = leftWall;
        b.vx = Math.abs(b.vx);
        soundEngine.playClack(0.5);
      } else if (b.x > rightWall) {
        b.x = rightWall;
        b.vx = -Math.abs(b.vx);
        soundEngine.playClack(0.5);
      }

      // Center Diamond Bumper (at W/2, H/2, radius 28)
      const dxD = b.x - W / 2;
      const dyD = b.y - H / 2;
      const distD = Math.hypot(dxD, dyD);
      if (distD < 36 && distD > 0.01) {
        const nx = dxD / distD;
        const ny = dyD / distD;
        b.x = W / 2 + nx * 37;
        b.y = H / 2 + ny * 37;
        b.vx = nx * 7.4;
        b.vy = ny * 7.4;
        soundEngine.playPop(3);
      }

      // Upper & Lower Side Round Bumpers
      const duelPosts = [
        { x: 102, y: 175, r: 16 },
        { x: 238, y: 175, r: 16 },
        { x: 102, y: H - 175, r: 16 },
        { x: 238, y: H - 175, r: 16 },
      ];
      for (const p of duelPosts) {
        const dx = b.x - p.x;
        const dy = b.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d < p.r + 11 && d > 0.01) {
          const nx = dx / d;
          const ny = dy / d;
          b.x = p.x + nx * (p.r + 12);
          b.y = p.y + ny * (p.r + 12);
          b.vx = nx * 6.8;
          b.vy = ny * 6.8;
          soundEngine.playPop(2);
        }
      }

      // Bottom Red Flippers (P1) around y = H - 72
      const botY = H - 72;
      if (b.y > botY - 16 && b.y < botY + 18) {
        if (b.x >= 56 && b.x <= 165) {
          b.y = botY - 16;
          b.vy = botLUp.current ? -9.5 : -Math.max(4.5, Math.abs(b.vy) * 0.9);
          b.vx += botLUp.current ? 2.8 : 0.8;
          soundEngine.playClack(1.1);
        } else if (b.x >= 175 && b.x <= 284) {
          b.y = botY - 16;
          b.vy = botRUp.current ? -9.5 : -Math.max(4.5, Math.abs(b.vy) * 0.9);
          b.vx -= botRUp.current ? 2.8 : 0.8;
          soundEngine.playClack(1.1);
        }
      }

      // Top Blue Flippers (P2 / AI) around y = 72
      const topY = 72;
      if (b.y > topY - 18 && b.y < topY + 16) {
        if (b.x >= 56 && b.x <= 165) {
          b.y = topY + 16;
          b.vy = topLUp.current ? 9.5 : Math.max(4.5, Math.abs(b.vy) * 0.9);
          b.vx += topLUp.current ? 2.8 : 0.8;
          soundEngine.playClack(1.1);
        } else if (b.x >= 175 && b.x <= 284) {
          b.y = topY + 16;
          b.vy = topRUp.current ? 9.5 : Math.max(4.5, Math.abs(b.vy) * 0.9);
          b.vx -= topRUp.current ? 2.8 : 0.8;
          soundEngine.playClack(1.1);
        }
      }

      // Top & Bottom Goal scoring
      let scored = false;
      if (b.y < 32) {
        p1Ref.current += 1;
        setP1Goals(p1Ref.current);
        soundEngine.playPocket();
        scored = true;
        if (p1Ref.current >= WIN_GOALS) {
          setEnded(true);
          setWinnerSide(1);
          if (isOnlineRef.current && isHostRef.current && roomRef.current) {
            onlineRef.current.pushHostRealtimeState({
              statePayload: { bx: b.x, by: b.y, vx: 0, vy: 0, bl: botLUp.current, br: botRUp.current },
              p1Score: p1Ref.current,
              p2Score: p2Ref.current,
              status: 'finished',
              winnerUid: roomRef.current.hostUid,
              force: true,
            });
          } else if (!isOnlineRef.current && !reportedRef.current) {
            reportedRef.current = true;
            soundEngine.playVictory();
            onMatchFinish('win', p1Ref.current * 50 + 80, Math.max(6, Math.round((Date.now() - startMsRef.current) / 1000)));
          }
          return;
        }
        serveDuelBall(false);
      } else if (b.y > H - 32) {
        p2Ref.current += 1;
        setP2Goals(p2Ref.current);
        soundEngine.playError();
        scored = true;
        if (p2Ref.current >= WIN_GOALS) {
          setEnded(true);
          setWinnerSide(2);
          if (isOnlineRef.current && isHostRef.current && roomRef.current) {
            onlineRef.current.pushHostRealtimeState({
              statePayload: { bx: b.x, by: b.y, vx: 0, vy: 0, bl: botLUp.current, br: botRUp.current },
              p1Score: p1Ref.current,
              p2Score: p2Ref.current,
              status: 'finished',
              winnerUid: roomRef.current.guestUid,
              force: true,
            });
          } else if (!isOnlineRef.current && !reportedRef.current) {
            reportedRef.current = true;
            onMatchFinish(activeMode === '2p' ? 'win' : 'loss', p1Ref.current * 50 + 20, Math.max(6, Math.round((Date.now() - startMsRef.current) / 1000)));
          }
          return;
        }
        serveDuelBall(true);
      }

      if (isOnlineRef.current && isHostRef.current) {
        onlineRef.current.pushHostRealtimeState({
          statePayload: {
            bx: Math.round(ballRef.current.x * 10) / 10,
            by: Math.round(ballRef.current.y * 10) / 10,
            vx: Math.round(ballRef.current.vx * 100) / 100,
            vy: Math.round(ballRef.current.vy * 100) / 100,
            bl: botLUp.current,
            br: botRUp.current,
          },
          p1Score: p1Ref.current,
          p2Score: p2Ref.current,
          force: scored,
        });
      }
    };

    const draw = () => {
      const c = canvasRef.current;
      if (!c) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== W * dpr) {
        c.width = W * dpr;
        c.height = H * dpr;
      }
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      const b = ballRef.current;
      const activeMode = modeRef.current;

      if (activeMode === '1p') {
        ctx.fillStyle = '#0B1026';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, W - 8, H - 8);

        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(298, 150);
        ctx.lineTo(298, H - 10);
        ctx.stroke();

        for (const bmp of CLASSIC_BUMPERS) {
          ctx.fillStyle = bmp.color;
          ctx.beginPath();
          ctx.arc(bmp.x, bmp.y, bmp.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#0F172A';
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(bmp.pts), bmp.x, bmp.y);
        }

        const drawClassicFlipper = (x1: number, y1: number, len: number, dir: number, up: boolean) => {
          const ang = up ? -0.45 * dir : 0.35 * dir;
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 + Math.cos(ang) * len * dir, y1 + Math.sin(ang) * len);
          ctx.stroke();
        };
        drawClassicFlipper(60, 472, 72, 1, botLUp.current);
        drawClassicFlipper(252, 472, 72, -1, botRUp.current);

        ctx.fillStyle = '#E2E8F0';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      // Flat-Vector Pinball Playfield matching IMG-20261212-WA0089.jpg
      ctx.fillStyle = '#22A947'; // Vibrant green table outer frame
      ctx.fillRect(0, 0, W, H);

      // Outer black & white border box
      ctx.fillStyle = '#000000';
      ctx.fillRect(26, 20, W - 52, H - 40);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(34, 28, W - 68, H - 56);
      ctx.fillStyle = '#000000';
      ctx.fillRect(42, 36, W - 84, H - 72);

      // Salmon/Coral inner playfield
      ctx.fillStyle = '#FA8B7E';
      ctx.fillRect(48, 42, W - 96, H - 84);

      // Center drop shadow + diamond bumper
      ctx.save();
      ctx.translate(W / 2 + 5, H / 2 + 5);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(-20, -20, 40, 40);
      ctx.restore();

      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#000000';
      ctx.fillRect(-22, -22, 44, 44);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-11, -11, 22, 22);
      ctx.restore();

      // Side round bumpers
      const posts = [
        { x: 102, y: 175, c: '#38BDF8' },
        { x: 238, y: 175, c: '#38BDF8' },
        { x: 102, y: H - 175, c: '#EF4444' },
        { x: 238, y: H - 175, c: '#EF4444' },
      ];
      for (const p of posts) {
        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw bold vector flippers (Red Bottom, Blue Top)
      const drawDuelFlipper = (x1: number, y1: number, dir: number, ang: number, fill: string) => {
        ctx.save();
        ctx.translate(x1, y1);
        ctx.rotate(ang * dir);
        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.roundRect(-10, -10, 74 * dir > 0 ? 74 : 74, 20, 10);
        if (dir < 0) {
          ctx.restore();
          ctx.save();
          ctx.translate(x1, y1);
          ctx.rotate(-ang);
          ctx.fillStyle = '#000000';
          ctx.beginPath();
          ctx.roundRect(-64, -10, 74, 20, 10);
          ctx.fill();
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.roundRect(-60, -6, 66, 12, 6);
          ctx.fill();
        } else {
          ctx.fill();
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.roundRect(-6, -6, 66, 12, 6);
          ctx.fill();
        }
        // Pivot circle
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };

      // Bottom Red Flippers
      drawDuelFlipper(68, H - 72, 1, botLUp.current ? -0.45 : 0.35, '#EF4444');
      drawDuelFlipper(W - 68, H - 72, -1, botRUp.current ? -0.45 : 0.35, '#EF4444');

      // Top Blue Flippers
      drawDuelFlipper(68, 72, 1, topLUp.current ? 0.45 : -0.35, '#38BDF8');
      drawDuelFlipper(W - 68, 72, -1, topRUp.current ? 0.45 : -0.35, '#38BDF8');

      // Ball (white circle with crisp black stroke + shadow)
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.arc(b.x + 3, b.y + 4, 11, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    };

    const tick = () => {
      step();
      draw();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, ended, onMatchFinish, serveDuelBall]);

  const handleExit = () => {
    if (isOnline) online.forfeitMatch().catch(() => {});
    onBack();
  };

  const activeMode = isOnline ? '2p' : mode;
  const isGuestOnline = isOnline && !online.isHost;

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-[#22A947] text-white select-none relative">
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

      {!isOnline && (
        <header className="px-3 py-2 bg-black/30 backdrop-blur-xs border-b border-black/20 flex items-center justify-between gap-2 shrink-0">
          <button type="button" onClick={handleExit} className="min-h-[36px] px-2.5 rounded-xl bg-white text-slate-950 text-xs font-black flex items-center gap-1">
            <ChevronLeft className="w-4 h-4" />
            <span>Menu</span>
          </button>

          <div className="flex p-0.5 rounded-xl bg-black/40 border border-white/20">
            <button type="button" onClick={() => resetGame('2p')} className={`px-2.5 py-1 rounded-lg text-xs font-black flex items-center gap-1 ${mode === '2p' ? 'bg-white text-slate-950' : 'text-white'}`}>
              <Users className="w-3.5 h-3.5" />
              <span>2P</span>
            </button>
            <button type="button" onClick={() => resetGame('ai')} className={`px-2.5 py-1 rounded-lg text-xs font-black flex items-center gap-1 ${mode === 'ai' ? 'bg-white text-slate-950' : 'text-white'}`}>
              <Bot className="w-3.5 h-3.5" />
              <span>AI</span>
            </button>
            <button type="button" onClick={() => resetGame('1p')} className={`px-2.5 py-1 rounded-lg text-xs font-black ${mode === '1p' ? 'bg-amber-300 text-slate-950' : 'text-white'}`}>
              1P
            </button>
            {onOpenFriends && (
              <button type="button" onClick={onOpenFriends} className="px-2 py-1 rounded-lg text-xs font-black text-emerald-300 flex items-center gap-1">
                <Wifi className="w-3.5 h-3.5" />
                <span>Online</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setPaused((p) => !p)} className="min-h-[34px] min-w-[34px] rounded-xl bg-black/35 flex items-center justify-center">
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
            <button type="button" onClick={() => resetGame()} className="min-h-[34px] min-w-[34px] rounded-xl bg-black/35 flex items-center justify-center">
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </header>
      )}

      {activeMode === '1p' && (
        <div className="px-4 pt-1.5 grid grid-cols-3 gap-2 text-center shrink-0">
          <div className="rounded-xl bg-black/35 py-1"><p className="text-[10px]">Score</p><p className="text-sm font-black">{classicScore}</p></div>
          <div className="rounded-xl bg-black/35 py-1"><p className="text-[10px]">Mult</p><p className="text-sm font-black">{multiplier}x</p></div>
          <div className="rounded-xl bg-black/35 py-1"><p className="text-[10px]">Balls</p><p className="text-sm font-black">{ballsLeft}</p></div>
        </div>
      )}

      <main className="flex-1 min-h-0 flex flex-col items-center justify-between p-2 gap-1.5 relative">
        {/* Side Half-Pill Score Badge & EXIT Pill matching IMG-20261212-WA0089.jpg */}
        {activeMode !== '1p' && (
          <>
            <div className="absolute left-0 top-1/2 -translate-y-1/2 z-10 bg-white rounded-r-full px-2.5 py-3 shadow-lg flex flex-col items-center gap-0.5 text-sm font-black border-2 border-l-0 border-black">
              <span className="text-sky-500">{p2Goals}</span>
              <span className="text-slate-400 text-[10px]">•</span>
              <span className="text-rose-500">{p1Goals}</span>
            </div>
            <button
              type="button"
              onClick={handleExit}
              className="absolute right-0 top-1/2 -translate-y-1/2 z-10 bg-white text-slate-900 rounded-l-full px-2 py-4 shadow-lg text-[10px] font-black tracking-widest border-2 border-r-0 border-black"
              style={{ writingMode: 'vertical-rl' }}
            >
              EXIT
            </button>
          </>
        )}

        {/* Top 2P Flipper Controls (Local 2P only) */}
        {!isOnline && activeMode === '2p' && (
          <div className="w-full max-w-xs shrink-0 grid grid-cols-2 gap-2 rotate-180">
            <button
              type="button"
              onPointerDown={() => { topLUp.current = true; }}
              onPointerUp={() => { topLUp.current = false; }}
              onPointerLeave={() => { topLUp.current = false; }}
              className="min-h-[40px] rounded-2xl bg-sky-400 text-slate-950 border-2 border-black font-black text-xs active:scale-95"
            >
              P2 LEFT
            </button>
            <button
              type="button"
              onPointerDown={() => { topRUp.current = true; }}
              onPointerUp={() => { topRUp.current = false; }}
              onPointerLeave={() => { topRUp.current = false; }}
              className="min-h-[40px] rounded-2xl bg-sky-400 text-slate-950 border-2 border-black font-black text-xs active:scale-95"
            >
              P2 RIGHT
            </button>
          </div>
        )}

        <div className="game-stage">
          <canvas ref={canvasRef} className="fit-340-540 rounded-2xl shadow-xl" />
        </div>

        {/* Bottom Controls */}
        {activeMode === '1p' ? (
          <div className="w-full max-w-md shrink-0 grid grid-cols-3 gap-2.5 pb-3 pt-1 touch-none">
            <button
              type="button"
              onPointerDown={() => setMyFlipper('left', true)}
              onPointerUp={() => setMyFlipper('left', false)}
              onPointerLeave={() => setMyFlipper('left', false)}
              onPointerCancel={() => setMyFlipper('left', false)}
              className="min-h-[56px] rounded-2xl bg-sky-500 text-slate-950 font-black text-sm border-2 border-black active:scale-95 shadow-lg"
            >
              LEFT
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                launchClassicBall();
              }}
              className="min-h-[56px] rounded-2xl bg-amber-400 text-slate-950 font-black text-sm border-2 border-black active:scale-95 shadow-lg"
            >
              LAUNCH
            </button>
            <button
              type="button"
              onPointerDown={() => setMyFlipper('right', true)}
              onPointerUp={() => setMyFlipper('right', false)}
              onPointerLeave={() => setMyFlipper('right', false)}
              onPointerCancel={() => setMyFlipper('right', false)}
              className="min-h-[56px] rounded-2xl bg-sky-500 text-slate-950 font-black text-sm border-2 border-black active:scale-95 shadow-lg"
            >
              RIGHT
            </button>
          </div>
        ) : (
          <div className="w-full max-w-sm shrink-0 grid grid-cols-2 gap-3 pb-3 pt-1 touch-none">
            <button
              type="button"
              onPointerDown={() => setMyFlipper('left', true)}
              onPointerUp={() => setMyFlipper('left', false)}
              onPointerLeave={() => setMyFlipper('left', false)}
              onPointerCancel={() => setMyFlipper('left', false)}
              className={`min-h-[58px] rounded-2xl border-2 border-black font-black text-sm active:scale-95 shadow-lg ${
                isGuestOnline ? 'bg-sky-400 text-slate-950' : 'bg-rose-500 text-white'
              }`}
            >
              {isGuestOnline ? 'P2 LEFT' : 'LEFT FLIPPER'}
            </button>
            <button
              type="button"
              onPointerDown={() => setMyFlipper('right', true)}
              onPointerUp={() => setMyFlipper('right', false)}
              onPointerLeave={() => setMyFlipper('right', false)}
              onPointerCancel={() => setMyFlipper('right', false)}
              className={`min-h-[58px] rounded-2xl border-2 border-black font-black text-sm active:scale-95 shadow-lg ${
                isGuestOnline ? 'bg-sky-400 text-slate-950' : 'bg-rose-500 text-white'
              }`}
            >
              {isGuestOnline ? 'P2 RIGHT' : 'RIGHT FLIPPER'}
            </button>
          </div>
        )}

        {!isOnline && ended && (
          <div className="absolute inset-0 bg-black/80 flex items-center justify-center p-4 z-20">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border-2 border-amber-400/60 p-6 text-center space-y-4">
              <Trophy className="w-10 h-10 text-amber-300 mx-auto animate-bounce" />
              <h2 className="text-2xl font-black">
                {activeMode === '1p'
                  ? 'Pinball Over!'
                  : winnerSide === 1
                    ? 'Red Player Wins!'
                    : activeMode === 'ai'
                      ? 'Blue AI Wins!'
                      : 'Blue Player Wins!'}
              </h2>
              <p className="text-sm text-cyan-200 font-bold">
                {activeMode === '1p' ? `Final Score: ${classicScore}` : `Red ${p1Goals} — Blue ${p2Goals}`}
              </p>
              <div className="flex flex-col gap-2">
                <button type="button" onClick={() => resetGame()} className="min-h-[44px] rounded-xl bg-amber-400 text-slate-950 font-black text-sm">Play Again</button>
                <button type="button" onClick={onBack} className="min-h-[44px] rounded-xl bg-slate-800 text-white font-bold text-sm">Main Menu</button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
