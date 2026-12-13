export const BLOCKY_SIZE = 8;

export interface BlockShape {
  id: string;
  cells: [number, number][]; // relative [dr, dc]
  color: string;
  shade: string;
}

const PALETTE: { color: string; shade: string }[] = [
  { color: '#2563EB', shade: '#1D4ED8' }, // Royal Blue
  { color: '#F97316', shade: '#C2410C' }, // Arcade Orange
  { color: '#10B981', shade: '#047857' }, // Emerald
  { color: '#F59E0B', shade: '#B45309' }, // Gold Amber
  { color: '#EC4899', shade: '#BE185D' }, // Ruby Pink
  { color: '#8B5CF6', shade: '#6D28D9' }, // Amethyst Violet
  { color: '#06B6D4', shade: '#0E7490' }, // Cyan
];

const SHAPE_TEMPLATES: [number, number][][] = [
  [[0, 0]],
  [[0, 0], [0, 1]],
  [[0, 0], [1, 0]],
  [[0, 0], [0, 1], [0, 2]],
  [[0, 0], [1, 0], [2, 0]],
  [[0, 0], [0, 1], [1, 0]],
  [[0, 0], [0, 1], [1, 1]],
  [[0, 0], [0, 1], [1, 0], [1, 1]], // 2x2 square
  [[0, 0], [0, 1], [0, 2], [0, 3]], // 1x4
  [[0, 0], [1, 0], [2, 0], [3, 0]], // 4x1
  [[0, 0], [1, 0], [2, 0], [2, 1]], // L
  [[0, 1], [1, 1], [2, 1], [2, 0]], // J
  [[0, 0], [0, 1], [0, 2], [1, 1]], // T
  [[0, 0], [0, 1], [1, 1], [1, 2]], // Z
  [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]], // 3x3
  [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]], // Big corner
  [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], // 1x5
  [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], // 5x1
];

export function createEmptyGrid(size = BLOCKY_SIZE): (string | null)[][] {
  return Array.from({ length: size }, () => Array<string | null>(size).fill(null));
}

// Recreates the iconic 8x8 "Place the blocks!" tutorial from Poki Blocky Blast Puzzle:
// Vertical bands in cols 2..5 rows 0..2 and 4..7, leaving row 3 open for a 4-column blast!
export function createTutorialBoardAndTray(): {
  grid: (string | null)[][];
  tray: (BlockShape | null)[];
} {
  const grid = createEmptyGrid(8);
  const orange = '#F97316';
  for (let c = 2; c <= 5; c++) {
    for (let r = 0; r <= 2; r++) grid[r][c] = orange;
    for (let r = 4; r <= 7; r++) grid[r][c] = orange;
  }
  const blueBar: BlockShape = {
    id: `tut_bar_${Date.now()}`,
    cells: [
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
    ],
    color: '#2563EB',
    shade: '#1D4ED8',
  };
  return {
    grid,
    tray: [null, blueBar, null],
  };
}

export function canPlaceShape(
  grid: (string | null)[][],
  shape: BlockShape,
  anchorR: number,
  anchorC: number
): boolean {
  const size = grid.length;
  for (const [dr, dc] of shape.cells) {
    const r = anchorR + dr;
    const c = anchorC + dc;
    if (r < 0 || r >= size || c < 0 || c >= size) return false;
    if (grid[r][c] !== null) return false;
  }
  return true;
}

export function canPlaceAnywhere(grid: (string | null)[][], shape: BlockShape): boolean {
  const size = grid.length;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (canPlaceShape(grid, shape, r, c)) return true;
    }
  }
  return false;
}

function makeShape(idx: number, template: [number, number][]): BlockShape {
  const swatch = PALETTE[Math.floor(Math.random() * PALETTE.length)];
  return {
    id: `blk_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    cells: template,
    color: swatch.color,
    shade: swatch.shade,
  };
}

export function generateBlockTray(grid?: (string | null)[][]): BlockShape[] {
  const tray: BlockShape[] = [];
  for (let i = 0; i < 3; i++) {
    const template = SHAPE_TEMPLATES[Math.floor(Math.random() * SHAPE_TEMPLATES.length)];
    tray.push(makeShape(i, template));
  }

  // Ensure at least one generated block fits on the current board if space exists
  if (grid && !tray.some((s) => canPlaceAnywhere(grid, s))) {
    const fittingTemplates = SHAPE_TEMPLATES.filter((t) =>
      canPlaceAnywhere(grid, { id: 'tmp', cells: t, color: '#2563EB', shade: '#1D4ED8' })
    );
    if (fittingTemplates.length > 0) {
      const picked = fittingTemplates[Math.floor(Math.random() * fittingTemplates.length)];
      tray[1] = makeShape(1, picked);
    }
  }
  return tray;
}

export function previewPlacementClear(
  grid: (string | null)[][],
  shape: BlockShape,
  anchorR: number,
  anchorC: number
): Set<string> {
  const size = grid.length;
  const clearKeys = new Set<string>();
  if (!canPlaceShape(grid, shape, anchorR, anchorC)) return clearKeys;

  const temp = grid.map((row) => [...row]);
  for (const [dr, dc] of shape.cells) {
    temp[anchorR + dr][anchorC + dc] = shape.color;
  }

  for (let r = 0; r < size; r++) {
    if (temp[r].every((cell) => cell !== null)) {
      for (let c = 0; c < size; c++) clearKeys.add(`${r},${c}`);
    }
  }
  for (let c = 0; c < size; c++) {
    let full = true;
    for (let r = 0; r < size; r++) {
      if (temp[r][c] === null) {
        full = false;
        break;
      }
    }
    if (full) {
      for (let r = 0; r < size; r++) clearKeys.add(`${r},${c}`);
    }
  }
  return clearKeys;
}

export function placeShapeAndClear(
  grid: (string | null)[][],
  shape: BlockShape,
  anchorR: number,
  anchorC: number,
  combo: number
): {
  nextGrid: (string | null)[][];
  clearedCells: [number, number][];
  linesCleared: number;
  pointsEarned: number;
  nextCombo: number;
} | null {
  if (!canPlaceShape(grid, shape, anchorR, anchorC)) return null;

  const size = grid.length;
  const nextGrid = grid.map((row) => [...row]);
  for (const [dr, dc] of shape.cells) {
    nextGrid[anchorR + dr][anchorC + dc] = shape.color;
  }

  const fullRows: number[] = [];
  const fullCols: number[] = [];

  for (let r = 0; r < size; r++) {
    if (nextGrid[r].every((cell) => cell !== null)) fullRows.push(r);
  }
  for (let c = 0; c < size; c++) {
    let full = true;
    for (let r = 0; r < size; r++) {
      if (nextGrid[r][c] === null) {
        full = false;
        break;
      }
    }
    if (full) fullCols.push(c);
  }

  const clearedSet = new Set<string>();
  const clearedCells: [number, number][] = [];

  for (const r of fullRows) {
    for (let c = 0; c < size; c++) {
      const k = `${r},${c}`;
      if (!clearedSet.has(k)) {
        clearedSet.add(k);
        clearedCells.push([r, c]);
      }
    }
  }
  for (const c of fullCols) {
    for (let r = 0; r < size; r++) {
      const k = `${r},${c}`;
      if (!clearedSet.has(k)) {
        clearedSet.add(k);
        clearedCells.push([r, c]);
      }
    }
  }

  for (const [r, c] of clearedCells) {
    nextGrid[r][c] = null;
  }

  const linesCleared = fullRows.length + fullCols.length;
  const nextCombo = linesCleared > 0 ? combo + 1 : 0;
  const placementPoints = shape.cells.length * 10;
  const lineBonus = linesCleared > 0 ? linesCleared * 100 + (linesCleared > 1 ? linesCleared * 60 : 0) : 0;
  const comboBonus = nextCombo > 1 ? (nextCombo - 1) * 50 : 0;

  return {
    nextGrid,
    clearedCells,
    linesCleared,
    pointsEarned: placementPoints + lineBonus + comboBonus,
    nextCombo,
  };
}

export function hasAnyValidMove(grid: (string | null)[][], tray: (BlockShape | null)[]): boolean {
  for (const shape of tray) {
    if (!shape) continue;
    if (canPlaceAnywhere(grid, shape)) return true;
  }
  return false;
}

export function findBestBlockyHint(
  grid: (string | null)[][],
  tray: (BlockShape | null)[]
): { trayIdx: number; r: number; c: number } | null {
  const size = grid.length;
  let best: { trayIdx: number; r: number; c: number; score: number } | null = null;
  for (let trayIdx = 0; trayIdx < tray.length; trayIdx++) {
    const shape = tray[trayIdx];
    if (!shape) continue;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const res = placeShapeAndClear(grid, shape, r, c, 0);
        if (!res) continue;
        const score = res.linesCleared * 250 + res.pointsEarned;
        if (!best || score > best.score) {
          best = { trayIdx, r, c, score };
        }
      }
    }
  }
  return best ? { trayIdx: best.trayIdx, r: best.r, c: best.c } : null;
}
