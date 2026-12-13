import { ArrowPiece, DifficultyTier, Direction, GridPoint, PuzzleLevelData } from '../types/game';

export const TOTAL_ARROW_LEVELS = 1000;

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
  int(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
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

const DIRS: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

export function dirDelta(dir: Direction): GridPoint {
  switch (dir) {
    case 'UP':
      return { x: 0, y: -1 };
    case 'DOWN':
      return { x: 0, y: 1 };
    case 'LEFT':
      return { x: -1, y: 0 };
    case 'RIGHT':
      return { x: 1, y: 0 };
  }
}

function keyOf(x: number, y: number): string {
  return `${x},${y}`;
}

function getRayCells(tip: GridPoint, dir: Direction, cols: number, rows: number): GridPoint[] {
  const d = dirDelta(dir);
  const cells: GridPoint[] = [];
  let cx = tip.x + d.x;
  let cy = tip.y + d.y;
  while (cx >= 0 && cx < cols && cy >= 0 && cy < rows) {
    cells.push({ x: cx, y: cy });
    cx += d.x;
    cy += d.y;
  }
  return cells;
}

function getShapeMask(level: number, cols: number, rows: number): { label: string; allowed: (x: number, y: number) => boolean } {
  if (level % 10 === 2 && level >= 12) {
    return {
      label: 'Heart Maze',
      allowed: (x, y) => {
        const nx = ((x + 0.5) / cols) * 2.5 - 1.25;
        const ny = -(((y + 0.5) / rows) * 2.5 - 1.15);
        const eq = Math.pow(nx * nx + ny * ny - 1, 3) - nx * nx * Math.pow(ny, 3);
        return eq <= 0.12;
      },
    };
  }
  if (level % 10 === 6 && level >= 16) {
    return {
      label: 'Diamond Grid',
      allowed: (x, y) => {
        const cx = (cols - 1) / 2;
        const cy = (rows - 1) / 2;
        const dist = Math.abs(x - cx) / (cols / 2) + Math.abs(y - cy) / (rows / 2);
        return dist <= 1.08;
      },
    };
  }
  if (level % 10 === 8 && level >= 28) {
    return {
      label: 'Courtyard',
      allowed: (x, y) => {
        const cx = Math.floor(cols / 2);
        const cy = Math.floor(rows / 2);
        const inCenterHole = Math.abs(x - cx) <= 0 && Math.abs(y - cy) <= 0 && cols >= 8;
        return !inCenterHole;
      },
    };
  }
  if (level % 15 === 0 && level >= 30) {
    return {
      label: 'Crossroads',
      allowed: (x, y) => {
        const corner = (x < 2 || x >= cols - 2) && (y < 2 || y >= rows - 2);
        return !corner;
      },
    };
  }
  return {
    label: 'Classic Maze',
    allowed: () => true,
  };
}

export function getLevelConfig(level: number): {
  cols: number;
  rows: number;
  minLen: number;
  maxLen: number;
  difficulty: DifficultyTier;
} {
  if (level <= 100) {
    const size = level <= 15 ? 6 : level <= 45 ? 7 : 8;
    return { cols: size, rows: size, minLen: 2, maxLen: 4, difficulty: 'Easy' };
  }
  if (level <= 400) {
    const size = level <= 220 ? 8 : 9;
    return { cols: size, rows: size, minLen: 3, maxLen: 6, difficulty: 'Normal' };
  }
  if (level <= 750) {
    const size = level <= 580 ? 10 : 11;
    return { cols: size, rows: size, minLen: 3, maxLen: 8, difficulty: 'Hard' };
  }
  const size = level <= 900 ? 11 : 12;
  return { cols: size, rows: size, minLen: 4, maxLen: 10, difficulty: 'Master' };
}

const levelCache = new Map<number, PuzzleLevelData>();

export function generatePuzzleLevel(levelNumber: number): PuzzleLevelData {
  const clamped = Math.max(1, Math.min(TOTAL_ARROW_LEVELS, levelNumber));
  const cached = levelCache.get(clamped);
  if (cached) return cached;

  const { cols, rows, minLen, maxLen, difficulty } = getLevelConfig(clamped);
  const mask = getShapeMask(clamped, cols, rows);

  let bestArrows: ArrowPiece[] = [];
  const attempts = clamped <= 200 ? 3 : 2;

  for (let attempt = 0; attempt < attempts; attempt++) {
    const rng = new SeededRng(clamped * 7919 + attempt * 104729 + 313);
    const occupied = new Set<string>();
    const rayThreatCount = new Map<string, number>();
    const arrows: ArrowPiece[] = [];

    const candidateCells: GridPoint[] = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (mask.allowed(x, y)) {
          candidateCells.push({ x, y });
        }
      }
    }

    const totalAllowed = candidateCells.length;
    const targetFill = Math.floor(totalAllowed * (clamped <= 30 ? 0.66 : 0.78));
    let stagnantPasses = 0;

    while (occupied.size < targetFill && stagnantPasses < 3) {
      let placedInPass = false;
      const shuffled = rng.shuffle(candidateCells);

      for (const tip of shuffled) {
        const tipKey = keyOf(tip.x, tip.y);
        if (occupied.has(tipKey)) continue;

        const dirs = rng.shuffle(DIRS);
        let chosenDir: Direction | null = null;
        let chosenRaySet: Set<string> | null = null;

        for (const dir of dirs) {
          const ray = getRayCells(tip, dir, cols, rows);
          const rayBlocked = ray.some((p) => occupied.has(keyOf(p.x, p.y)));
          if (rayBlocked) continue;

          const d = dirDelta(dir);
          const neck = { x: tip.x - d.x, y: tip.y - d.y };
          if (
            neck.x < 0 ||
            neck.x >= cols ||
            neck.y < 0 ||
            neck.y >= rows ||
            !mask.allowed(neck.x, neck.y) ||
            occupied.has(keyOf(neck.x, neck.y))
          ) {
            continue;
          }

          chosenDir = dir;
          chosenRaySet = new Set(ray.map((p) => keyOf(p.x, p.y)));
          break;
        }

        if (!chosenDir || !chosenRaySet) continue;

        const d = dirDelta(chosenDir);
        const neck = { x: tip.x - d.x, y: tip.y - d.y };
        const desiredLen = rng.int(minLen, maxLen);

        const reversePath: GridPoint[] = [tip, neck];
        const localUsed = new Set<string>([tipKey, keyOf(neck.x, neck.y)]);

        while (reversePath.length < desiredLen) {
          const curr = reversePath[reversePath.length - 1];
          const neighbors: { pt: GridPoint; score: number }[] = [];

          for (const nd of DIRS) {
            const delta = dirDelta(nd);
            const nx = curr.x + delta.x;
            const ny = curr.y + delta.y;
            if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
            if (!mask.allowed(nx, ny)) continue;
            const nk = keyOf(nx, ny);
            if (occupied.has(nk) || localUsed.has(nk) || chosenRaySet.has(nk)) continue;

            const prev = reversePath[reversePath.length - 2];
            const isStraight = curr.x - prev.x === delta.x && curr.y - prev.y === delta.y;
            const threatBonus = (rayThreatCount.get(nk) || 0) * 3;
            const bendBonus = isStraight ? 0 : 1.5;
            neighbors.push({ pt: { x: nx, y: ny }, score: threatBonus + bendBonus + rng.next() });
          }

          if (neighbors.length === 0) break;
          neighbors.sort((a, b) => b.score - a.score);
          const pick = neighbors[0].pt;
          reversePath.push(pick);
          localUsed.add(keyOf(pick.x, pick.y));
        }

        if (reversePath.length >= 2) {
          const orderedPoints = [...reversePath].reverse();
          for (const pt of orderedPoints) {
            occupied.add(keyOf(pt.x, pt.y));
          }
          for (const rk of chosenRaySet) {
            rayThreatCount.set(rk, (rayThreatCount.get(rk) || 0) + 1);
          }

          arrows.push({
            id: `L${clamped}-A${arrows.length + 1}`,
            points: orderedPoints,
            direction: chosenDir,
            removed: false,
          });
          placedInPass = true;
        }
      }

      if (!placedInPass) stagnantPasses++;
      else stagnantPasses = 0;
    }

    if (arrows.length > bestArrows.length) {
      bestArrows = arrows;
    }
  }

  const data: PuzzleLevelData = {
    level: clamped,
    cols,
    rows,
    difficulty,
    shapeLabel: mask.label,
    arrows: bestArrows,
  };
  if (levelCache.size > 150) {
    const firstKey = levelCache.keys().next().value;
    if (firstKey !== undefined) levelCache.delete(firstKey);
  }
  levelCache.set(clamped, data);
  return data;
}

export function canArrowEscape(
  arrow: ArrowPiece,
  activeArrows: ArrowPiece[],
  cols: number,
  rows: number
): boolean {
  if (arrow.removed) return false;
  const occupied = new Set<string>();
  for (const other of activeArrows) {
    if (other.id === arrow.id || other.removed) continue;
    for (const p of other.points) {
      occupied.add(keyOf(p.x, p.y));
    }
  }

  const tip = arrow.points[arrow.points.length - 1];
  const ray = getRayCells(tip, arrow.direction, cols, rows);
  return !ray.some((cell) => occupied.has(keyOf(cell.x, cell.y)));
}

export function findHintArrow(
  activeArrows: ArrowPiece[],
  cols: number,
  rows: number
): ArrowPiece | null {
  for (const arrow of activeArrows) {
    if (!arrow.removed && canArrowEscape(arrow, activeArrows, cols, rows)) {
      return arrow;
    }
  }
  return null;
}
