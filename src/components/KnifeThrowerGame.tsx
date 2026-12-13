import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, RotateCcw, Trophy } from 'lucide-react';
import { soundEngine } from '../utils/sound';

interface KnifeThrowerGameProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const W = 320;
const H = 480;
const CX = W / 2;
const CY = 155;
const DISC_R = 64;

export const KnifeThrowerGame: React.FC<KnifeThrowerGameProps> = ({ onBack, onMatchFinish }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stage, setStage] = useState(1);
  const [score, setScore] = useState(0);
  const [dartsLeft, setDartsLeft] = useState(6);
  const [gameOver, setGameOver] = useState(false);

  const angleRef = useRef(0);
  const stuckAnglesRef = useRef<number[]>([0, Math.PI]);
  const flyingRef = useRef<{ active: boolean; y: number }>({ active: false, y: H - 75 });
  const stageRef = useRef(1);
  const dartsLeftRef = useRef(6);
  const scoreRef = useRef(0);
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);

  const setupStage = useCallback((st: number) => {
    stageRef.current = st;
    setStage(st);
    const total = Math.min(11, 5 + st);
    dartsLeftRef.current = total;
    setDartsLeft(total);
    // Pre-placed obstacle pins
    const initial: number[] = [];
    const preCount = Math.min(4, Math.floor(st / 2) + 1);
    for (let i = 0; i < preCount; i++) {
      initial.push((i * Math.PI * 2) / preCount);
    }
    stuckAnglesRef.current = initial;
    flyingRef.current = { active: false, y: H - 75 };
  }, []);

  const resetGame = useCallback(() => {
    scoreRef.current = 0;
    setScore(0);
    setGameOver(false);
    reportedRef.current = false;
    startMsRef.current = Date.now();
    setupStage(1);
  }, [setupStage]);

  useEffect(() => {
    setupStage(1);
  }, [setupStage]);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      if (!gameOver) {
        const speed = 0.032 + stageRef.current * 0.006;
        const dir = stageRef.current % 3 === 0 ? -1 : 1;
        angleRef.current = (angleRef.current + speed * dir) % (Math.PI * 2);

        if (flyingRef.current.active) {
          flyingRef.current.y -= 18;
          if (flyingRef.current.y <= CY + DISC_R) {
            flyingRef.current.active = false;
            const hitAngle = (Math.PI / 2 - angleRef.current + Math.PI * 4) % (Math.PI * 2);

            const collides = stuckAnglesRef.current.some((a) => {
              const diff = Math.abs(((a - hitAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
              return diff < 0.25;
            });

            if (collides) {
              soundEngine.playError();
              setGameOver(true);
              if (!reportedRef.current) {
                reportedRef.current = true;
                const dur = Math.max(5, Math.round((Date.now() - startMsRef.current) / 1000));
                onMatchFinish(scoreRef.current >= 80 ? 'win' : 'loss', scoreRef.current, dur);
              }
            } else {
              stuckAnglesRef.current.push(hitAngle);
              soundEngine.playThrow();
              scoreRef.current += 15;
              setScore(scoreRef.current);
              dartsLeftRef.current -= 1;
              setDartsLeft(dartsLeftRef.current);
              if (dartsLeftRef.current <= 0) {
                soundEngine.playVictory();
                scoreRef.current += 40;
                setScore(scoreRef.current);
                window.setTimeout(() => setupStage(stageRef.current + 1), 350);
              }
            }
          }
        }
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(0, 0, W, H);

          // Stuck darts rotating with disc
          for (const a of stuckAnglesRef.current) {
            const worldA = a + angleRef.current;
            const x1 = CX + Math.cos(worldA) * DISC_R;
            const y1 = CY + Math.sin(worldA) * DISC_R;
            const x2 = CX + Math.cos(worldA) * (DISC_R + 40);
            const y2 = CY + Math.sin(worldA) * (DISC_R + 40);
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.fillStyle = '#FACC15';
            ctx.beginPath();
            ctx.arc(x2, y2, 5, 0, Math.PI * 2);
            ctx.fill();
          }

          // Wooden/Neon Target Disc
          ctx.fillStyle = '#92400E';
          ctx.beginPath();
          ctx.arc(CX, CY, DISC_R, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FDE68A';
          ctx.lineWidth = 5;
          ctx.stroke();
          ctx.strokeStyle = '#B45309';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(CX, CY, DISC_R * 0.65, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 20px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`LV ${stageRef.current}`, CX, CY);

          // Flying or Ready Dart
          const dy = flyingRef.current.active ? flyingRef.current.y : H - 75;
          ctx.fillStyle = '#22D3EE';
          ctx.beginPath();
          ctx.moveTo(CX, dy - 26);
          ctx.lineTo(CX - 7, dy + 16);
          ctx.lineTo(CX + 7, dy + 16);
          ctx.closePath();
          ctx.fill();
        }
      }

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [gameOver, onMatchFinish, setupStage]);

  const throwDart = () => {
    if (gameOver || flyingRef.current.active || dartsLeftRef.current <= 0) return;
    flyingRef.current = { active: true, y: H - 75 };
  };

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden bg-gradient-to-b from-[#1E293B] via-[#0F172A] to-[#020617] text-white select-none">
      <header className="shrink-0 px-3 pt-2.5 pb-2 flex items-center justify-between gap-2 border-b border-white/10 bg-black/30">
        <button
          type="button"
          onClick={onBack}
          className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-1.5 text-xs font-bold"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <div className="text-center">
          <p className="text-sm font-black">Target Thrower</p>
          <p className="text-[11px] text-amber-300 font-bold">
            Stage {stage} · Score {score}
          </p>
        </div>

        <button
          type="button"
          onClick={resetGame}
          className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
          aria-label="Restart"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </header>

      <div className="shrink-0 px-4 py-1.5 flex items-center justify-between text-xs font-black max-w-sm mx-auto w-full">
        <span className="text-cyan-300">Darts Left: {dartsLeft}</span>
        <span className="text-white/70 text-[11px]">Tap anywhere to throw!</span>
      </div>

      <main className="flex-1 min-h-0 flex items-center justify-center p-2">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          onPointerDown={throwDart}
          className="h-full max-h-full aspect-[320/480] rounded-2xl border-4 border-amber-400/40 shadow-2xl touch-none cursor-pointer"
        />
      </main>

      {gameOver && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#0F172A] border-2 border-amber-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">Run Complete!</h2>
            <p className="text-xs text-slate-300">
              Reached Stage {stage} · Final Score: <span className="font-black text-amber-300">{score}</span>
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={resetGame}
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
