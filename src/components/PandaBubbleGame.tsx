import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronLeft,
  Grid3X3,
  Lightbulb,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import { soundEngine } from '../utils/sound';

interface PandaBubbleGameProps {
  unlockedLevel: number;
  bestScore: number;
  hintsAvailable: number;
  onBack: () => void;
  onUseHint: () => boolean;
  onRequestHintAd: () => void;
  onLevelComplete: (level: number, score: number, stars: number) => void;
  onGameOver: (score: number) => void;
}

const CANVAS_W = 360;
const CANVAS_H = 500;
const COLS = 9;
const MAX_ROWS = 12;
const BUBBLE_R = 18;
const ROW_H = 31.5;
const SHOOTER_X = CANVAS_W / 2;
const SHOOTER_Y = CANVAS_H - 46;
const SHOT_SPEED = 12;
const SUBSTEPS = 3;

type BubbleColor = '#EF4444' | '#3B82F6' | '#10B981' | '#F59E0B' | '#8B5CF6' | '#EC4899' | 'BOMB' | 'RAINBOW';
const NORMAL_COLORS: BubbleColor[] = ['#EF4444', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899'];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  life: number;
}

function getCellCenter(r: number, c: number): { x: number; y: number } {
  const offset = r % 2 === 1 ? BUBBLE_R : 0;
  return {
    x: 22 + c * (BUBBLE_R * 2) + offset,
    y: 26 + r * ROW_H,
  };
}

function getNeighbors(r: number, c: number): [number, number][] {
  const even = r % 2 === 0;
  const dirs = even
    ? [[-1, -1], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 0]]
    : [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0], [1, 1]];
  return dirs
    .map(([dr, dc]): [number, number] => [r + dr, c + dc])
    .filter(([nr, nc]) => nr >= 0 && nr < MAX_ROWS && nc >= 0 && nc < (nr % 2 === 1 ? COLS - 1 : COLS));
}

function findValidSnapCell(
  grid: (BubbleColor | null)[][],
  px: number,
  py: number
): { r: number; c: number } {
  let bestR = 0;
  let bestC = 0;
  let bestDist = Infinity;

  // Prefer empty slots anchored to top row or touching an existing bubble
  for (let r = 0; r < MAX_ROWS; r++) {
    const colLimit = r % 2 === 1 ? COLS - 1 : COLS;
    for (let c = 0; c < colLimit; c++) {
      if (grid[r][c] !== null) continue;
      const isAnchored = r === 0 || getNeighbors(r, c).some(([nr, nc]) => grid[nr][nc] !== null);
      if (!isAnchored) continue;

      const center = getCellCenter(r, c);
      const d = Math.hypot(px - center.x, py - center.y);
      if (d < bestDist) {
        bestDist = d;
        bestR = r;
        bestC = c;
      }
    }
  }

  // Fallback to any empty cell if board was emptied cleanly
  if (bestDist === Infinity) {
    for (let r = 0; r < MAX_ROWS; r++) {
      const colLimit = r % 2 === 1 ? COLS - 1 : COLS;
      for (let c = 0; c < colLimit; c++) {
        if (grid[r][c] !== null) continue;
        const center = getCellCenter(r, c);
        const d = Math.hypot(px - center.x, py - center.y);
        if (d < bestDist) {
          bestDist = d;
          bestR = r;
          bestC = c;
        }
      }
    }
  }

  return { r: bestR, c: bestC };
}

function createStageGrid(level: number): (BubbleColor | null)[][] {
  const grid: (BubbleColor | null)[][] = Array.from({ length: MAX_ROWS }, () =>
    Array<BubbleColor | null>(COLS).fill(null)
  );
  const colorCount = Math.min(NORMAL_COLORS.length, 3 + Math.floor((level - 1) / 4));
  const rows = Math.min(7, 4 + Math.floor((level - 1) / 5));

  for (let r = 0; r < rows; r++) {
    const colLimit = r % 2 === 1 ? COLS - 1 : COLS;
    for (let c = 0; c < colLimit; c++) {
      if (level % 3 === 2 && (c === 0 || c === colLimit - 1) && r % 2 === 1) continue;
      if (level % 4 === 0 && r > 1 && c === Math.floor(colLimit / 2)) continue;
      const colorIdx = (r * 2 + c + level * 2) % colorCount;
      grid[r][c] = NORMAL_COLORS[colorIdx];
    }
  }
  return grid;
}

export const PandaBubbleGame: React.FC<PandaBubbleGameProps> = ({
  unlockedLevel,
  bestScore,
  hintsAvailable,
  onBack,
  onUseHint,
  onRequestHintAd,
  onLevelComplete,
  onGameOver,
}) => {
  const [level, setLevel] = useState(unlockedLevel);
  const [score, setScore] = useState(0);
  const [shotsLeft, setShotsLeft] = useState(26 + Math.min(14, unlockedLevel));
  const [status, setStatus] = useState<'playing' | 'won' | 'lost'>('playing');
  const [paused, setPaused] = useState(false);
  const [showStageModal, setShowStageModal] = useState(false);
  const [currentBubble, setCurrentBubble] = useState<BubbleColor>('#EF4444');
  const [nextBubble, setNextBubble] = useState<BubbleColor>('#3B82F6');
  const [showGuideHint, setShowGuideHint] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gridRef = useRef<(BubbleColor | null)[][]>(createStageGrid(level));
  const aimAngleRef = useRef<number>(-Math.PI / 2);
  const projRef = useRef<{ x: number; y: number; vx: number; vy: number; color: BubbleColor } | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const floatTextsRef = useRef<FloatingText[]>([]);
  const scoreRef = useRef(0);
  const shotsRef = useRef(26);
  const statusRef = useRef<'playing' | 'won' | 'lost'>('playing');
  const pausedRef = useRef(false);
  const currentRef = useRef<BubbleColor>('#EF4444');
  const nextRef = useRef<BubbleColor>('#3B82F6');
  const guideHintRef = useRef(false);
  const pandaRecoilRef = useRef(0);

  pausedRef.current = paused;
  guideHintRef.current = showGuideHint;

  const pickBoardColor = useCallback((): BubbleColor => {
    const present = new Set<BubbleColor>();
    for (const row of gridRef.current) {
      for (const cell of row) {
        if (cell && cell !== 'BOMB' && cell !== 'RAINBOW') present.add(cell);
      }
    }
    const list = Array.from(present);
    if (list.length === 0) return NORMAL_COLORS[0];
    return list[Math.floor(Math.random() * list.length)];
  }, []);

  const initLevel = useCallback(
    (lvl: number) => {
      gridRef.current = createStageGrid(lvl);
      const totalShots = 25 + Math.min(15, lvl);
      shotsRef.current = totalShots;
      scoreRef.current = 0;
      statusRef.current = 'playing';
      projRef.current = null;
      particlesRef.current = [];
      floatTextsRef.current = [];
      pandaRecoilRef.current = 0;

      const c1 = pickBoardColor();
      const c2 = pickBoardColor();
      currentRef.current = c1;
      nextRef.current = c2;

      setShotsLeft(totalShots);
      setScore(0);
      setPaused(false);
      setStatus('playing');
      setCurrentBubble(c1);
      setNextBubble(c2);
      setShowGuideHint(false);
    },
    [pickBoardColor]
  );

  useEffect(() => {
    initLevel(level);
  }, [level, initLevel]);

  const spawnExplosion = (x: number, y: number, color: string) => {
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI * 2 * i) / 10 + Math.random() * 0.25;
      const spd = 1.6 + Math.random() * 2.8;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color,
        life: 26,
        maxLife: 26,
      });
    }
  };

  const handleSwapBubble = useCallback(() => {
    if (projRef.current || statusRef.current !== 'playing' || pausedRef.current) return;
    soundEngine.playTap();
    const tmp = currentRef.current;
    currentRef.current = nextRef.current;
    nextRef.current = tmp;
    setCurrentBubble(currentRef.current);
    setNextBubble(nextRef.current);
  }, []);

  const snapAndResolve = useCallback(
    (px: number, py: number, shotColor: BubbleColor) => {
      const grid = gridRef.current;
      const { r: bestR, c: bestC } = findValidSnapCell(grid, px, py);
      const landingPt = getCellCenter(bestR, bestC);
      let roundPts = 0;

      if (shotColor === 'BOMB') {
        spawnExplosion(landingPt.x, landingPt.y, '#F97316');
        let popped = 0;
        for (const [nr, nc] of [[bestR, bestC] as [number, number], ...getNeighbors(bestR, bestC)]) {
          if (grid[nr]?.[nc]) {
            const pCenter = getCellCenter(nr, nc);
            spawnExplosion(pCenter.x, pCenter.y, String(grid[nr][nc]));
            grid[nr][nc] = null;
            popped++;
          }
        }
        soundEngine.playPop(3);
        roundPts = popped * 50;
      } else {
        let resolvedColor: BubbleColor = shotColor;
        if (shotColor === 'RAINBOW') {
          const neighborColors = getNeighbors(bestR, bestC)
            .map(([nr, nc]) => grid[nr]?.[nc])
            .filter((c): c is BubbleColor => Boolean(c) && c !== 'BOMB' && c !== 'RAINBOW');
          resolvedColor = neighborColors[0] || pickBoardColor();
        }
        grid[bestR][bestC] = resolvedColor;

        const visited = new Set<string>([`${bestR},${bestC}`]);
        const cluster: [number, number][] = [[bestR, bestC]];
        let head = 0;
        while (head < cluster.length) {
          const [cr, cc] = cluster[head++];
          for (const [nr, nc] of getNeighbors(cr, cc)) {
            const k = `${nr},${nc}`;
            if (!visited.has(k) && grid[nr][nc] === resolvedColor) {
              visited.add(k);
              cluster.push([nr, nc]);
            }
          }
        }

        if (cluster.length >= 3) {
          soundEngine.playPop(cluster.length);
          for (const [cr, cc] of cluster) {
            const pt = getCellCenter(cr, cc);
            spawnExplosion(pt.x, pt.y, String(resolvedColor));
            grid[cr][cc] = null;
          }
          roundPts += cluster.length * 30;
        } else {
          soundEngine.playTap();
        }
      }

      // Drop unanchored islands not connected to ceiling row 0
      const connected = new Set<string>();
      const queue: [number, number][] = [];
      for (let c = 0; c < COLS; c++) {
        if (grid[0][c] !== null) {
          connected.add(`0,${c}`);
          queue.push([0, c]);
        }
      }
      let qh = 0;
      while (qh < queue.length) {
        const [cr, cc] = queue[qh++];
        for (const [nr, nc] of getNeighbors(cr, cc)) {
          const k = `${nr},${nc}`;
          if (!connected.has(k) && grid[nr][nc] !== null) {
            connected.add(k);
            queue.push([nr, nc]);
          }
        }
      }

      let dropped = 0;
      for (let r = 0; r < MAX_ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (grid[r][c] !== null && !connected.has(`${r},${c}`)) {
            const pt = getCellCenter(r, c);
            spawnExplosion(pt.x, pt.y, String(grid[r][c]));
            grid[r][c] = null;
            dropped++;
          }
        }
      }
      if (dropped > 0) {
        roundPts += dropped * 60;
      }

      if (roundPts > 0) {
        scoreRef.current += roundPts;
        floatTextsRef.current.push({
          x: landingPt.x,
          y: landingPt.y,
          text: dropped > 0 ? `+${roundPts} DROP!` : `+${roundPts}`,
          life: 36,
        });
      }
      setScore(scoreRef.current);

      const remaining = grid.flat().filter(Boolean).length;
      if (remaining === 0) {
        const bonus = shotsRef.current * 25;
        const finalScore = scoreRef.current + bonus;
        scoreRef.current = finalScore;
        setScore(finalScore);
        statusRef.current = 'won';
        setStatus('won');
        soundEngine.playVictory();
        const stars = shotsRef.current >= 10 ? 3 : shotsRef.current >= 4 ? 2 : 1;
        onLevelComplete(level, finalScore, stars);
        return;
      }

      const touchedBottom = grid[MAX_ROWS - 1].some(Boolean);
      if (touchedBottom || shotsRef.current <= 0) {
        statusRef.current = 'lost';
        setStatus('lost');
        soundEngine.playError();
        onGameOver(scoreRef.current);
        return;
      }

      const incomingNext: BubbleColor =
        shotsRef.current % 7 === 0
          ? Math.random() < 0.5
            ? 'BOMB'
            : 'RAINBOW'
          : pickBoardColor();
      currentRef.current = nextRef.current;
      nextRef.current = incomingNext;
      setCurrentBubble(currentRef.current);
      setNextBubble(nextRef.current);
    },
    [level, onGameOver, onLevelComplete, pickBoardColor]
  );

  // Main HiDPI 60fps Canvas Loop
  useEffect(() => {
    let raf = 0;

    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas) {
        raf = requestAnimationFrame(render);
        return;
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== CANVAS_W * dpr || canvas.height !== CANVAS_H * dpr) {
        canvas.width = CANVAS_W * dpr;
        canvas.height = CANVAS_H * dpr;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Sub-stepped projectile physics
      const proj = projRef.current;
      if (proj && statusRef.current === 'playing' && !pausedRef.current) {
        let hit = false;
        const grid = gridRef.current;
        for (let step = 0; step < SUBSTEPS; step++) {
          proj.x += proj.vx / SUBSTEPS;
          proj.y += proj.vy / SUBSTEPS;

          if (proj.x <= BUBBLE_R + 2) {
            proj.x = BUBBLE_R + 2;
            proj.vx = Math.abs(proj.vx);
          } else if (proj.x >= CANVAS_W - BUBBLE_R - 2) {
            proj.x = CANVAS_W - BUBBLE_R - 2;
            proj.vx = -Math.abs(proj.vx);
          }

          if (proj.y <= BUBBLE_R + 8) {
            hit = true;
            break;
          }

          outer: for (let r = 0; r < MAX_ROWS; r++) {
            const colLimit = r % 2 === 1 ? COLS - 1 : COLS;
            for (let c = 0; c < colLimit; c++) {
              if (!grid[r][c]) continue;
              const center = getCellCenter(r, c);
              if (Math.hypot(proj.x - center.x, proj.y - center.y) <= BUBBLE_R * 1.82) {
                hit = true;
                break outer;
              }
            }
          }
          if (hit) break;
        }

        if (hit) {
          const landed = { ...proj };
          projRef.current = null;
          snapAndResolve(landed.x, landed.y, landed.color);
        }
      }

      if (pandaRecoilRef.current > 0) pandaRecoilRef.current = Math.max(0, pandaRecoilRef.current - 0.6);

      // Update particles & floating score popups
      particlesRef.current = particlesRef.current.filter((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.08;
        p.life -= 1;
        return p.life > 0;
      });
      floatTextsRef.current = floatTextsRef.current.filter((f) => {
        f.y -= 0.7;
        f.life -= 1;
        return f.life > 0;
      });

      // Bamboo Twilight Sky Gradient
      const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      grad.addColorStop(0, '#091B1E');
      grad.addColorStop(0.6, '#0F292E');
      grad.addColorStop(1, '#14332C');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Subtle bamboo stalks in background
      ctx.fillStyle = 'rgba(52, 211, 153, 0.05)';
      [18, 56, 305, 342].forEach((bx) => {
        ctx.fillRect(bx, 0, 8, CANVAS_H);
      });

      // Danger horizon dashed line
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(0, CANVAS_H - 94);
      ctx.lineTo(CANVAS_W, CANVAS_H - 94);
      ctx.stroke();
      ctx.setLineDash([]);

      // Ray-cast reflected aim guide + target snap ring
      if (!projRef.current && statusRef.current === 'playing' && !pausedRef.current) {
        let rx = SHOOTER_X;
        let ry = SHOOTER_Y - 12;
        const stepLen = 5;
        let rvx = Math.cos(aimAngleRef.current) * stepLen;
        let rvy = Math.sin(aimAngleRef.current) * stepLen;
        const maxRaySteps = guideHintRef.current ? 150 : 62;
        const grid = gridRef.current;

        const points: { x: number; y: number }[] = [];
        let snapTarget: { r: number; c: number } | null = null;

        for (let s = 0; s < maxRaySteps; s++) {
          rx += rvx;
          ry += rvy;
          if (rx <= BUBBLE_R + 2) {
            rx = BUBBLE_R + 2;
            rvx = Math.abs(rvx);
          } else if (rx >= CANVAS_W - BUBBLE_R - 2) {
            rx = CANVAS_W - BUBBLE_R - 2;
            rvx = -Math.abs(rvx);
          }
          if (s % 3 === 0) points.push({ x: rx, y: ry });

          let hitCeilingOrBubble = ry <= BUBBLE_R + 8;
          if (!hitCeilingOrBubble) {
            outerRay: for (let r = 0; r < MAX_ROWS; r++) {
              const colLimit = r % 2 === 1 ? COLS - 1 : COLS;
              for (let c = 0; c < colLimit; c++) {
                if (!grid[r][c]) continue;
                const pt = getCellCenter(r, c);
                if (Math.hypot(rx - pt.x, ry - pt.y) <= BUBBLE_R * 1.82) {
                  hitCeilingOrBubble = true;
                  break outerRay;
                }
              }
            }
          }
          if (hitCeilingOrBubble) {
            snapTarget = findValidSnapCell(grid, rx, ry);
            break;
          }
        }

        ctx.fillStyle = guideHintRef.current ? 'rgba(103, 232, 249, 0.92)' : 'rgba(255, 255, 255, 0.5)';
        points.forEach((pt) => {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, guideHintRef.current ? 3 : 2.2, 0, Math.PI * 2);
          ctx.fill();
        });

        if (snapTarget && guideHintRef.current) {
          const targetPt = getCellCenter(snapTarget.r, snapTarget.c);
          ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(targetPt.x, targetPt.y, BUBBLE_R - 2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      const drawBubble = (x: number, y: number, color: BubbleColor, radius = BUBBLE_R - 1.5) => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        if (color === 'BOMB') {
          ctx.fillStyle = '#0F172A';
          ctx.fill();
          ctx.strokeStyle = '#F97316';
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.fillStyle = '#FB923C';
          ctx.font = 'bold 14px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('★', x, y + 1);
        } else if (color === 'RAINBOW') {
          const rg = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
          rg.addColorStop(0, '#EF4444');
          rg.addColorStop(0.45, '#F59E0B');
          rg.addColorStop(1, '#06B6D4');
          ctx.fillStyle = rg;
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.65)';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          const bg = ctx.createRadialGradient(x - 5, y - 5, 2, x, y, radius);
          bg.addColorStop(0, '#FFFFFF');
          bg.addColorStop(0.28, color);
          bg.addColorStop(1, color);
          ctx.fillStyle = bg;
          ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,0.22)';
          ctx.lineWidth = 1;
          ctx.stroke();
          // crisp specular highlight
          ctx.beginPath();
          ctx.arc(x - radius * 0.32, y - radius * 0.32, radius * 0.24, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255,255,255,0.5)';
          ctx.fill();
        }
        ctx.restore();
      };

      // Grid Bubbles
      const grid = gridRef.current;
      for (let r = 0; r < MAX_ROWS; r++) {
        const colLimit = r % 2 === 1 ? COLS - 1 : COLS;
        for (let c = 0; c < colLimit; c++) {
          const col = grid[r][c];
          if (!col) continue;
          const pt = getCellCenter(r, c);
          drawBubble(pt.x, pt.y, col);
        }
      }

      // Active Projectile
      if (projRef.current) {
        drawBubble(projRef.current.x, projRef.current.y, projRef.current.color);
      }

      // Particles
      for (const p of particlesRef.current) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Floating Score Callouts
      for (const ft of floatTextsRef.current) {
        ctx.globalAlpha = Math.min(1, ft.life / 18);
        ctx.font = '900 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDE047';
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;

      // Launcher Cannon Aim Barrel + Panda Mascot
      ctx.save();
      ctx.translate(SHOOTER_X, SHOOTER_Y - 12);
      ctx.rotate(aimAngleRef.current + Math.PI / 2);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.roundRect(-8, -32, 16, 28, 6);
      ctx.fill();
      ctx.restore();

      const recoil = pandaRecoilRef.current;
      ctx.save();
      ctx.translate(0, recoil);
      // Panda Ears
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(SHOOTER_X - 24, SHOOTER_Y + 4, 10, 0, Math.PI * 2);
      ctx.arc(SHOOTER_X + 24, SHOOTER_Y + 4, 10, 0, Math.PI * 2);
      ctx.fill();
      // Panda Face
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(SHOOTER_X, SHOOTER_Y + 14, 24, 0, Math.PI * 2);
      ctx.fill();
      // Eye Patches
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.ellipse(SHOOTER_X - 9, SHOOTER_Y + 10, 6, 4.5, -0.3, 0, Math.PI * 2);
      ctx.ellipse(SHOOTER_X + 9, SHOOTER_Y + 10, 6, 4.5, 0.3, 0, Math.PI * 2);
      ctx.fill();
      // Sparkle Eyes
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(SHOOTER_X - 9, SHOOTER_Y + 9.5, 2.2, 0, Math.PI * 2);
      ctx.arc(SHOOTER_X + 9, SHOOTER_Y + 9.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (!projRef.current && statusRef.current === 'playing') {
        drawBubble(SHOOTER_X, SHOOTER_Y - 12 + recoil, currentRef.current);
      }

      // Next Bubble Dock (bottom-left — clickable on canvas to swap!)
      ctx.fillStyle = '#94A3B8';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SWAP', 48, SHOOTER_Y - 14);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(48, SHOOTER_Y + 11, 20, 0, Math.PI * 2);
      ctx.stroke();
      drawBubble(48, SHOOTER_Y + 11, nextRef.current, 14);

      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [snapAndResolve]);

  const getCanvasPoint = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((clientY - rect.top) / rect.height) * CANVAS_H,
    };
  };

  const updateAimFromPointer = (clientX: number, clientY: number) => {
    const pt = getCanvasPoint(clientX, clientY);
    if (!pt) return;
    // Ignore updating aim angle if tapping directly on the Swap dock
    if (Math.hypot(pt.x - 48, pt.y - (SHOOTER_Y + 11)) <= 26) return;

    let angle = Math.atan2(pt.y - (SHOOTER_Y - 12), pt.x - SHOOTER_X);
    if (angle > -0.18) angle = -0.18;
    if (angle < -Math.PI + 0.18) angle = -Math.PI + 0.18;
    aimAngleRef.current = angle;
  };

  const handleCanvasRelease = (clientX: number, clientY: number) => {
    if (pausedRef.current || statusRef.current !== 'playing') return;
    const pt = getCanvasPoint(clientX, clientY);
    if (pt && Math.hypot(pt.x - 48, pt.y - (SHOOTER_Y + 11)) <= 28) {
      handleSwapBubble();
      return;
    }
    updateAimFromPointer(clientX, clientY);
    if (projRef.current || shotsRef.current <= 0) return;
    shotsRef.current -= 1;
    setShotsLeft(shotsRef.current);
    pandaRecoilRef.current = 5;
    projRef.current = {
      x: SHOOTER_X,
      y: SHOOTER_Y - 12,
      vx: Math.cos(aimAngleRef.current) * SHOT_SPEED,
      vy: Math.sin(aimAngleRef.current) * SHOT_SPEED,
      color: currentRef.current,
    };
    soundEngine.playArrowSlide();
  };

  const handleUsePowerHint = () => {
    if (status !== 'playing' || paused) return;
    if (hintsAvailable <= 0) {
      onRequestHintAd();
      return;
    }
    if (onUseHint()) {
      soundEngine.playTap();
      setShowGuideHint(true);
    }
  };

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-[#081619] text-white select-none">
      <header className="sticky top-0 z-30 bg-[#0D2125]/95 backdrop-blur-md border-b border-emerald-500/20 px-3 sm:px-5 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/15"
            aria-label="Back to Home"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-sm sm:text-base font-extrabold leading-tight">Panda: Bubble Shooter</h1>
            <p className="text-[11px] text-emerald-300/75">
              Stage {level} · Best {Math.max(bestScore, score)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowStageModal(true)}
            className="min-h-[36px] px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-xs font-bold text-emerald-300 flex items-center gap-1.5"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>Stages</span>
          </button>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/15"
            aria-label={paused ? 'Resume' : 'Pause'}
          >
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => initLevel(level)}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/15"
            aria-label="Restart Stage"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 w-full px-3 sm:px-6 py-2 flex flex-col items-center justify-between gap-2">
        <div className="w-full grid grid-cols-3 gap-2 text-center shrink-0">
          <div className="rounded-xl bg-[#0F272C] border border-emerald-500/20 py-1">
            <p className="text-[10px] text-emerald-200/60">Score</p>
            <p className="text-base font-black tabular-nums">{score}</p>
          </div>
          <div className="rounded-xl bg-[#0F272C] border border-emerald-500/20 py-1">
            <p className="text-[10px] text-emerald-200/60">Shots Left</p>
            <p className="text-base font-black tabular-nums text-cyan-300">{shotsLeft}</p>
          </div>
          <div className="rounded-xl bg-[#0F272C] border border-emerald-500/20 py-1">
            <p className="text-[10px] text-emerald-200/60">Loaded</p>
            <p className="text-xs font-extrabold pt-0.5 text-amber-300">
              {currentBubble === 'BOMB' ? 'Bomb ★' : currentBubble === 'RAINBOW' ? 'Rainbow' : 'Normal'}
            </p>
          </div>
        </div>

        <div className="game-stage">
          <div className="relative fit-360-500 rounded-2xl overflow-hidden border-2 border-emerald-500/30 shadow-2xl">
            <canvas
              ref={canvasRef}
              onPointerMove={(e) => updateAimFromPointer(e.clientX, e.clientY)}
              onPointerDown={(e) => updateAimFromPointer(e.clientX, e.clientY)}
              onPointerUp={(e) => handleCanvasRelease(e.clientX, e.clientY)}
              className="w-full h-full block cursor-crosshair touch-none"
            />

            {paused && (
              <div className="absolute inset-0 bg-[#051113]/85 backdrop-blur-xs flex flex-col items-center justify-center gap-3 z-20">
                <p className="text-xl font-black">Game Paused</p>
                <button
                  type="button"
                  onClick={() => setPaused(false)}
                  className="px-7 min-h-[44px] rounded-xl bg-emerald-400 text-slate-950 font-black text-sm"
                >
                  Resume
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="w-full max-w-2xl flex items-center justify-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleSwapBubble}
            disabled={status !== 'playing' || paused}
            className="min-h-[44px] px-4 rounded-xl bg-[#112A2F] hover:bg-[#183940] disabled:opacity-40 border border-emerald-400/25 text-xs font-bold flex items-center gap-1.5"
          >
            <ArrowLeftRight className="w-4 h-4 text-emerald-300" />
            <span>Swap ({nextBubble === 'BOMB' ? 'Bomb' : nextBubble === 'RAINBOW' ? 'Wild' : 'Next'})</span>
          </button>

          <button
            type="button"
            onClick={handleUsePowerHint}
            disabled={status !== 'playing' || showGuideHint || paused}
            className="min-h-[44px] px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow"
          >
            <Lightbulb className="w-4 h-4" />
            <span>Bounce Guide ({hintsAvailable})</span>
          </button>
        </div>

        <p className="text-[11px] text-emerald-200/60 flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span>Drag & release to shoot · Match 3+ or drop hanging clusters</span>
        </p>
      </main>

      {/* Stage Selector Modal (Stages 1–20) */}
      {showStageModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#0C2125] border border-emerald-500/30 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-emerald-200">Select Panda Stage (1–20)</h2>
              <button
                type="button"
                onClick={() => setShowStageModal(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2 max-h-[60vh] overflow-y-auto pr-1">
              {Array.from({ length: 20 }, (_, i) => i + 1).map((lvlNum) => {
                const isUnlocked = lvlNum <= unlockedLevel;
                const active = lvlNum === level;
                return (
                  <button
                    key={lvlNum}
                    type="button"
                    disabled={!isUnlocked}
                    onClick={() => {
                      soundEngine.playTap();
                      setLevel(lvlNum);
                      setShowStageModal(false);
                    }}
                    className={`rounded-2xl py-3 border flex items-center justify-center font-black text-sm ${
                      active
                        ? 'bg-emerald-400 text-slate-950 border-emerald-200'
                        : isUnlocked
                          ? 'bg-[#123036] hover:bg-[#194047] border-emerald-500/25 text-white'
                          : 'bg-black/30 border-white/5 text-white/30'
                    }`}
                  >
                    {isUnlocked ? lvlNum : <Lock className="w-4 h-4" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {status !== 'playing' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#0D2227] border border-emerald-400/35 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 flex items-center justify-center animate-pop">
              <Trophy className={`w-8 h-8 ${status === 'won' ? 'text-emerald-400' : 'text-rose-400'}`} />
            </div>
            <h2 className="text-2xl font-black">
              {status === 'won' ? `Stage ${level} Cleared!` : 'Out of Shots!'}
            </h2>
            <p className="text-sm text-emerald-100/80 tabular-nums">Score: {score}</p>
            {status === 'won' && (
              <div className="flex justify-center gap-2">
                {[1, 2, 3].map((s) => (
                  <Star
                    key={s}
                    className={`w-7 h-7 ${
                      s <= (shotsLeft >= 10 ? 3 : shotsLeft >= 4 ? 2 : 1)
                        ? 'text-amber-400 fill-amber-400'
                        : 'text-white/20'
                    }`}
                  />
                ))}
              </div>
            )}
            <div className="space-y-2">
              {status === 'won' && level < 20 && (
                <button
                  type="button"
                  onClick={() => setLevel((l) => l + 1)}
                  className="w-full min-h-[48px] rounded-2xl bg-emerald-400 text-slate-950 font-black text-sm"
                >
                  Next Stage ({level + 1})
                </button>
              )}
              <button
                type="button"
                onClick={() => initLevel(level)}
                className="w-full min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-sm"
              >
                Play Stage Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
