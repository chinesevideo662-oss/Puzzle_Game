import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, RotateCcw, Sparkles, Trophy, Undo2 } from 'lucide-react';
import { soundEngine } from '../utils/sound';

interface FruitMergeGameProps {
  bestScore: number;
  onBack: () => void;
  onScoreUpdate: (score: number, isGameOver: boolean) => void;
}

interface FruitSpec {
  level: number;
  name: string;
  r: number;
  color: string;
  rim: string;
  score: number;
}

const FRUITS: FruitSpec[] = [
  { level: 0, name: 'Blueberry', r: 12, color: '#3B82F6', rim: '#1D4ED8', score: 2 },
  { level: 1, name: 'Strawberry', r: 16, color: '#EF4444', rim: '#B91C1C', score: 5 },
  { level: 2, name: 'Raspberry', r: 20, color: '#EC4899', rim: '#BE185D', score: 11 },
  { level: 3, name: 'Peach', r: 25, color: '#FB923C', rim: '#EA580C', score: 18 },
  { level: 4, name: 'Lemon', r: 30, color: '#FACC15', rim: '#CA8A04', score: 28 },
  { level: 5, name: 'Apple', r: 36, color: '#DC2626', rim: '#991B1B', score: 40 },
  { level: 6, name: 'Pear', r: 42, color: '#84CC16', rim: '#4D7C0F', score: 56 },
  { level: 7, name: 'Melon', r: 49, color: '#F59E0B', rim: '#B45309', score: 75 },
  { level: 8, name: 'Pineapple', r: 56, color: '#EAB308', rim: '#A16207', score: 100 },
  { level: 9, name: 'Watermelon', r: 64, color: '#16A34A', rim: '#14532D', score: 150 },
];

interface FruitBody {
  id: number;
  level: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
}

const W = 330;
const H = 430;
const DANGER_Y = 66;
const DROP_Y = 34;

function randomDropLevel(): number {
  return Math.floor(Math.random() * 4);
}

export const FruitMergeGame: React.FC<FruitMergeGameProps> = ({
  bestScore,
  onBack,
  onScoreUpdate,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(bestScore);
  const [queue, setQueue] = useState<number[]>(() => [
    randomDropLevel(),
    randomDropLevel(),
    randomDropLevel(),
  ]);
  const [aimX, setAimX] = useState(W / 2);
  const [gameOver, setGameOver] = useState(false);
  const [popCharges, setPopCharges] = useState(2);

  const bodiesRef = useRef<FruitBody[]>([]);
  const historyRef = useRef<{ bodies: FruitBody[]; score: number }[]>([]);
  const nextIdRef = useRef(1);
  const scoreRef = useRef(0);
  const dropCooldownRef = useRef(0);
  const queueRef = useRef(queue);
  const aimXRef = useRef(aimX);
  const gameOverRef = useRef(gameOver);

  queueRef.current = queue;
  aimXRef.current = aimX;
  gameOverRef.current = gameOver;

  const resetGame = useCallback(() => {
    bodiesRef.current = [];
    historyRef.current = [];
    scoreRef.current = 0;
    dropCooldownRef.current = 0;
    setScore(0);
    setPopCharges(2);
    setGameOver(false);
    setQueue([randomDropLevel(), randomDropLevel(), randomDropLevel()]);
  }, []);

  const handleDropAt = useCallback(
    (xPos: number) => {
      if (gameOverRef.current || dropCooldownRef.current > 0) return;
      const lvl = queueRef.current[0];
      const spec = FRUITS[lvl];
      const clampedX = Math.max(spec.r + 8, Math.min(W - spec.r - 8, xPos));

      historyRef.current.push({
        bodies: bodiesRef.current.map((b) => ({ ...b })),
        score: scoreRef.current,
      });
      if (historyRef.current.length > 10) historyRef.current.shift();

      bodiesRef.current.push({
        id: nextIdRef.current++,
        level: lvl,
        x: clampedX,
        y: DROP_Y,
        vx: (Math.random() - 0.5) * 0.4,
        vy: 1.5,
        age: 0,
      });

      dropCooldownRef.current = 20;
      setQueue((q) => [...q.slice(1), randomDropLevel()]);
      soundEngine.playTap();
    },
    []
  );

  const handleUndo = () => {
    const snap = historyRef.current.pop();
    if (!snap || gameOver) return;
    bodiesRef.current = snap.bodies;
    scoreRef.current = snap.score;
    setScore(snap.score);
    soundEngine.playTap();
  };

  const handleMagicPop = () => {
    if (popCharges <= 0 || bodiesRef.current.length === 0 || gameOver) return;
    // Remove smallest fruit on board cleanly
    let smallestIdx = 0;
    for (let i = 1; i < bodiesRef.current.length; i++) {
      if (bodiesRef.current[i].level < bodiesRef.current[smallestIdx].level) {
        smallestIdx = i;
      }
    }
    bodiesRef.current.splice(smallestIdx, 1);
    setPopCharges((c) => c - 1);
    soundEngine.playPop(2);
  };

  useEffect(() => {
    let raf = 0;

    const step = () => {
      if (dropCooldownRef.current > 0) dropCooldownRef.current--;
      const bodies = bodiesRef.current;

      const SUB = 4;
      for (let sub = 0; sub < SUB; sub++) {
        for (const b of bodies) {
          b.vy += 0.34 / SUB;
          b.x += b.vx / SUB;
          b.y += b.vy / SUB;
          if (sub === 0) b.age++;

          const r = FRUITS[b.level].r;
          if (b.x < r + 4) {
            b.x = r + 4;
            b.vx = Math.abs(b.vx) * 0.45;
          } else if (b.x > W - r - 4) {
            b.x = W - r - 4;
            b.vx = -Math.abs(b.vx) * 0.45;
          }
          if (b.y > H - r - 4) {
            b.y = H - r - 4;
            b.vy = -Math.abs(b.vy) * 0.28;
            b.vx *= 0.92;
          }
        }

        // Collisions & Merging
        const mergedIds = new Set<number>();
        const spawns: FruitBody[] = [];

        for (let i = 0; i < bodies.length; i++) {
          const a = bodies[i];
          if (mergedIds.has(a.id)) continue;
          for (let j = i + 1; j < bodies.length; j++) {
            const b = bodies[j];
            if (mergedIds.has(b.id)) continue;
            const ra = FRUITS[a.level].r;
            const rb = FRUITS[b.level].r;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const minD = ra + rb;
            const dSq = dx * dx + dy * dy;
            if (dSq < minD * minD) {
              if (a.level === b.level && a.level < FRUITS.length - 1) {
                mergedIds.add(a.id);
                mergedIds.add(b.id);
                const nextLvl = a.level + 1;
                spawns.push({
                  id: nextIdRef.current++,
                  level: nextLvl,
                  x: (a.x + b.x) / 2,
                  y: (a.y + b.y) / 2,
                  vx: 0,
                  vy: -1.4,
                  age: 0,
                });
                const pts = FRUITS[nextLvl].score;
                scoreRef.current += pts;
                setScore(scoreRef.current);
                setHighScore((h) => {
                  const nh = Math.max(h, scoreRef.current);
                  return nh;
                });
                onScoreUpdate(scoreRef.current, false);
                soundEngine.playPop(nextLvl + 1);
                break;
              } else {
                const d = Math.sqrt(dSq) || 0.001;
                const nx = dx / d;
                const ny = dy / d;
                const overlap = (minD - d) * 0.5;
                a.x -= nx * overlap;
                a.y -= ny * overlap;
                b.x += nx * overlap;
                b.y += ny * overlap;

                const rvx = b.vx - a.vx;
                const rvy = b.vy - a.vy;
                const vn = rvx * nx + rvy * ny;
                if (vn < 0) {
                  const jImp = -0.6 * vn;
                  a.vx -= jImp * nx;
                  a.vy -= jImp * ny;
                  b.vx += jImp * nx;
                  b.vy += jImp * ny;
                }
              }
            }
          }
        }

        if (mergedIds.size > 0) {
          bodiesRef.current = bodies.filter((b) => !mergedIds.has(b.id)).concat(spawns);
        }
      }

      // Danger line overflow check (fruits settled above DANGER_Y for > 95 frames)
      for (const b of bodiesRef.current) {
        const r = FRUITS[b.level].r;
        if (b.age > 95 && b.y - r < DANGER_Y && Math.hypot(b.vx, b.vy) < 0.7) {
          gameOverRef.current = true;
          setGameOver(true);
          onScoreUpdate(scoreRef.current, true);
          soundEngine.playError();
          break;
        }
      }
    };

    const drawFruit = (ctx: CanvasRenderingContext2D, x: number, y: number, lvl: number) => {
      const f = FRUITS[lvl];
      ctx.fillStyle = f.color;
      ctx.strokeStyle = f.rim;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, f.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cute kawaii eyes & smile
      const eyeOff = f.r * 0.28;
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(x - eyeOff, y - f.r * 0.08, Math.max(1.5, f.r * 0.09), 0, Math.PI * 2);
      ctx.arc(x + eyeOff, y - f.r * 0.08, Math.max(1.5, f.r * 0.09), 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = Math.max(1.2, f.r * 0.06);
      ctx.beginPath();
      ctx.arc(x, y + f.r * 0.06, f.r * 0.16, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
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

      // Warm Checkered Tan Backdrop matching WA0115
      const tile = 22;
      for (let r = 0; r < H / tile + 1; r++) {
        for (let c = 0; c < W / tile + 1; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#FCE9C2' : '#F6DDA9';
          ctx.fillRect(c * tile, r * tile, tile, tile);
        }
      }

      // Dashed Red Top Limit Line
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(0, DANGER_Y);
      ctx.lineTo(W, DANGER_Y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Aim Drop Guide Line + Preview Fruit
      if (!gameOverRef.current) {
        const curLvl = queueRef.current[0];
        const spec = FRUITS[curLvl];
        const ax = Math.max(spec.r + 8, Math.min(W - spec.r - 8, aimXRef.current));
        ctx.strokeStyle = 'rgba(30, 41, 59, 0.35)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(ax, DROP_Y + spec.r);
        ctx.lineTo(ax, H - 8);
        ctx.stroke();
        ctx.setLineDash([]);
        drawFruit(ctx, ax, DROP_Y, curLvl);
      }

      for (const b of bodiesRef.current) {
        drawFruit(ctx, b.x, b.y, b.level);
      }

      ctx.restore();
    };

    const tick = () => {
      if (!gameOverRef.current) step();
      draw();
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [onScoreUpdate]);

  const getLocalX = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return ((e.clientX - r.left) / r.width) * W;
  };

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-[#B8DFCE] text-slate-900 select-none">
      {/* Top Bar matching WA0115 */}
      <header className="px-3 sm:px-6 py-2 flex items-center justify-between gap-2 w-full shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full bg-white shadow flex items-center justify-center"
          aria-label="Back"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2">
          <div className="px-3 py-1 rounded-2xl bg-slate-800 text-white text-center min-w-[78px]">
            <p className="text-[9px] font-bold uppercase text-slate-300">Score</p>
            <p className="text-sm font-black tabular-nums">{score}</p>
          </div>
          <div className="px-3 py-1 rounded-2xl bg-slate-800 text-white text-center min-w-[78px]">
            <p className="text-[9px] font-bold uppercase text-amber-300">Best</p>
            <p className="text-sm font-black tabular-nums">{highScore}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={resetGame}
          className="w-10 h-10 rounded-full bg-white shadow flex items-center justify-center"
          aria-label="Restart"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </header>

      {/* Powerups & Next Queue */}
      <div className="w-full px-3 sm:px-6 pb-1 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={popCharges <= 0}
            onClick={handleMagicPop}
            className="h-9 px-3 rounded-xl bg-fuchsia-500 disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1 shadow"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Pop ({popCharges})</span>
          </button>
          <button
            type="button"
            onClick={handleUndo}
            className="h-9 px-3 rounded-xl bg-rose-500 text-white font-bold text-xs flex items-center gap-1 shadow"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
        </div>

        <div className="px-3 py-1 rounded-xl bg-white/80 border border-emerald-700/20 flex items-center gap-2 text-xs font-extrabold">
          <span>Next:</span>
          {queue.slice(1, 3).map((lvl, idx) => (
            <span
              key={idx}
              className="w-4 h-4 rounded-full border border-black/25 inline-block"
              style={{ backgroundColor: FRUITS[lvl].color }}
              title={FRUITS[lvl].name}
            />
          ))}
        </div>
      </div>

      {/* Full-Screen Physics Drop Canvas */}
      <main className="flex-1 min-h-0 flex flex-col items-center justify-between px-2 sm:px-6 pb-2 relative">
        <div className="game-stage">
          <canvas
            ref={canvasRef}
            onPointerMove={(e) => setAimX(getLocalX(e))}
            onPointerDown={(e) => setAimX(getLocalX(e))}
            onPointerUp={(e) => handleDropAt(getLocalX(e))}
            className="fit-330-430 rounded-2xl border-4 border-[#588157] shadow-2xl touch-none cursor-crosshair"
          />
        </div>

        {/* Bottom Fruit Evolution Chart */}
        <div className="w-full max-w-2xl mt-1.5 px-3 py-1.5 rounded-xl bg-white/75 flex items-center justify-between shrink-0">
          {FRUITS.map((f) => (
            <div
              key={f.level}
              className="rounded-full border border-black/25"
              style={{
                width: 10 + f.level * 1.6,
                height: 10 + f.level * 1.6,
                backgroundColor: f.color,
              }}
              title={f.name}
            />
          ))}
        </div>

        {gameOver && (
          <div className="absolute inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-3xl bg-white p-6 text-center space-y-4 shadow-2xl">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 flex items-center justify-center">
                <Trophy className="w-8 h-8 text-amber-500" />
              </div>
              <h2 className="text-2xl font-black text-slate-900">Box Overflow!</h2>
              <p className="text-sm font-bold text-slate-600 tabular-nums">
                Score: {score} · Best: {highScore}
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={resetGame}
                  className="min-h-[44px] rounded-xl bg-emerald-500 text-white font-black text-sm"
                >
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="min-h-[44px] rounded-xl bg-slate-200 text-slate-800 font-bold text-sm"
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
