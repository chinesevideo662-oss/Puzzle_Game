import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Pause, Play, RotateCcw, Trophy, Wifi } from 'lucide-react';
import { soundEngine } from '../utils/sound';
import { OnlineMultiplayerProps } from '../types/game';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface SlingPuckGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

interface Puck {
  id: number;
  owner: 1 | 2; // 1 = bottom blue, 2 = top red (initial side / color)
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface ActivePull {
  pointerId: number;
  puckId: number;
  side: 1 | 2;
  anchorX: number;
  anchorY: number;
  pullX: number;
  pullY: number;
}

const BOARD_W = 360;
const BOARD_H = 560;
const WALL = 14;
const PUCK_R = 16;
const BARRIER_Y = BOARD_H / 2;
const BARRIER_THICK = 12;
const GATE_HALF_W = 32; // 64px opening for 32px diameter puck
const MATCH_SECONDS = 60;

function buildInitialPucks(pucksPerPlayer: 5 | 10): Puck[] {
  const list: Puck[] = [];
  const cols = 5;
  const spacingX = (BOARD_W - WALL * 2 - 44) / (cols - 1);
  const startX = WALL + 22;
  let id = 1;

  // Player 2 (Top - Red)
  for (let i = 0; i < pucksPerPlayer; i++) {
    const row = Math.floor(i / 5);
    const col = i % 5;
    list.push({
      id: id++,
      owner: 2,
      x: startX + col * spacingX,
      y: WALL + 52 + row * 40,
      vx: 0,
      vy: 0,
    });
  }

  // Player 1 (Bottom - Blue)
  for (let i = 0; i < pucksPerPlayer; i++) {
    const row = Math.floor(i / 5);
    const col = i % 5;
    list.push({
      id: id++,
      owner: 1,
      x: startX + col * spacingX,
      y: BOARD_H - WALL - 52 - row * 40,
      vx: 0,
      vy: 0,
    });
  }
  return list;
}

export const SlingPuckGame: React.FC<SlingPuckGameProps> = ({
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
  const [puckMode, setPuckMode] = useState<5 | 10>(5);
  const [phase, setPhase] = useState<'countdown' | 'playing' | 'paused' | 'ended'>(isOnline ? 'playing' : 'countdown');
  const [countdownText, setCountdownText] = useState<'3' | '2' | '1' | 'GO!'>('3');
  const [timeLeft, setTimeLeft] = useState(MATCH_SECONDS);
  const [counts, setCounts] = useState<{ p1Remaining: number; p2Remaining: number }>({
    p1Remaining: 5,
    p2Remaining: 5,
  });
  const [winner, setWinner] = useState<1 | 2 | 'draw' | null>(null);

  const pucksRef = useRef<Puck[]>(buildInitialPucks(5));
  const pullsRef = useRef<Map<number, ActivePull>>(new Map());
  const phaseRef = useRef(phase);
  const timeLeftRef = useRef(timeLeft);
  const puckModeRef = useRef(puckMode);
  const lastSoundRef = useRef(0);
  const startTimeRef = useRef(Date.now());
  const finishedReportedRef = useRef(false);
  const guestShotSeqRef = useRef(0);
  const appliedGuestSeqRef = useRef(0);

  phaseRef.current = phase;
  timeLeftRef.current = timeLeft;
  puckModeRef.current = puckMode;

  const online = useOnlineMatch({
    initialRoom: activeOnlineRoom,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1s) => {
      if (!finishedReportedRef.current) {
        finishedReportedRef.current = true;
        onRecordOnlineResult?.(outcome);
        const dur = Math.max(5, Math.round((Date.now() - startTimeRef.current) / 1000));
        onMatchFinish(outcome, Math.max(50, p1s * 40), dur);
      }
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  useEffect(() => {
    if (!isOnline || !online.room) return;
    appliedGuestSeqRef.current = 0;
    guestShotSeqRef.current = 0;
    if (online.room.turnNumber === 0 && !online.room.statePayload?.pucks) {
      pucksRef.current = buildInitialPucks(puckModeRef.current);
      pullsRef.current.clear();
      finishedReportedRef.current = false;
      startTimeRef.current = Date.now();
      setCounts({ p1Remaining: puckModeRef.current, p2Remaining: puckModeRef.current });
      setTimeLeft(MATCH_SECONDS);
      setWinner(null);
    }
  }, [isOnline, online.room?.roomId]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    const payload = (online.room.statePayload || {}) as { pucks?: number[]; t?: number };
    const guest = (online.room.guestState || {}) as {
      shot?: { puckId: number; vx: number; vy: number; seq: number };
    };
    if (online.isHost) {
      if (guest.shot && guest.shot.seq > appliedGuestSeqRef.current) {
        appliedGuestSeqRef.current = guest.shot.seq;
        const pk = pucksRef.current.find((p) => p.id === guest.shot!.puckId);
        if (pk) {
          pk.vx = guest.shot.vx;
          pk.vy = guest.shot.vy;
          soundEngine.playThrow();
        }
      }
    } else {
      if (Array.isArray(payload.pucks) && payload.pucks.length >= 4) {
        const grabbedIds = new Set<number>();
        pullsRef.current.forEach((ap) => grabbedIds.add(ap.puckId));
        const byId = new Map<number, { owner: 1 | 2; x: number; y: number }>();
        for (let i = 0; i + 3 < payload.pucks.length; i += 4) {
          byId.set(payload.pucks[i], {
            owner: (payload.pucks[i + 1] === 1 ? 1 : 2),
            x: payload.pucks[i + 2],
            y: payload.pucks[i + 3],
          });
        }
        pucksRef.current.forEach((p) => {
          if (grabbedIds.has(p.id)) return;
          const net = byId.get(p.id);
          if (net) {
            p.x = net.x;
            p.y = net.y;
          }
        });
      }
      if (typeof payload.t === 'number') setTimeLeft(payload.t);
      const p1OnOwn = pucksRef.current.filter((p) => p.y > BARRIER_Y).length;
      const p2OnOwn = pucksRef.current.filter((p) => p.y < BARRIER_Y).length;
      setCounts({ p1Remaining: p1OnOwn, p2Remaining: p2OnOwn });
    }
    if (online.room.status === 'finished' || online.room.status === 'abandoned') {
      setPhase('ended');
    } else {
      setPhase('playing');
    }
  }, [isOnline, online.isHost, online.room]);

  const resetMatch = useCallback((mode: 5 | 10) => {
    pucksRef.current = buildInitialPucks(mode);
    pullsRef.current.clear();
    finishedReportedRef.current = false;
    setPuckMode(mode);
    setCounts({ p1Remaining: mode, p2Remaining: mode });
    setTimeLeft(MATCH_SECONDS);
    setWinner(null);
    setCountdownText('3');
    setPhase('countdown');
    startTimeRef.current = Date.now();
  }, []);

  // 3, 2, 1, GO! countdown sequence (offline only; online uses synchronized room countdown)
  useEffect(() => {
    if (isOnline || phase !== 'countdown') return;
    soundEngine.playCountdownTick(false);
    const t1 = window.setTimeout(() => {
      setCountdownText('2');
      soundEngine.playCountdownTick(false);
    }, 650);
    const t2 = window.setTimeout(() => {
      setCountdownText('1');
      soundEngine.playCountdownTick(false);
    }, 1300);
    const t3 = window.setTimeout(() => {
      setCountdownText('GO!');
      soundEngine.playCountdownTick(true);
    }, 1950);
    const t4 = window.setTimeout(() => {
      startTimeRef.current = Date.now();
      setPhase('playing');
    }, 2400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [isOnline, phase]);

  // 60-second match timer
  useEffect(() => {
    if (phase !== 'playing') return;
    if (isOnline && (!online.canPlay || !online.isHost)) return;
    const interval = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          const onl = onlineRef.current;
          const pucks = pucksRef.current;
          const p1OnOwn = pucks.filter((p) => p.y > BARRIER_Y).length;
          const p2OnOwn = pucks.filter((p) => p.y < BARRIER_Y).length;
          const res: 1 | 2 | 'draw' = p1OnOwn < p2OnOwn ? 1 : p2OnOwn < p1OnOwn ? 2 : 'draw';
          setWinner(res);
          setPhase('ended');
          if (isOnline && onl.room) {
            onl.pushHostRealtimeState({
              statePayload: {
                pucks: pucks.flatMap((p) => [p.id, p.owner, Math.round(p.x), Math.round(p.y)]),
                t: 0,
              },
              p1Score: puckModeRef.current - p1OnOwn,
              p2Score: puckModeRef.current - p2OnOwn,
              status: 'finished',
              winnerUid: res === 1 ? onl.room.hostUid : res === 2 ? onl.room.guestUid : 'draw',
              force: true,
            });
          } else if (!finishedReportedRef.current) {
            finishedReportedRef.current = true;
            soundEngine.playVictory();
            onMatchFinish(
              res === 1 ? 'win' : res === 2 ? 'loss' : 'draw',
              Math.max(50, (puckModeRef.current - p1OnOwn) * 35),
              MATCH_SECONDS
            );
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isOnline, onMatchFinish, online.canPlay, online.isHost, phase]);

  // Physics + Canvas Render Loop
  useEffect(() => {
    let rafId = 0;

    const triggerClack = (speed: number) => {
      const now = performance.now();
      if (now - lastSoundRef.current > 45 && speed > 1.4) {
        lastSoundRef.current = now;
        soundEngine.playClack(Math.min(1.5, speed / 8));
      }
    };

    const stepPhysics = () => {
      const pucks = pucksRef.current;
      const grabbedIds = new Set<number>();
      pullsRef.current.forEach((pull) => grabbedIds.add(pull.puckId));

      const SUBSTEPS = 4;
      for (let sub = 0; sub < SUBSTEPS; sub++) {
        // Move non-grabbed pucks
        for (const p of pucks) {
          if (grabbedIds.has(p.id)) {
            p.vx = 0;
            p.vy = 0;
            continue;
          }
          p.x += p.vx / SUBSTEPS;
          p.y += p.vy / SUBSTEPS;

          // Board outer wall collisions
          const minX = WALL + PUCK_R;
          const maxX = BOARD_W - WALL - PUCK_R;
          const minY = WALL + PUCK_R;
          const maxY = BOARD_H - WALL - PUCK_R;

          if (p.x < minX) {
            p.x = minX;
            p.vx = Math.abs(p.vx) * 0.84;
            triggerClack(Math.abs(p.vx));
          } else if (p.x > maxX) {
            p.x = maxX;
            p.vx = -Math.abs(p.vx) * 0.84;
            triggerClack(Math.abs(p.vx));
          }

          if (p.y < minY) {
            p.y = minY;
            p.vy = Math.abs(p.vy) * 0.84;
            triggerClack(Math.abs(p.vy));
          } else if (p.y > maxY) {
            p.y = maxY;
            p.vy = -Math.abs(p.vy) * 0.84;
            triggerClack(Math.abs(p.vy));
          }

          // Center horizontal barrier collision with center opening
          const gateLeft = BOARD_W / 2 - GATE_HALF_W;
          const gateRight = BOARD_W / 2 + GATE_HALF_W;
          const barTop = BARRIER_Y - BARRIER_THICK / 2;
          const barBot = BARRIER_Y + BARRIER_THICK / 2;

          // Check collision with Left wall segment and Right wall segment as rounded capsules/boxes
          const segments: [number, number][] = [
            [WALL, gateLeft],
            [gateRight, BOARD_W - WALL],
          ];
          for (const [sx1, sx2] of segments) {
            const closestX = Math.max(sx1, Math.min(p.x, sx2));
            const closestY = Math.max(barTop, Math.min(p.y, barBot));
            const dx = p.x - closestX;
            const dy = p.y - closestY;
            const distSq = dx * dx + dy * dy;
            if (distSq < PUCK_R * PUCK_R) {
              const dist = Math.sqrt(distSq) || 0.001;
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = PUCK_R - dist;
              p.x += nx * overlap;
              p.y += ny * overlap;
              const vn = p.vx * nx + p.vy * ny;
              if (vn < 0) {
                p.vx -= 1.82 * vn * nx;
                p.vy -= 1.82 * vn * ny;
                triggerClack(Math.abs(vn));
              }
            }
          }
        }

        // Puck-to-Puck collisions
        for (let i = 0; i < pucks.length; i++) {
          for (let j = i + 1; j < pucks.length; j++) {
            const a = pucks[i];
            const b = pucks[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const minDist = PUCK_R * 2;
            const distSq = dx * dx + dy * dy;
            if (distSq < minDist * minDist) {
              const dist = Math.sqrt(distSq) || 0.001;
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = (minDist - dist) * 0.5;
              if (!grabbedIds.has(a.id)) {
                a.x -= nx * overlap;
                a.y -= ny * overlap;
              }
              if (!grabbedIds.has(b.id)) {
                b.x += nx * overlap;
                b.y += ny * overlap;
              }
              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const velAlongNormal = rvx * nx + rvy * ny;
              if (velAlongNormal < 0) {
                const impulse = -velAlongNormal * 0.92;
                if (!grabbedIds.has(a.id)) {
                  a.vx -= impulse * nx;
                  a.vy -= impulse * ny;
                }
                if (!grabbedIds.has(b.id)) {
                  b.vx += impulse * nx;
                  b.vy += impulse * ny;
                }
                triggerClack(Math.abs(velAlongNormal));
              }
            }
          }
        }
      }

      // Surface friction once per frame
      for (const p of pucks) {
        if (!grabbedIds.has(p.id)) {
          p.vx *= 0.982;
          p.vy *= 0.982;
          if (Math.hypot(p.vx, p.vy) < 0.08) {
            p.vx = 0;
            p.vy = 0;
          }
        }
      }

      // Check remaining counts & instant win
      const p1OnOwn = pucks.filter((p) => p.y > BARRIER_Y).length;
      const p2OnOwn = pucks.filter((p) => p.y < BARRIER_Y).length;
      setCounts((prev) =>
        prev.p1Remaining === p1OnOwn && prev.p2Remaining === p2OnOwn
          ? prev
          : { p1Remaining: p1OnOwn, p2Remaining: p2OnOwn }
      );

      if (p1OnOwn === 0 || p2OnOwn === 0) {
        const winPlayer: 1 | 2 = p1OnOwn === 0 ? 1 : 2;
        setWinner(winPlayer);
        setPhase('ended');
        const onl = onlineRef.current;
        if (isOnline && onl.room && onl.isHost) {
          onl.pushHostRealtimeState({
            statePayload: {
              pucks: pucks.flatMap((p) => [p.id, p.owner, Math.round(p.x), Math.round(p.y)]),
              t: timeLeftRef.current,
            },
            p1Score: puckModeRef.current - p1OnOwn,
            p2Score: puckModeRef.current - p2OnOwn,
            status: 'finished',
            winnerUid: winPlayer === 1 ? onl.room.hostUid : onl.room.guestUid,
            force: true,
          });
          return;
        }
        if (!finishedReportedRef.current) {
          finishedReportedRef.current = true;
          soundEngine.playVictory();
          const dur = Math.max(5, Math.round((Date.now() - startTimeRef.current) / 1000));
          onMatchFinish(winPlayer === 1 ? 'win' : 'loss', winPlayer === 1 ? 250 : 60, dur);
        }
      } else if (isOnline && onlineRef.current.room && onlineRef.current.isHost) {
        onlineRef.current.pushHostRealtimeState({
          statePayload: {
            pucks: pucks.flatMap((p) => [p.id, p.owner, Math.round(p.x), Math.round(p.y)]),
            t: timeLeftRef.current,
          },
          p1Score: puckModeRef.current - p1OnOwn,
          p2Score: puckModeRef.current - p2OnOwn,
          status: 'playing',
        });
      }
    };

    const drawBoard = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== BOARD_W * dpr || canvas.height !== BOARD_H * dpr) {
        canvas.width = BOARD_W * dpr;
        canvas.height = BOARD_H * dpr;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      // Outer Wooden Frame
      ctx.fillStyle = '#5C2E14';
      ctx.fillRect(0, 0, BOARD_W, BOARD_H);

      // Inner Wooden Surface
      const grad = ctx.createLinearGradient(0, 0, BOARD_W, BOARD_H);
      grad.addColorStop(0, '#E8B87D');
      grad.addColorStop(0.5, '#DCAA6C');
      grad.addColorStop(1, '#CE9858');
      ctx.fillStyle = grad;
      ctx.fillRect(WALL, WALL, BOARD_W - WALL * 2, BOARD_H - WALL * 2);

      // Subtle wood grain lines
      ctx.strokeStyle = 'rgba(120, 62, 18, 0.08)';
      ctx.lineWidth = 1;
      for (let x = WALL + 14; x < BOARD_W - WALL; x += 18) {
        ctx.beginPath();
        ctx.moveTo(x, WALL);
        ctx.lineTo(x, BOARD_H - WALL);
        ctx.stroke();
      }

      // Zone tint cues (Top = Red P2, Bottom = Blue P1)
      ctx.fillStyle = 'rgba(239, 68, 68, 0.06)';
      ctx.fillRect(WALL, WALL, BOARD_W - WALL * 2, BARRIER_Y - WALL);
      ctx.fillStyle = 'rgba(37, 99, 235, 0.06)';
      ctx.fillRect(WALL, BARRIER_Y, BOARD_W - WALL * 2, BOARD_H - WALL - BARRIER_Y);

      // Sling anchor rubber bands resting
      const topSlingY = WALL + 36;
      const botSlingY = BOARD_H - WALL - 36;

      // Active pulls draw rubber elastic sling cord + aim indicator
      const pullMapByPuck = new Map<number, ActivePull>();
      pullsRef.current.forEach((pull) => pullMapByPuck.set(pull.puckId, pull));

      // Center Barrier with Gate Opening
      const gateLeft = BOARD_W / 2 - GATE_HALF_W;
      const gateRight = BOARD_W / 2 + GATE_HALF_W;
      const barTop = BARRIER_Y - BARRIER_THICK / 2;

      ctx.fillStyle = '#3F1D0B';
      ctx.fillRect(WALL, barTop, gateLeft - WALL, BARRIER_THICK);
      ctx.fillRect(gateRight, barTop, BOARD_W - WALL - gateRight, BARRIER_THICK);

      // Gate highlight markers
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(gateLeft - 4, barTop - 1, 4, BARRIER_THICK + 2);
      ctx.fillRect(gateRight, barTop - 1, 4, BARRIER_THICK + 2);

      // Draw resting / stretched bands
      const drawBand = (anchorLeft: [number, number], anchorRight: [number, number], puck?: Puck) => {
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(anchorLeft[0], anchorLeft[1]);
        if (puck) {
          ctx.lineTo(puck.x, puck.y);
        }
        ctx.lineTo(anchorRight[0], anchorRight[1]);
        ctx.stroke();
      };

      let p1Pulled: Puck | undefined;
      let p2Pulled: Puck | undefined;
      pullsRef.current.forEach((pull) => {
        const pk = pucksRef.current.find((x) => x.id === pull.puckId);
        if (pk && pull.side === 1) p1Pulled = pk;
        if (pk && pull.side === 2) p2Pulled = pk;
      });

      drawBand([WALL + 10, topSlingY], [BOARD_W - WALL - 10, topSlingY], p2Pulled);
      drawBand([WALL + 10, botSlingY], [BOARD_W - WALL - 10, botSlingY], p1Pulled);

      // Aim trajectory dots for pulled pucks
      pullsRef.current.forEach((pull) => {
        const pk = pucksRef.current.find((x) => x.id === pull.puckId);
        if (!pk) return;
        const dx = pull.anchorX - pk.x;
        const dy = pull.anchorY - pk.y;
        const mag = Math.hypot(dx, dy);
        if (mag > 8) {
          ctx.strokeStyle = pull.side === 1 ? 'rgba(37,99,235,0.65)' : 'rgba(220,38,38,0.65)';
          ctx.setLineDash([5, 5]);
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(pk.x, pk.y);
          ctx.lineTo(pk.x + dx * 1.9, pk.y + dy * 1.9);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      });

      // Draw Pucks
      for (const p of pucksRef.current) {
        const isBlue = p.owner === 1;
        // Drop shadow
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.beginPath();
        ctx.arc(p.x + 1.5, p.y + 3, PUCK_R, 0, Math.PI * 2);
        ctx.fill();

        // Puck Body
        const pGrad = ctx.createRadialGradient(p.x - 5, p.y - 5, 2, p.x, p.y, PUCK_R);
        if (isBlue) {
          pGrad.addColorStop(0, '#60A5FA');
          pGrad.addColorStop(1, '#1D4ED8');
        } else {
          pGrad.addColorStop(0, '#FCA5A5');
          pGrad.addColorStop(1, '#DC2626');
        }
        ctx.fillStyle = pGrad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, PUCK_R, 0, Math.PI * 2);
        ctx.fill();

        // Rim & inner ring
        ctx.strokeStyle = isBlue ? '#BFDBFE' : '#FECACA';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(p.x, p.y, PUCK_R * 0.45, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.restore();
    };

    const tick = () => {
      const onl = onlineRef.current;
      if (phaseRef.current === 'playing' && (!isOnline || (onl.canPlay && onl.isHost))) {
        stepPhysics();
      }
      drawBoard();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isOnline, onMatchFinish]);

  const toBoardCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * BOARD_W,
      y: ((e.clientY - rect.top) / rect.height) * BOARD_H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phase !== 'playing') return;
    if (isOnline && !online.canPlay) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toBoardCoords(e);
    const side: 1 | 2 = pt.y >= BARRIER_Y ? 1 : 2;
    if (isOnline) {
      if (online.isHost && side !== 1) return;
      if (!online.isHost && side !== 2) return;
    }

    // Pick closest puck on that player's half within generous touch radius
    let best: Puck | null = null;
    let bestDist = 42;
    for (const p of pucksRef.current) {
      const onSameSide = side === 1 ? p.y > BARRIER_Y : p.y < BARRIER_Y;
      if (!onSameSide) continue;
      // Don't steal puck already grabbed by another pointer
      let alreadyGrabbed = false;
      pullsRef.current.forEach((ap) => {
        if (ap.puckId === p.id) alreadyGrabbed = true;
      });
      if (alreadyGrabbed) continue;
      const d = Math.hypot(p.x - pt.x, p.y - pt.y);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }

    if (!best) return;
    best.vx = 0;
    best.vy = 0;
    pullsRef.current.set(e.pointerId, {
      pointerId: e.pointerId,
      puckId: best.id,
      side,
      anchorX: best.x,
      anchorY: best.y,
      pullX: pt.x,
      pullY: pt.y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pull = pullsRef.current.get(e.pointerId);
    if (!pull || phase !== 'playing') return;
    const pt = toBoardCoords(e);
    const puck = pucksRef.current.find((p) => p.id === pull.puckId);
    if (!puck) return;

    // Clamp pull position strictly inside player's own half & max sling stretch
    const minX = WALL + PUCK_R;
    const maxX = BOARD_W - WALL - PUCK_R;
    const minY = pull.side === 1 ? BARRIER_Y + BARRIER_THICK / 2 + PUCK_R + 4 : WALL + PUCK_R;
    const maxY = pull.side === 1 ? BOARD_H - WALL - PUCK_R : BARRIER_Y - BARRIER_THICK / 2 - PUCK_R - 4;

    let dx = pt.x - pull.anchorX;
    let dy = pt.y - pull.anchorY;
    const maxStretch = 92;
    const dist = Math.hypot(dx, dy);
    if (dist > maxStretch) {
      dx = (dx / dist) * maxStretch;
      dy = (dy / dist) * maxStretch;
    }

    puck.x = Math.max(minX, Math.min(maxX, pull.anchorX + dx));
    puck.y = Math.max(minY, Math.min(maxY, pull.anchorY + dy));
    pull.pullX = puck.x;
    pull.pullY = puck.y;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pull = pullsRef.current.get(e.pointerId);
    if (!pull) return;
    pullsRef.current.delete(e.pointerId);

    const puck = pucksRef.current.find((p) => p.id === pull.puckId);
    if (!puck) return;
    const dx = pull.anchorX - puck.x;
    const dy = pull.anchorY - puck.y;
    const mag = Math.hypot(dx, dy);
    if (mag > 6) {
      const powerScale = 0.31;
      const vx = Math.max(-24, Math.min(24, dx * powerScale));
      const vy = Math.max(-24, Math.min(24, dy * powerScale));
      puck.vx = vx;
      puck.vy = vy;
      soundEngine.playThrow();
      if (isOnline && !online.isHost) {
        guestShotSeqRef.current += 1;
        online.pushGuestRealtimeState(
          { shot: { puckId: puck.id, vx: Math.round(vx * 100) / 100, vy: Math.round(vy * 100) / 100, seq: guestShotSeqRef.current } },
          true
        );
      }
    }
  };

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-slate-950 text-white select-none">
      {/* Top Bar */}
      <header className="px-3 py-2 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (isOnline) void online.forfeitMatch();
            onBack();
          }}
          className="min-h-[40px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{isOnline ? 'Exit' : 'Menu'}</span>
        </button>

        <div className="flex items-center gap-2">
          {isOnline ? (
            <span className="px-2.5 py-1 rounded-xl bg-sky-500/20 border border-sky-400/40 text-[11px] font-black text-sky-300">
              Online · {online.isHost ? 'Bottom Blue' : 'Top Red'}
            </span>
          ) : (
            <div className="flex items-center bg-slate-950 rounded-xl p-0.5 border border-slate-800">
              {([5, 10] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => resetMatch(m)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-extrabold ${
                    puckMode === m ? 'bg-amber-400 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  {m} Pucks
                </button>
              ))}
            </div>
          )}
          <span className="text-sm font-black tabular-nums text-amber-300 w-10 text-center">
            {timeLeft}s
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {!isOnline && onOpenFriends && (
            <button
              type="button"
              onClick={onOpenFriends}
              className="min-h-[40px] px-2.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs flex items-center gap-1"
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
                className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center"
                aria-label="Pause or Resume"
              >
                {phase === 'paused' ? <Play className="w-4 h-4 text-emerald-400" /> : <Pause className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => resetMatch(puckMode)}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center"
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

      {/* Score & Remaining Pucks Strip */}
      <div className="w-full px-3 sm:px-6 pt-1.5 flex items-center justify-between text-xs font-extrabold shrink-0">
        <div className="flex items-center gap-2 text-rose-400">
          <span className="w-3 h-3 rounded-full bg-rose-500 inline-block" />
          <span>P2 Top: {counts.p2Remaining} left</span>
        </div>
        <span className="text-slate-400">2P Simultaneous Sling</span>
        <div className="flex items-center gap-2 text-sky-400">
          <span>P1 Bot: {counts.p1Remaining} left</span>
          <span className="w-3 h-3 rounded-full bg-blue-500 inline-block" />
        </div>
      </div>

      {/* Full-Screen Canvas Arena */}
      <main className="game-stage p-1 sm:p-2 relative">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="fit-360-560 rounded-2xl shadow-2xl border-2 border-amber-700/60 touch-none"
        />

        {/* Countdown Overlay */}
        {phase === 'countdown' && (
          <div className="absolute inset-0 bg-black/55 backdrop-blur-[2px] flex flex-col items-center justify-center pointer-events-none">
            <span className="text-6xl font-black text-amber-300 drop-shadow-lg animate-bounce">
              {countdownText}
            </span>
            <p className="text-xs font-bold text-white/80 mt-2">
              Pull pucks back and sling through the center gate!
            </p>
          </div>
        )}

        {/* Pause Modal */}
        {phase === 'paused' && (
          <div className="absolute inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-slate-700 p-6 text-center space-y-4 shadow-2xl">
              <h2 className="text-xl font-black">Match Paused</h2>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setPhase('playing')}
                  className="min-h-[44px] rounded-xl bg-emerald-500 text-slate-950 font-black text-sm"
                >
                  Resume Match
                </button>
                <button
                  type="button"
                  onClick={() => resetMatch(puckMode)}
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

        {/* Winner Overlay */}
        {!isOnline && phase === 'ended' && (
          <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border-2 border-amber-400/60 p-6 text-center space-y-4 shadow-2xl">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
                <Trophy className="w-8 h-8 text-amber-300 animate-bounce" />
              </div>
              <h2 className="text-2xl font-black">
                {winner === 1 ? 'Player 1 Wins!' : winner === 2 ? 'Player 2 Wins!' : 'Draw Match!'}
              </h2>
              <p className="text-xs text-slate-400 tabular-nums">
                P1 side: {counts.p1Remaining} pucks · P2 side: {counts.p2Remaining} pucks
              </p>
              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => resetMatch(puckMode)}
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
