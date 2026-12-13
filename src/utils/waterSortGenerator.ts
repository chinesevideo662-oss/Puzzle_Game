import { DifficultyTier, LiquidColorId, LiquidColorSpec, WaterSortLevelData, WaterTube } from '../types/game';

export const LIQUID_COLORS: Record<LiquidColorId, LiquidColorSpec> = {
  crimson: { id: 'crimson', name: 'Crimson', fill: '#EF4444', highlight: '#FCA5A5', dark: '#B91C1C' },
  cobalt: { id: 'cobalt', name: 'Cobalt', fill: '#2563EB', highlight: '#93C5FD', dark: '#1D4ED8' },
  amber: { id: 'amber', name: 'Amber', fill: '#F59E0B', highlight: '#FDE68A', dark: '#D97706' },
  emerald: { id: 'emerald', name: 'Emerald', fill: '#10B981', highlight: '#6EE7B7', dark: '#047857' },
  violet: { id: 'violet', name: 'Violet', fill: '#8B5CF6', highlight: '#C4B5FD', dark: '#6D28D9' },
  cyan: { id: 'cyan', name: 'Cyan', fill: '#06B6D4', highlight: '#67E8F9', dark: '#0E7490' },
  magenta: { id: 'magenta', name: 'Magenta', fill: '#EC4899', highlight: '#F9A8D4', dark: '#BE185D' },
  lime: { id: 'lime', name: 'Lime', fill: '#84CC16', highlight: '#BEF264', dark: '#4D7C0F' },
  coral: { id: 'coral', name: 'Coral', fill: '#F97316', highlight: '#FDBA74', dark: '#C2410C' },
  indigo: { id: 'indigo', name: 'Indigo', fill: '#4F46E5', highlight: '#A5B4FC', dark: '#3730A3' },
};

const COLOR_ORDER: LiquidColorId[] = [
  'crimson',
  'cobalt',
  'amber',
  'emerald',
  'violet',
  'cyan',
  'magenta',
  'lime',
  'coral',
  'indigo',
];

export const TUBE_CAPACITY = 4;

class SeededRng {
  private state: number;
  constructor(seed: number) {
    this.state = seed % 2147483647;
    if (this.state <= 0) this.state += 2147483646;
  }
  next(): number {
    this.state = (this.state * 16807) % 2147483647;
    return (this.state - 1) / 2147483646;
  }
  shuffle<T>(arr: T[]): T[] {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }
}

export function isTubeComplete(tube: WaterTube): boolean {
  if (tube.length !== TUBE_CAPACITY) return false;
  return tube.every((c) => c === tube[0]);
}

export function isWaterSortSolved(tubes: WaterTube[]): boolean {
  return tubes.every((t) => t.length === 0 || isTubeComplete(t));
}

export function canPour(fromTube: WaterTube, toTube: WaterTube): boolean {
  if (fromTube.length === 0) return false;
  if (toTube.length >= TUBE_CAPACITY) return false;
  if (toTube.length === 0) {
    // Avoid pointless move of pouring a uniform partial tube into an empty tube
    const allSame = fromTube.every((c) => c === fromTube[0]);
    if (allSame && fromTube.length === TUBE_CAPACITY) return false;
    return true;
  }
  return fromTube[fromTube.length - 1] === toTube[toTube.length - 1];
}

export function applyPour(
  tubes: WaterTube[],
  fromIdx: number,
  toIdx: number
): { nextTubes: WaterTube[]; pouredCount: number; color: LiquidColorId } | null {
  if (fromIdx === toIdx) return null;
  const fromTube = tubes[fromIdx];
  const toTube = tubes[toIdx];
  if (!canPour(fromTube, toTube)) return null;

  const topColor = fromTube[fromTube.length - 1];
  let streak = 0;
  for (let i = fromTube.length - 1; i >= 0; i--) {
    if (fromTube[i] === topColor) streak++;
    else break;
  }
  const space = TUBE_CAPACITY - toTube.length;
  const pouredCount = Math.min(streak, space);
  if (pouredCount <= 0) return null;

  const nextTubes = tubes.map((t, idx) => {
    if (idx === fromIdx) return t.slice(0, t.length - pouredCount);
    if (idx === toIdx) return [...t, ...Array(pouredCount).fill(topColor)];
    return [...t];
  });

  return { nextTubes, pouredCount, color: topColor };
}

function canonicalKey(tubes: WaterTube[]): string {
  return tubes
    .map((t) => t.join(','))
    .sort()
    .join('|');
}

function getValidMoves(tubes: WaterTube[]): { from: number; to: number; priority: number }[] {
  const moves: { from: number; to: number; priority: number }[] = [];
  let usedEmptyTarget = false;

  for (let i = 0; i < tubes.length; i++) {
    const src = tubes[i];
    if (src.length === 0 || isTubeComplete(src)) continue;

    const srcUniform = src.every((c) => c === src[0]);

    for (let j = 0; j < tubes.length; j++) {
      if (i === j) continue;
      const dst = tubes[j];
      if (!canPour(src, dst)) continue;
      if (dst.length === 0) {
        if (srcUniform) continue; // pointless to move pure tube to empty tube
        if (usedEmptyTarget) continue; // only need to consider one empty tube
        usedEmptyTarget = true;
      }

      // Priority heuristic for solver/hints
      let priority = 1;
      if (dst.length > 0 && dst.every((c) => c === src[src.length - 1])) {
        priority = 10; // Pouring onto pure matching tube
      } else if (dst.length > 0) {
        priority = 6; // Matching color top
      } else {
        priority = 2; // Empty tube
      }
      moves.push({ from: i, to: j, priority });
    }
  }

  moves.sort((a, b) => b.priority - a.priority);
  return moves;
}

export function findWaterSortHint(tubes: WaterTube[]): { from: number; to: number } | null {
  if (isWaterSortSolved(tubes)) return null;

  // Bounded best-first search for a winning sequence
  const visited = new Set<string>();
  visited.add(canonicalKey(tubes));

  interface Node {
    state: WaterTube[];
    firstMove: { from: number; to: number } | null;
    score: number;
  }

  const queue: Node[] = [{ state: tubes, firstMove: null, score: 0 }];
  let expansions = 0;
  const maxExpansions = 2200;

  while (queue.length > 0 && expansions < maxExpansions) {
    // Pop highest heuristic score
    queue.sort((a, b) => b.score - a.score);
    const current = queue.shift()!;
    expansions++;

    const moves = getValidMoves(current.state);
    for (const m of moves) {
      const res = applyPour(current.state, m.from, m.to);
      if (!res) continue;

      const first = current.firstMove ?? { from: m.from, to: m.to };
      if (isWaterSortSolved(res.nextTubes)) {
        return first;
      }

      const key = canonicalKey(res.nextTubes);
      if (visited.has(key)) continue;
      visited.add(key);

      // Score based on completed tubes and contiguous color segments
      let stateScore = 0;
      for (const t of res.nextTubes) {
        if (isTubeComplete(t)) stateScore += 40;
        else if (t.length === 0) stateScore += 12;
        else {
          let bottomStreak = 1;
          for (let k = 1; k < t.length; k++) {
            if (t[k] === t[0]) bottomStreak++;
            else break;
          }
          stateScore += bottomStreak * 5;
        }
      }

      queue.push({ state: res.nextTubes, firstMove: first, score: stateScore });
    }
    if (queue.length > 400) {
      queue.length = 400;
    }
  }

  // Fallback to highest priority valid move
  const fallbackMoves = getValidMoves(tubes);
  if (fallbackMoves.length > 0) {
    return { from: fallbackMoves[0].from, to: fallbackMoves[0].to };
  }
  return null;
}

function getLevelSetup(level: number): { colorCount: number; emptyTubes: number; difficulty: DifficultyTier } {
  if (level <= 8) return { colorCount: 3 + Math.floor((level - 1) / 3), emptyTubes: 2, difficulty: 'Easy' };
  if (level <= 22) return { colorCount: 5 + Math.floor((level - 9) / 7), emptyTubes: 2, difficulty: 'Normal' };
  if (level <= 42) return { colorCount: 7 + Math.floor((level - 23) / 10), emptyTubes: 2, difficulty: 'Hard' };
  return { colorCount: Math.min(10, 8 + Math.floor((level - 43) / 9)), emptyTubes: 2, difficulty: 'Master' };
}

const waterCache = new Map<number, WaterSortLevelData>();

export function generateWaterSortLevel(levelNumber: number): WaterSortLevelData {
  const clamped = Math.max(1, Math.min(60, levelNumber));
  const cached = waterCache.get(clamped);
  if (cached) return cached;

  const { colorCount, emptyTubes, difficulty } = getLevelSetup(clamped);
  const activeColors = COLOR_ORDER.slice(0, colorCount);

  let selectedTubes: WaterTube[] = [];
  for (let attempt = 0; attempt < 25; attempt++) {
    const rng = new SeededRng(clamped * 9973 + attempt * 3571 + 42);
    const pool: LiquidColorId[] = [];
    for (const c of activeColors) {
      for (let k = 0; k < TUBE_CAPACITY; k++) pool.push(c);
    }
    const shuffled = rng.shuffle(pool);
    const tubes: WaterTube[] = [];
    for (let i = 0; i < colorCount; i++) {
      tubes.push(shuffled.slice(i * TUBE_CAPACITY, (i + 1) * TUBE_CAPACITY));
    }
    for (let e = 0; e < emptyTubes; e++) {
      tubes.push([]);
    }

    // Ensure no tube starts already solved
    if (tubes.some((t) => isTubeComplete(t))) continue;

    // Ensure at least one valid move and quick verification that level isn't dead
    if (findWaterSortHint(tubes) !== null) {
      selectedTubes = tubes;
      break;
    }
  }

  if (selectedTubes.length === 0) {
    // Deterministic fallback scramble
    const tubes: WaterTube[] = activeColors.map((_, idx) => [
      activeColors[idx],
      activeColors[(idx + 1) % colorCount],
      activeColors[(idx + 2) % colorCount],
      activeColors[(idx + 1) % colorCount],
    ]);
    for (let e = 0; e < emptyTubes; e++) tubes.push([]);
    selectedTubes = tubes;
  }

  const data: WaterSortLevelData = {
    level: clamped,
    difficulty,
    colorCount,
    emptyTubes,
    parMoves: colorCount * 4 + 2,
    initialTubes: selectedTubes,
  };
  waterCache.set(clamped, data);
  return data;
}
