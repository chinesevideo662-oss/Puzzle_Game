import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronLeft, Pause, Play, RotateCcw, Trophy, Wifi } from 'lucide-react';
import { soundEngine } from '../utils/sound';
import { OnlineMultiplayerProps } from '../types/game';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface TennisGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const W = 340;
const H = 430;
const COURT_PAD = 18;
const NET_Y = H / 2;
const P1_Y = H - 36;
const P2_Y = 36;
const WIN_POINTS = 7;
const MATCH_SECONDS = 60;

export const TennisGame: React.FC<TennisGameProps> = ({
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
  const [phase, setPhase] = useState<'countdown' | 'playing' | 'paused' | 'ended'>(isOnline ? 'playing' : 'countdown');
  const [countdown, setCountdown] = useState<'3' | '2' | '1' | 'GO!'>('3');
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [timeLeft, setTimeLeft] = useState(MATCH_SECONDS);
  const [winner, setWinner] = useState<1 | 2 | 'draw' | null>(null);

  const controlsRef = useRef({
    p1Left: false,
    p1Right: false,
    p2Left: false,
    p2Right: false,
  });

  const simRef = useRef({
    p1X: W / 2,
    p2X: W / 2,
    p1Swing: 0,
    p2Swing: 0,
    ballX: W / 2,
    ballY: NET_Y,
    ballZ: 22,
    ballVX: 2.2,
    ballVY: 3.9,
    ballVZ: 2.5,
    lastHitter: 2 as 1 | 2,
    bounceFlash: null as { x: number; y: number; life: number } | null,
    servePause: 0,
  });

  const scoreRef = useRef({ p1: 0, p2: 0 });
  const phaseRef = useRef(phase);
  const timeLeftRef = useRef(timeLeft);
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);
  const guestHitSeqRef = useRef(0);
  const appliedGuestHitSeqRef = useRef(0);
  phaseRef.current = phase;
  timeLeftRef.current = timeLeft;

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
        onMatchFinish(outcome, p1s * 35, dur);
      }
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  useEffect(() => {
    if (!isOnline || !online.room) return;
    guestHitSeqRef.current = 0;
    appliedGuestHitSeqRef.current = 0;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && !online.room.statePayload?.bx) {
      scoreRef.current = { p1: 0, p2: 0 };
      reportedRef.current = false;
      startMsRef.current = Date.now();
      simRef.current.p1X = W / 2;
      simRef.current.p2X = W / 2;
      simRef.current.p1Swing = 0;
      simRef.current.p2Swing = 0;
      simRef.current.bounceFlash = null;
      setP1Score(0);
      setP2Score(0);
      setTimeLeft(MATCH_SECONDS);
      setWinner(null);
    }
  }, [isOnline, online.room?.roomId]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    const payload = (online.room.statePayload || {}) as {
      p1X?: number;
      p2X?: number;
      p1Swing?: number;
      p2Swing?: number;
      bx?: number;
      by?: number;
      bz?: number;
      t?: number;
    };
    const guest = (online.room.guestState || {}) as { p2L?: boolean; p2R?: boolean; hitSeq?: number };
    if (online.isHost) {
      controlsRef.current.p2Left = Boolean(guest.p2L);
      controlsRef.current.p2Right = Boolean(guest.p2R);
      if (typeof guest.hitSeq === 'number' && guest.hitSeq > appliedGuestHitSeqRef.current) {
        appliedGuestHitSeqRef.current = guest.hitSeq;
        simRef.current.p2Swing = 16;
        soundEngine.playThrow();
      }
    } else {
      if (typeof payload.p1X === 'number') simRef.current.p1X = payload.p1X;
      if (typeof payload.p2X === 'number') simRef.current.p2X = payload.p2X;
      if (typeof payload.p1Swing === 'number') simRef.current.p1Swing = payload.p1Swing;
      if (typeof payload.p2Swing === 'number') simRef.current.p2Swing = payload.p2Swing;
      if (typeof payload.bx === 'number') simRef.current.ballX = payload.bx;
      if (typeof payload.by === 'number') simRef.current.ballY = payload.by;
      if (typeof payload.bz === 'number') simRef.current.ballZ = payload.bz;
      if (typeof payload.t === 'number') setTimeLeft(payload.t);
      scoreRef.current = { p1: online.room.p1Score, p2: online.room.p2Score };
      setP1Score(online.room.p1Score);
      setP2Score(online.room.p2Score);
    }
    if (online.room.status === 'finished' || online.room.status === 'abandoned') {
      setPhase('ended');
    } else {
      setPhase('playing');
    }
  }, [isOnline, online.isHost, online.room]);

  const serveBall = useCallback((towardPlayer: 1 | 2) => {
    const dirY = towardPlayer === 1 ? 1 : -1;
    simRef.current.ballX = W / 2 + (Math.random() - 0.5) * 60;
    simRef.current.ballY = NET_Y;
    simRef.current.ballZ = 24;
    simRef.current.ballVX = (Math.random() - 0.5) * 3.4;
    simRef.current.ballVY = dirY * 4.1;
    simRef.current.ballVZ = 2.6;
    simRef.current.lastHitter = towardPlayer === 1 ? 2 : 1;
    simRef.current.servePause = 28;
  }, []);

  const resetMatch = useCallback(() => {
    scoreRef.current = { p1: 0, p2: 0 };
    reportedRef.current = false;
    startMsRef.current = Date.now();
    simRef.current.p1X = W / 2;
    simRef.current.p2X = W / 2;
    simRef.current.p1Swing = 0;
    simRef.current.p2Swing = 0;
    simRef.current.bounceFlash = null;
    serveBall(1);
    setP1Score(0);
    setP2Score(0);
    setTimeLeft(MATCH_SECONDS);
    setWinner(null);
    setCountdown('3');
    setPhase('countdown');
  }, [serveBall]);

  // Countdown 3, 2, 1, GO!
  useEffect(() => {
    if (isOnline || phase !== 'countdown') return;
    soundEngine.playCountdownTick(false);
    const t1 = window.setTimeout(() => {
      setCountdown('2');
      soundEngine.playCountdownTick(false);
    }, 600);
    const t2 = window.setTimeout(() => {
      setCountdown('1');
      soundEngine.playCountdownTick(false);
    }, 1200);
    const t3 = window.setTimeout(() => {
      setCountdown('GO!');
      soundEngine.playCountdownTick(true);
    }, 1800);
    const t4 = window.setTimeout(() => {
      startMsRef.current = Date.now();
      setPhase('playing');
    }, 2250);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [isOnline, phase]);

  // 60s Match Timer
  useEffect(() => {
    if (phase !== 'playing') return;
    if (isOnline && (!online.canPlay || !online.isHost)) return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          const onl = onlineRef.current;
          const { p1, p2 } = scoreRef.current;
          const res: 1 | 2 | 'draw' = p1 > p2 ? 1 : p2 > p1 ? 2 : 'draw';
          setWinner(res);
          setPhase('ended');
          if (isOnline && onl.room) {
            onl.pushHostRealtimeState({
              statePayload: {
                p1X: Math.round(simRef.current.p1X),
                p2X: Math.round(simRef.current.p2X),
                p1Swing: simRef.current.p1Swing,
                p2Swing: simRef.current.p2Swing,
                bx: Math.round(simRef.current.ballX),
                by: Math.round(simRef.current.ballY),
                bz: Math.round(simRef.current.ballZ),
                t: 0,
              },
              p1Score: p1,
              p2Score: p2,
              status: 'finished',
              winnerUid: res === 1 ? onl.room.hostUid : res === 2 ? onl.room.guestUid : 'draw',
              force: true,
            });
          } else if (!reportedRef.current) {
            reportedRef.current = true;
            soundEngine.playVictory();
            onMatchFinish(res === 1 ? 'win' : res === 2 ? 'loss' : 'draw', p1 * 30, MATCH_SECONDS);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [isOnline, onMatchFinish, online.canPlay, online.isHost, phase]);

  const triggerHit = useCallback((player: 1 | 2) => {
    if (phaseRef.current !== 'playing') return;
    const onl = onlineRef.current;
    if (isOnline) {
      if (!onl.canPlay) return;
      if (!onl.isHost) {
        simRef.current.p2Swing = 16;
        guestHitSeqRef.current += 1;
        onl.pushGuestRealtimeState(
          {
            p2L: controlsRef.current.p2Left,
            p2R: controlsRef.current.p2Right,
            hitSeq: guestHitSeqRef.current,
          },
          true
        );
        soundEngine.playThrow();
        return;
      }
      simRef.current.p1Swing = 16;
      soundEngine.playThrow();
      return;
    }
    if (player === 1) simRef.current.p1Swing = 16;
    else simRef.current.p2Swing = 16;
    soundEngine.playThrow();
  }, [isOnline]);

  // Optional Keyboard Support for Desktop Testing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') controlsRef.current.p1Left = true;
      if (e.key === 'ArrowRight') controlsRef.current.p1Right = true;
      if (e.key === ' ') triggerHit(1);
      if (e.key === 'a' || e.key === 'A') controlsRef.current.p2Left = true;
      if (e.key === 'd' || e.key === 'D') controlsRef.current.p2Right = true;
      if (e.key === 'w' || e.key === 'W') triggerHit(2);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') controlsRef.current.p1Left = false;
      if (e.key === 'ArrowRight') controlsRef.current.p1Right = false;
      if (e.key === 'a' || e.key === 'A') controlsRef.current.p2Left = false;
      if (e.key === 'd' || e.key === 'D') controlsRef.current.p2Right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [triggerHit]);

  // Physics + Render Loop
  useEffect(() => {
    let raf = 0;

    const finishPoint = (scoringPlayer: 1 | 2) => {
      if (scoringPlayer === 1) scoreRef.current.p1++;
      else scoreRef.current.p2++;
      const p1 = scoreRef.current.p1;
      const p2 = scoreRef.current.p2;
      setP1Score(p1);
      setP2Score(p2);
      soundEngine.playPop(2);

      if (p1 >= WIN_POINTS || p2 >= WIN_POINTS) {
        const winP: 1 | 2 = p1 >= WIN_POINTS ? 1 : 2;
        setWinner(winP);
        setPhase('ended');
        const onl = onlineRef.current;
        if (isOnline && onl.room) {
          onl.pushHostRealtimeState({
            statePayload: {
              p1X: Math.round(simRef.current.p1X),
              p2X: Math.round(simRef.current.p2X),
              p1Swing: simRef.current.p1Swing,
              p2Swing: simRef.current.p2Swing,
              bx: Math.round(simRef.current.ballX),
              by: Math.round(simRef.current.ballY),
              bz: Math.round(simRef.current.ballZ),
              t: timeLeftRef.current,
            },
            p1Score: p1,
            p2Score: p2,
            status: 'finished',
            winnerUid: winP === 1 ? onl.room.hostUid : onl.room.guestUid,
            force: true,
          });
          return;
        }
        if (!reportedRef.current) {
          reportedRef.current = true;
          soundEngine.playVictory();
          const dur = Math.max(5, Math.round((Date.now() - startMsRef.current) / 1000));
          onMatchFinish(winP === 1 ? 'win' : 'loss', p1 * 35 + (winP === 1 ? 80 : 0), dur);
        }
        return;
      }

      serveBall(scoringPlayer === 1 ? 2 : 1);
      if (isOnline && onlineRef.current.room) {
        onlineRef.current.pushHostRealtimeState({
          statePayload: {
            p1X: Math.round(simRef.current.p1X),
            p2X: Math.round(simRef.current.p2X),
            p1Swing: simRef.current.p1Swing,
            p2Swing: simRef.current.p2Swing,
            bx: Math.round(simRef.current.ballX),
            by: Math.round(simRef.current.ballY),
            bz: Math.round(simRef.current.ballZ),
            t: timeLeftRef.current,
          },
          p1Score: p1,
          p2Score: p2,
          status: 'playing',
          force: true,
        });
      }
    };

    const step = () => {
      const s = simRef.current;
      const c = controlsRef.current;

      const moveSpeed = 5.4;
      if (c.p1Left) s.p1X -= moveSpeed;
      if (c.p1Right) s.p1X += moveSpeed;
      if (c.p2Left) s.p2X -= moveSpeed;
      if (c.p2Right) s.p2X += moveSpeed;

      s.p1X = Math.max(COURT_PAD + 28, Math.min(W - COURT_PAD - 28, s.p1X));
      s.p2X = Math.max(COURT_PAD + 28, Math.min(W - COURT_PAD - 28, s.p2X));

      if (s.p1Swing > 0) s.p1Swing--;
      if (s.p2Swing > 0) s.p2Swing--;
      if (s.bounceFlash) {
        s.bounceFlash.life--;
        if (s.bounceFlash.life <= 0) s.bounceFlash = null;
      }

      if (s.servePause > 0) {
        s.servePause--;
        return;
      }

      s.ballX += s.ballVX;
      s.ballY += s.ballVY;
      s.ballZ += s.ballVZ;
      s.ballVZ -= 0.19;

      // Sideline wall bounce inside court fence
      if (s.ballX < COURT_PAD + 8) {
        s.ballX = COURT_PAD + 8;
        s.ballVX = Math.abs(s.ballVX);
      } else if (s.ballX > W - COURT_PAD - 8) {
        s.ballX = W - COURT_PAD - 8;
        s.ballVX = -Math.abs(s.ballVX);
      }

      // Court surface bounce
      if (s.ballZ <= 0) {
        s.ballZ = 0;
        s.ballVZ = 4.2;
        s.bounceFlash = { x: s.ballX, y: s.ballY, life: 14 };
        soundEngine.playClack(0.45);
      }

      // P1 Racket Hit Detection (Bottom)
      if (
        s.lastHitter !== 1 &&
        s.p1Swing > 0 &&
        s.ballVY > 0 &&
        Math.abs(s.ballY - (P1_Y - 12)) < 28 &&
        Math.abs(s.ballX - s.p1X) < 38
      ) {
        const offset = (s.ballX - s.p1X) / 36;
        s.ballVY = -(4.9 + Math.min(2.4, (scoreRef.current.p1 + scoreRef.current.p2) * 0.16));
        s.ballVX = offset * 4.4 + (c.p1Right ? 0.7 : c.p1Left ? -0.7 : 0);
        s.ballVZ = 4.6;
        s.lastHitter = 1;
        soundEngine.playRacketHit();
      }

      // P2 Racket Hit Detection (Top)
      if (
        s.lastHitter !== 2 &&
        s.p2Swing > 0 &&
        s.ballVY < 0 &&
        Math.abs(s.ballY - (P2_Y + 12)) < 28 &&
        Math.abs(s.ballX - s.p2X) < 38
      ) {
        const offset = (s.ballX - s.p2X) / 36;
        s.ballVY = 4.9 + Math.min(2.4, (scoreRef.current.p1 + scoreRef.current.p2) * 0.16);
        s.ballVX = offset * 4.4 + (c.p2Right ? 0.7 : c.p2Left ? -0.7 : 0);
        s.ballVZ = 4.6;
        s.lastHitter = 2;
        soundEngine.playRacketHit();
      }

      // Missed Ball Beyond Baseline -> Opponent Scores
      if (s.ballY > H + 10) {
        finishPoint(2);
      } else if (s.ballY < -10) {
        finishPoint(1);
      } else if (isOnline && onlineRef.current.room && onlineRef.current.isHost) {
        onlineRef.current.pushHostRealtimeState({
          statePayload: {
            p1X: Math.round(s.p1X),
            p2X: Math.round(s.p2X),
            p1Swing: s.p1Swing,
            p2Swing: s.p2Swing,
            bx: Math.round(s.ballX),
            by: Math.round(s.ballY),
            bz: Math.round(s.ballZ),
            t: timeLeftRef.current,
          },
          p1Score: scoreRef.current.p1,
          p2Score: scoreRef.current.p2,
          status: 'playing',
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

      // Outer Court Apron
      ctx.fillStyle = '#15803D';
      ctx.fillRect(0, 0, W, H);

      // Inner Green Court Surface
      ctx.fillStyle = '#22C55E';
      ctx.fillRect(COURT_PAD, COURT_PAD, W - COURT_PAD * 2, H - COURT_PAD * 2);

      // White Court Markings
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 3;
      ctx.strokeRect(COURT_PAD, COURT_PAD, W - COURT_PAD * 2, H - COURT_PAD * 2);
      // Singles sidelines & service boxes
      ctx.lineWidth = 2;
      ctx.strokeRect(COURT_PAD + 22, COURT_PAD, W - (COURT_PAD + 22) * 2, H - COURT_PAD * 2);
      ctx.beginPath();
      ctx.moveTo(COURT_PAD + 22, NET_Y - 75);
      ctx.lineTo(W - COURT_PAD - 22, NET_Y - 75);
      ctx.moveTo(COURT_PAD + 22, NET_Y + 75);
      ctx.lineTo(W - COURT_PAD - 22, NET_Y + 75);
      ctx.moveTo(W / 2, NET_Y - 75);
      ctx.lineTo(W / 2, NET_Y + 75);
      ctx.stroke();

      // Center Net
      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.fillRect(COURT_PAD - 4, NET_Y - 4, W - COURT_PAD * 2 + 8, 8);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(COURT_PAD - 4, NET_Y);
      ctx.lineTo(W - COURT_PAD + 4, NET_Y);
      ctx.stroke();

      const s = simRef.current;

      // Bounce ring indicator
      if (s.bounceFlash) {
        ctx.strokeStyle = `rgba(250, 204, 21, ${s.bounceFlash.life / 14})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.bounceFlash.x, s.bounceFlash.y, (15 - s.bounceFlash.life) * 1.4, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw Cartoon Tennis Player & Racket
      const drawPlayer = (x: number, y: number, isTop: boolean, swing: number) => {
        const bodyColor = isTop ? '#EF4444' : '#2563EB';
        const racketTilt = swing > 0 ? (isTop ? 0.55 : -0.55) : 0;
        const reachOffset = swing > 0 ? (isTop ? 12 : -12) : 0;

        ctx.save();
        ctx.translate(x, y + reachOffset);

        // Racket Handle + Head
        ctx.save();
        ctx.translate(isTop ? -14 : 14, isTop ? 10 : -10);
        ctx.rotate(racketTilt);
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, isTop ? 16 : -16);
        ctx.stroke();

        ctx.fillStyle = swing > 0 ? 'rgba(250, 204, 21, 0.35)' : 'rgba(255,255,255,0.25)';
        ctx.strokeStyle = isTop ? '#FCA5A5' : '#93C5FD';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, isTop ? 22 : -22, 12, 15, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Cartoon Player Shoulders & Cap
        ctx.fillStyle = bodyColor;
        ctx.beginPath();
        ctx.ellipse(0, 0, 18, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FDE68A';
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = bodyColor;
        ctx.beginPath();
        ctx.arc(0, isTop ? -2 : 2, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      };

      drawPlayer(s.p2X, P2_Y, true, s.p2Swing);
      drawPlayer(s.p1X, P1_Y, false, s.p1Swing);

      // Ball Shadow + Tennis Ball
      const ballRadius = 7 + s.ballZ * 0.14;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.arc(s.ballX + 3, s.ballY + 5, 6.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#D9F99D';
      ctx.strokeStyle = '#65A30D';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(s.ballX, s.ballY - s.ballZ * 0.45, ballRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    };

    const tick = () => {
      const onl = onlineRef.current;
      if (phaseRef.current === 'playing' && (!isOnline || (onl.canPlay && onl.isHost))) {
        step();
      }
      draw();
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isOnline, onMatchFinish, serveBall]);

  const bindHold = (key: 'p1Left' | 'p1Right' | 'p2Left' | 'p2Right') => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      controlsRef.current[key] = true;
      if (isOnline && !online.isHost) {
        online.pushGuestRealtimeState(
          { p2L: controlsRef.current.p2Left, p2R: controlsRef.current.p2Right, hitSeq: guestHitSeqRef.current },
          true
        );
      }
    },
    onPointerUp: () => {
      controlsRef.current[key] = false;
      if (isOnline && !online.isHost) {
        online.pushGuestRealtimeState(
          { p2L: controlsRef.current.p2Left, p2R: controlsRef.current.p2Right, hitSeq: guestHitSeqRef.current },
          true
        );
      }
    },
    onPointerLeave: () => {
      controlsRef.current[key] = false;
    },
    onPointerCancel: () => {
      controlsRef.current[key] = false;
    },
  });

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-emerald-950 text-white select-none">
      {/* Header */}
      <header className="px-3 py-2 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-2">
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

        <div className="flex items-center gap-3 text-xs font-black tabular-nums">
          <span className="text-rose-400">P2: {p2Score}</span>
          <span className="px-2.5 py-0.5 rounded-lg bg-slate-800 text-amber-300">{timeLeft}s</span>
          <span className="text-sky-400">P1: {p1Score}</span>
        </div>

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
                onClick={resetMatch}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-800 flex items-center justify-center"
                aria-label="Restart Match"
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

      {/* Player 2 Top Touch Controls (Local 2P only) */}
      {!isOnline && (
        <div className="w-full px-3 sm:px-6 pt-1.5 flex items-center justify-between gap-2 touch-none shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              {...bindHold('p2Left')}
              className="w-16 h-12 rounded-2xl bg-rose-600 active:bg-rose-500 border border-rose-300/40 flex items-center justify-center shadow"
              aria-label="Player 2 Move Left"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <button
              type="button"
              {...bindHold('p2Right')}
              className="w-16 h-12 rounded-2xl bg-rose-600 active:bg-rose-500 border border-rose-300/40 flex items-center justify-center shadow"
              aria-label="Player 2 Move Right"
            >
              <ArrowRight className="w-6 h-6" />
            </button>
          </div>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              triggerHit(2);
            }}
            className="h-12 px-8 rounded-2xl bg-gradient-to-b from-rose-500 to-rose-700 active:scale-95 border-2 border-rose-300 font-black text-sm shadow-lg"
          >
            P2 HIT
          </button>
        </div>
      )}

      {/* Full-Screen Court Canvas */}
      <main className="game-stage p-1.5 sm:p-2 relative">
        <canvas
          ref={canvasRef}
          className="fit-340-430 rounded-2xl shadow-2xl border-2 border-white/40"
        />

        {phase === 'countdown' && (
          <div className="absolute inset-0 bg-black/55 backdrop-blur-[2px] flex flex-col items-center justify-center pointer-events-none">
            <span className="text-6xl font-black text-amber-300 animate-bounce">{countdown}</span>
            <p className="text-xs font-bold text-white/80 mt-2">First to {WIN_POINTS} points wins!</p>
          </div>
        )}

        {phase === 'paused' && (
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
                  onClick={resetMatch}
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
                {winner === 1 ? 'Player 1 Wins!' : winner === 2 ? 'Player 2 Wins!' : 'Draw Match!'}
              </h2>
              <p className="text-sm font-bold text-slate-300 tabular-nums">
                Final Score: P1 {p1Score} — P2 {p2Score}
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={resetMatch}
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

      {/* Bottom Touch Controls (Player 1 locally, or assigned player online) */}
      <div className="w-full px-3 sm:px-6 pb-3 pt-1.5 flex items-center justify-between gap-3 touch-none shrink-0">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            {...bindHold(isOnline && !online.isHost ? 'p2Left' : 'p1Left')}
            className={`w-20 h-14 rounded-2xl border-2 flex items-center justify-center shadow-lg active:scale-95 ${
              isOnline && !online.isHost
                ? 'bg-rose-600 active:bg-rose-500 border-rose-300/60'
                : 'bg-blue-600 active:bg-blue-500 border-blue-300/60'
            }`}
            aria-label="Move Left"
          >
            <ArrowLeft className="w-7 h-7" />
          </button>
          <button
            type="button"
            {...bindHold(isOnline && !online.isHost ? 'p2Right' : 'p1Right')}
            className={`w-20 h-14 rounded-2xl border-2 flex items-center justify-center shadow-lg active:scale-95 ${
              isOnline && !online.isHost
                ? 'bg-rose-600 active:bg-rose-500 border-rose-300/60'
                : 'bg-blue-600 active:bg-blue-500 border-blue-300/60'
            }`}
            aria-label="Move Right"
          >
            <ArrowRight className="w-7 h-7" />
          </button>
        </div>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            triggerHit(isOnline && !online.isHost ? 2 : 1);
          }}
          className={`h-14 px-9 rounded-2xl bg-gradient-to-b active:scale-95 border-2 font-black text-base shadow-xl ${
            isOnline && !online.isHost
              ? 'from-rose-500 to-rose-700 border-rose-300'
              : 'from-blue-500 to-blue-700 border-sky-300'
          }`}
        >
          {isOnline ? 'SWING HIT' : 'P1 HIT'}
        </button>
      </div>
    </div>
  );
};
