import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, RotateCcw, Trophy, Undo2 } from 'lucide-react';
import { soundEngine } from '../utils/sound';

interface TrafficJamGameProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw' | 'completed', score: number, durationSec: number) => void;
}

interface Vehicle {
  id: string;
  x: number;
  y: number;
  len: 2 | 3;
  dir: 'H' | 'V';
  color: string;
  isHero?: boolean;
}

interface StageConfig {
  level: number;
  par: number;
  vehicles: Vehicle[];
}

const STAGES: StageConfig[] = [
  {
    level: 1,
    par: 5,
    vehicles: [
      { id: 'hero', x: 0, y: 2, len: 2, dir: 'H', color: '#EF4444', isHero: true },
      { id: 'b', x: 2, y: 1, len: 3, dir: 'V', color: '#38BDF8' },
      { id: 'c', x: 1, y: 4, len: 2, dir: 'H', color: '#FACC15' },
      { id: 'd', x: 4, y: 0, len: 3, dir: 'V', color: '#22C55E' },
    ],
  },
  {
    level: 2,
    par: 7,
    vehicles: [
      { id: 'hero', x: 1, y: 2, len: 2, dir: 'H', color: '#EF4444', isHero: true },
      { id: 'a', x: 0, y: 0, len: 2, dir: 'V', color: '#3B82F6' },
      { id: 'b', x: 3, y: 1, len: 3, dir: 'V', color: '#F59E0B' },
      { id: 'c', x: 1, y: 4, len: 3, dir: 'H', color: '#10B981' },
      { id: 'd', x: 5, y: 0, len: 3, dir: 'V', color: '#A855F7' },
      { id: 'e', x: 4, y: 4, len: 2, dir: 'V', color: '#EC4899' },
    ],
  },
  {
    level: 3,
    par: 9,
    vehicles: [
      { id: 'hero', x: 0, y: 2, len: 2, dir: 'H', color: '#EF4444', isHero: true },
      { id: 'a', x: 2, y: 0, len: 3, dir: 'V', color: '#22C55E' },
      { id: 'b', x: 0, y: 3, len: 2, dir: 'V', color: '#38BDF8' },
      { id: 'c', x: 1, y: 5, len: 3, dir: 'H', color: '#F59E0B' },
      { id: 'd', x: 4, y: 2, len: 3, dir: 'V', color: '#A855F7' },
      { id: 'e', x: 3, y: 1, len: 2, dir: 'H', color: '#14B8A6' },
      { id: 'f', x: 5, y: 3, len: 2, dir: 'V', color: '#F472B6' },
    ],
  },
  {
    level: 4,
    par: 10,
    vehicles: [
      { id: 'hero', x: 1, y: 2, len: 2, dir: 'H', color: '#EF4444', isHero: true },
      { id: 'a', x: 0, y: 0, len: 3, dir: 'V', color: '#FACC15' },
      { id: 'b', x: 3, y: 0, len: 3, dir: 'V', color: '#38BDF8' },
      { id: 'c', x: 1, y: 3, len: 2, dir: 'V', color: '#10B981' },
      { id: 'd', x: 2, y: 4, len: 2, dir: 'H', color: '#818CF8' },
      { id: 'e', x: 4, y: 3, len: 2, dir: 'H', color: '#FB923C' },
      { id: 'f', x: 5, y: 0, len: 3, dir: 'V', color: '#C084FC' },
    ],
  },
  {
    level: 5,
    par: 12,
    vehicles: [
      { id: 'hero', x: 0, y: 2, len: 2, dir: 'H', color: '#EF4444', isHero: true },
      { id: 'a', x: 0, y: 0, len: 2, dir: 'H', color: '#22C55E' },
      { id: 'b', x: 2, y: 0, len: 3, dir: 'V', color: '#38BDF8' },
      { id: 'c', x: 3, y: 0, len: 2, dir: 'H', color: '#FACC15' },
      { id: 'd', x: 5, y: 0, len: 3, dir: 'V', color: '#A855F7' },
      { id: 'e', x: 0, y: 3, len: 2, dir: 'V', color: '#FB923C' },
      { id: 'f', x: 1, y: 3, len: 2, dir: 'H', color: '#EC4899' },
      { id: 'g', x: 3, y: 3, len: 2, dir: 'V', color: '#14B8A6' },
      { id: 'h', x: 1, y: 5, len: 3, dir: 'H', color: '#60A5FA' },
    ],
  },
  {
    level: 6,
    par: 14,
    vehicles: [
      { id: 'hero', x: 1, y: 2, len: 2, dir: 'H', color: '#EF4444', isHero: true },
      { id: 'a', x: 0, y: 1, len: 2, dir: 'V', color: '#3B82F6' },
      { id: 'b', x: 1, y: 0, len: 2, dir: 'H', color: '#22C55E' },
      { id: 'c', x: 3, y: 0, len: 3, dir: 'V', color: '#F59E0B' },
      { id: 'd', x: 4, y: 0, len: 2, dir: 'H', color: '#C084FC' },
      { id: 'e', x: 5, y: 1, len: 3, dir: 'V', color: '#14B8A6' },
      { id: 'f', x: 0, y: 3, len: 2, dir: 'H', color: '#EC4899' },
      { id: 'g', x: 2, y: 3, len: 2, dir: 'V', color: '#38BDF8' },
      { id: 'h', x: 3, y: 4, len: 2, dir: 'H', color: '#FB923C' },
      { id: 'i', x: 0, y: 5, len: 3, dir: 'H', color: '#818CF8' },
    ],
  },
];

function buildOccupancy(vehicles: Vehicle[], ignoreId?: string): boolean[][] {
  const grid = Array.from({ length: 6 }, () => Array(6).fill(false));
  for (const v of vehicles) {
    if (v.id === ignoreId) continue;
    for (let i = 0; i < v.len; i++) {
      const cx = v.dir === 'H' ? v.x + i : v.x;
      const cy = v.dir === 'V' ? v.y + i : v.y;
      if (cx >= 0 && cx < 6 && cy >= 0 && cy < 6) grid[cy][cx] = true;
    }
  }
  return grid;
}

function getSlideBounds(v: Vehicle, vehicles: Vehicle[]): { minPos: number; maxPos: number } {
  const occ = buildOccupancy(vehicles, v.id);
  const start = v.dir === 'H' ? v.x : v.y;
  let minPos = start;
  let maxPos = start;

  while (minPos > 0) {
    const check = minPos - 1;
    const blocked = v.dir === 'H' ? occ[v.y][check] : occ[check][v.x];
    if (blocked) break;
    minPos--;
  }

  const maxLimit = v.isHero ? 5 : 6 - v.len;
  while (maxPos < maxLimit) {
    const check = maxPos + v.len;
    if (check >= 6) {
      if (v.isHero) maxPos++;
      break;
    }
    const blocked = v.dir === 'H' ? occ[v.y][check] : occ[check][v.x];
    if (blocked) break;
    maxPos++;
  }
  return { minPos, maxPos };
}

export const TrafficJamGame: React.FC<TrafficJamGameProps> = ({ onBack, onMatchFinish }) => {
  const [stageIdx, setStageIdx] = useState(0);
  const stage = STAGES[stageIdx];
  const [vehicles, setVehicles] = useState<Vehicle[]>(() => stage.vehicles.map((v) => ({ ...v })));
  const [history, setHistory] = useState<Vehicle[][]>([]);
  const [moves, setMoves] = useState(0);
  const [won, setWon] = useState(false);

  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origPos: number;
    minPos: number;
    maxPos: number;
  } | null>(null);
  const startMsRef = useRef(Date.now());

  const loadStage = useCallback((idx: number) => {
    const s = STAGES[idx];
    setStageIdx(idx);
    setVehicles(s.vehicles.map((v) => ({ ...v })));
    setHistory([]);
    setMoves(0);
    setWon(false);
    startMsRef.current = Date.now();
  }, []);

  useEffect(() => {
    loadStage(0);
  }, [loadStage]);

  const handlePointerDown = (e: React.PointerEvent, v: Vehicle) => {
    if (won) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const bounds = getSlideBounds(v, vehicles);
    dragRef.current = {
      id: v.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origPos: v.dir === 'H' ? v.x : v.y,
      minPos: bounds.minPos,
      maxPos: bounds.maxPos,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !boardRef.current || won) return;
    const rect = boardRef.current.getBoundingClientRect();
    const cellSize = rect.width / 6;

    setVehicles((prev) =>
      prev.map((v) => {
        if (v.id !== d.id) return v;
        const deltaPx = v.dir === 'H' ? e.clientX - d.startClientX : e.clientY - d.startClientY;
        const deltaCells = Math.round(deltaPx / cellSize);
        const target = Math.max(d.minPos, Math.min(d.maxPos, d.origPos + deltaCells));
        return v.dir === 'H' ? { ...v, x: target } : { ...v, y: target };
      })
    );
  };

  const handlePointerUp = () => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;

    const movedVehicle = vehicles.find((v) => v.id === d.id);
    if (!movedVehicle) return;
    const finalPos = movedVehicle.dir === 'H' ? movedVehicle.x : movedVehicle.y;

    if (finalPos !== d.origPos) {
      // Save undo snapshot of prior coordinates
      setHistory((h) => [
        ...h,
        vehicles.map((v) =>
          v.id === d.id ? (v.dir === 'H' ? { ...v, x: d.origPos } : { ...v, y: d.origPos }) : { ...v }
        ),
      ]);
      const nextMoves = moves + 1;
      setMoves(nextMoves);
      soundEngine.playArrowSlide();

      if (movedVehicle.isHero && movedVehicle.x >= 4) {
        setWon(true);
        soundEngine.playVictory();
        const dur = Math.max(5, Math.round((Date.now() - startMsRef.current) / 1000));
        const stars = nextMoves <= stage.par + 1 ? 3 : nextMoves <= stage.par + 5 ? 2 : 1;
        onMatchFinish('completed', stars * 100 + Math.max(0, (stage.par + 5 - nextMoves) * 10), dur);
      }
    }
  };

  const undo = () => {
    if (history.length === 0 || won) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setVehicles(prev);
    setMoves((m) => Math.max(0, m - 1));
    soundEngine.playTap();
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
          <p className="text-sm font-black">Traffic Jam</p>
          <p className="text-[11px] text-amber-300 font-bold">
            Level {stage.level}/{STAGES.length} · Moves {moves} (Par {stage.par})
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={undo}
            disabled={history.length === 0 || won}
            className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 flex items-center justify-center"
            aria-label="Undo Move"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => loadStage(stageIdx)}
            className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
            aria-label="Restart Level"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Level Switcher */}
      <div className="shrink-0 flex items-center justify-center gap-1.5 py-2">
        {STAGES.map((s, idx) => (
          <button
            key={s.level}
            type="button"
            onClick={() => loadStage(idx)}
            className={`w-8 h-8 rounded-xl text-xs font-black transition-all ${
              idx === stageIdx ? 'bg-amber-400 text-slate-950 shadow' : 'bg-white/10 text-white/70 hover:bg-white/20'
            }`}
          >
            {s.level}
          </button>
        ))}
      </div>

      {/* Parking Grid */}
      <main className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 pb-3">
        <p className="text-xs font-semibold text-slate-300 mb-3">
          Slide blocking cars &amp; drive the <span className="text-rose-400 font-black">Red Sports Car</span> to the EXIT →
        </p>

        <div className="relative p-3 rounded-3xl bg-slate-800 border-4 border-slate-600 shadow-2xl">
          {/* Exit Gate Cutout on row 2 right */}
          <div
            className="absolute -right-2 top-[calc(12px+33.333%)] h-[16.666%] w-4 bg-emerald-400 rounded-r-lg flex items-center justify-center shadow-[0_0_12px_rgba(52,211,153,0.8)]"
            title="Exit"
          >
            <span className="text-[8px] font-black text-slate-950 rotate-90">EXIT</span>
          </div>

          <div
            ref={boardRef}
            className="relative w-[min(82vw,340px)] aspect-square bg-[#1E293B] rounded-xl overflow-hidden border border-slate-700"
          >
            {/* 6x6 Asphalt Grid Lines */}
            <div className="absolute inset-0 grid grid-cols-6 grid-rows-6">
              {Array.from({ length: 36 }).map((_, i) => (
                <div key={i} className="border border-white/5" />
              ))}
            </div>

            {/* Exit Lane Marker */}
            <div className="absolute left-0 right-0 top-[33.333%] h-[16.666%] bg-emerald-500/10 pointer-events-none" />

            {/* Vehicles */}
            {vehicles.map((v) => {
              const leftPct = (v.x / 6) * 100;
              const topPct = (v.y / 6) * 100;
              const widthPct = ((v.dir === 'H' ? v.len : 1) / 6) * 100;
              const heightPct = ((v.dir === 'V' ? v.len : 1) / 6) * 100;
              return (
                <div
                  key={v.id}
                  onPointerDown={(e) => handlePointerDown(e, v)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                  }}
                  className="absolute p-1 touch-none cursor-grab active:cursor-grabbing transition-[left,top] duration-75"
                >
                  <div
                    className={`w-full h-full rounded-xl border-2 shadow-lg flex items-center justify-center relative ${
                      v.isHero ? 'border-yellow-200 ring-2 ring-rose-300/60' : 'border-white/40'
                    }`}
                    style={{ backgroundColor: v.color }}
                  >
                    {/* Windshield / roof accent */}
                    <div
                      className={`rounded-md bg-slate-950/40 ${
                        v.dir === 'H' ? 'w-[45%] h-[65%]' : 'w-[65%] h-[45%]'
                      }`}
                    />
                    {v.isHero && (
                      <span className="absolute right-1.5 text-[10px] font-black text-white drop-shadow">→</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </main>

      {won && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-slate-900 border-2 border-emerald-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">Road Cleared!</h2>
            <p className="text-xs text-slate-300">
              Level {stage.level} solved in <span className="font-black text-white">{moves}</span> moves (Par {stage.par})
            </p>
            <div className="space-y-2">
              {stageIdx < STAGES.length - 1 ? (
                <button
                  type="button"
                  onClick={() => loadStage(stageIdx + 1)}
                  className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 font-black text-sm"
                >
                  Next Level ({stageIdx + 2})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => loadStage(0)}
                  className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-sm"
                >
                  Replay All Levels
                </button>
              )}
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
