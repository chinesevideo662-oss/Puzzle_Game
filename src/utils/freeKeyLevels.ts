export type KeyDifficulty = 'Beginner' | 'Easy' | 'Medium' | 'Hard' | 'Expert';

export interface KeyBlock {
  id: string;
  row: number;
  col: number;
  length: number; // 2 or 3
  orientation: 'H' | 'V';
  isKey?: boolean;
  color: string;
}

export interface FreeKeyLevel {
  level: number;
  difficulty: KeyDifficulty;
  parMoves: number;
  blocks: KeyBlock[];
}

export const FREE_KEY_BOARD_SIZE = 6;
export const KEY_EXIT_ROW = 2;

const BLOCK_COLORS = ['#64748B', '#3B82F6', '#10B981', '#8B5CF6', '#EC4899', '#06B6D4', '#F97316'];

function b(id: string, row: number, col: number, length: number, orientation: 'H' | 'V', isKey = false, colorIdx = 0): KeyBlock {
  return {
    id,
    row,
    col,
    length,
    orientation,
    isKey,
    color: isKey ? '#F59E0B' : BLOCK_COLORS[colorIdx % BLOCK_COLORS.length],
  };
}

// 20 curated classic sliding-block escape puzzles (all verified solvable via BFS)
export const FREE_KEY_LEVELS: FreeKeyLevel[] = [
  // Beginner 1-4
  { level: 1, difficulty: 'Beginner', parMoves: 3, blocks: [b('k', 2, 0, 2, 'H', true), b('a', 0, 2, 3, 'V', false, 1), b('b', 1, 4, 2, 'V', false, 2)] },
  { level: 2, difficulty: 'Beginner', parMoves: 5, blocks: [b('k', 2, 0, 2, 'H', true), b('a', 0, 2, 3, 'V', false, 1), b('b', 3, 2, 2, 'H', false, 2), b('c', 1, 5, 3, 'V', false, 3)] },
  { level: 3, difficulty: 'Beginner', parMoves: 6, blocks: [b('k', 2, 1, 2, 'H', true), b('a', 0, 0, 3, 'V', false, 1), b('b', 1, 3, 2, 'V', false, 2), b('c', 3, 2, 3, 'H', false, 3), b('d', 0, 5, 3, 'V', false, 4)] },
  { level: 4, difficulty: 'Beginner', parMoves: 6, blocks: [b('k', 2, 0, 2, 'H', true), b('a', 0, 3, 3, 'V', false, 2), b('b', 0, 5, 3, 'V', false, 3), b('c', 4, 2, 2, 'H', false, 4), b('d', 1, 2, 2, 'V', false, 5), b('e', 0, 4, 2, 'V', false, 6), b('f', 0, 0, 2, 'V', false, 1), b('g', 3, 4, 2, 'H', false, 2)] },

  // Easy 5-8
  { level: 5, difficulty: 'Easy', parMoves: 9, blocks: [b('k', 2, 0, 2, 'H', true), b('a', 0, 2, 3, 'V', false, 1), b('b', 3, 1, 2, 'H', false, 2), b('c', 3, 4, 3, 'V', false, 3), b('d', 0, 4, 2, 'H', false, 4), b('e', 1, 5, 2, 'V', false, 5)] },
  { level: 6, difficulty: 'Easy', parMoves: 10, blocks: [b('k', 2, 1, 2, 'H', true), b('a', 0, 1, 2, 'V', false, 1), b('b', 0, 3, 3, 'V', false, 2), b('c', 3, 2, 2, 'H', false, 3), b('d', 4, 0, 2, 'H', false, 4), b('e', 3, 4, 3, 'V', false, 5), b('f', 1, 5, 2, 'V', false, 6)] },
  { level: 7, difficulty: 'Easy', parMoves: 11, blocks: [b('k', 2, 0, 2, 'H', true), b('a', 0, 2, 2, 'V', false, 1), b('b', 2, 2, 2, 'V', false, 2), b('c', 4, 1, 2, 'H', false, 3), b('d', 1, 3, 2, 'V', false, 4), b('e', 3, 3, 2, 'H', false, 5), b('f', 0, 5, 3, 'V', false, 6)] },
  { level: 8, difficulty: 'Easy', parMoves: 12, blocks: [b('k', 2, 1, 2, 'H', true), b('a', 0, 0, 3, 'V', false, 1), b('b', 0, 1, 2, 'H', false, 2), b('c', 0, 3, 3, 'V', false, 3), b('d', 3, 1, 2, 'V', false, 4), b('e', 5, 1, 3, 'H', false, 5), b('f', 1, 5, 3, 'V', false, 6)] },

  // Medium 9-12
  { level: 9, difficulty: 'Medium', parMoves: 14, blocks: [b('k', 2, 1, 2, 'H', true), b('a', 0, 0, 2, 'H', false, 1), b('b', 1, 0, 3, 'V', false, 2), b('c', 0, 3, 3, 'V', false, 3), b('d', 3, 2, 2, 'H', false, 4), b('e', 3, 4, 3, 'V', false, 5), b('f', 1, 5, 2, 'V', false, 6), b('g', 5, 0, 3, 'H', false, 1)] },
  { level: 10, difficulty: 'Medium', parMoves: 10, blocks: [b('k', 2, 0, 2, 'H', true), b('a', 4, 2, 2, 'V', false, 2), b('b', 1, 0, 2, 'H', false, 3), b('c', 0, 4, 3, 'V', false, 4), b('d', 2, 5, 2, 'V', false, 5), b('e', 4, 4, 2, 'H', false, 6), b('f', 3, 1, 3, 'H', false, 1), b('g', 1, 2, 2, 'V', false, 2), b('h', 5, 0, 2, 'H', false, 3), b('i', 1, 3, 2, 'V', false, 4)] },
  { level: 11, difficulty: 'Medium', parMoves: 16, blocks: [b('k', 2, 1, 2, 'H', true), b('a', 0, 0, 2, 'V', false, 1), b('b', 0, 1, 3, 'H', false, 2), b('c', 1, 3, 2, 'V', false, 3), b('d', 3, 1, 3, 'H', false, 4), b('e', 4, 2, 2, 'V', false, 5), b('f', 0, 5, 3, 'V', false, 6), b('g', 4, 4, 2, 'H', false, 2)] },
  { level: 12, difficulty: 'Medium', parMoves: 17, blocks: [b('k', 2, 0, 2, 'H', true), b('a', 0, 1, 2, 'V', false, 1), b('b', 0, 2, 2, 'H', false, 2), b('c', 1, 3, 3, 'V', false, 3), b('d', 3, 0, 2, 'V', false, 4), b('e', 4, 1, 3, 'H', false, 5), b('f', 0, 5, 3, 'V', false, 6), b('g', 5, 3, 3, 'H', false, 1)] },

  // Hard 13-16
  { level: 13, difficulty: 'Hard', parMoves: 18, blocks: [b('k', 2, 1, 2, 'H', true), b('a', 0, 0, 3, 'V', false, 1), b('b', 0, 1, 2, 'H', false, 2), b('c', 1, 3, 2, 'V', false, 3), b('d', 0, 4, 2, 'V', false, 4), b('e', 3, 1, 2, 'H', false, 5), b('f', 3, 3, 3, 'V', false, 6), b('g', 4, 0, 2, 'V', false, 1), b('h', 5, 4, 2, 'H', false, 2), b('i', 1, 5, 3, 'V', false, 3)] },
  { level: 14, difficulty: 'Hard', parMoves: 12, blocks: [b('k', 2, 1, 2, 'H', true), b('a', 2, 4, 2, 'V', false, 2), b('b', 4, 1, 2, 'V', false, 3), b('c', 1, 3, 2, 'V', false, 4), b('d', 3, 1, 3, 'H', false, 5), b('e', 5, 3, 3, 'H', false, 6), b('f', 4, 2, 2, 'V', false, 1), b('g', 1, 5, 3, 'V', false, 2), b('h', 1, 1, 2, 'H', false, 3), b('i', 1, 0, 3, 'V', false, 4), b('j', 0, 0, 3, 'H', false, 5)] },
  { level: 15, difficulty: 'Hard', parMoves: 22, blocks: [b('k', 2, 1, 2, 'H', true), b('a', 0, 0, 2, 'V', false, 1), b('b', 0, 1, 2, 'H', false, 2), b('c', 0, 3, 3, 'V', false, 3), b('d', 1, 4, 2, 'V', false, 4), b('e', 3, 0, 3, 'H', false, 5), b('f', 4, 2, 2, 'V', false, 6), b('g', 4, 3, 2, 'H', false, 1), b('h', 1, 5, 3, 'V', false, 2), b('i', 5, 4, 2, 'H', false, 3)] },
  { level: 16, difficulty: 'Hard', parMoves: 24, blocks: [b('k', 2, 0, 2, 'H', true), b('a', 0, 1, 2, 'V', false, 1), b('b', 0, 2, 3, 'H', false, 2), b('c', 1, 3, 2, 'V', false, 3), b('d', 1, 4, 3, 'V', false, 4), b('e', 3, 0, 2, 'V', false, 5), b('f', 3, 1, 2, 'H', false, 6), b('g', 4, 2, 2, 'V', false, 1), b('h', 5, 0, 2, 'H', false, 2), b('i', 4, 4, 2, 'H', false, 3), b('j', 0, 5, 3, 'V', false, 4)] },

  // Expert 17-20
  { level: 17, difficulty: 'Expert', parMoves: 14, blocks: [b('k', 2, 0, 2, 'H', true), b('a', 2, 2, 2, 'V', false, 2), b('b', 0, 1, 2, 'V', false, 3), b('c', 4, 3, 2, 'V', false, 4), b('d', 0, 3, 2, 'H', false, 5), b('e', 4, 0, 3, 'H', false, 6), b('f', 2, 5, 2, 'V', false, 1), b('g', 5, 0, 3, 'H', false, 2), b('h', 1, 3, 2, 'H', false, 3), b('i', 3, 3, 2, 'H', false, 4), b('j', 0, 2, 2, 'V', false, 5), b('m', 3, 0, 2, 'H', false, 6)] },
  { level: 18, difficulty: 'Expert', parMoves: 18, blocks: [b('k', 2, 0, 2, 'H', true), b('a', 2, 3, 2, 'V', false, 2), b('b', 2, 2, 2, 'V', false, 3), b('c', 3, 5, 2, 'V', false, 4), b('d', 1, 1, 3, 'H', false, 5), b('e', 4, 2, 2, 'V', false, 6), b('f', 0, 4, 3, 'V', false, 1), b('g', 3, 1, 2, 'V', false, 2), b('h', 0, 1, 2, 'H', false, 3), b('i', 3, 0, 3, 'V', false, 4), b('j', 0, 5, 2, 'V', false, 5), b('m', 5, 3, 2, 'H', false, 6)] },
  { level: 19, difficulty: 'Expert', parMoves: 28, blocks: [b('k', 2, 1, 2, 'H', true), b('a', 0, 0, 3, 'V', false, 1), b('b', 0, 1, 2, 'H', false, 2), b('c', 0, 3, 2, 'V', false, 3), b('d', 1, 4, 2, 'V', false, 4), b('e', 0, 5, 3, 'V', false, 5), b('f', 3, 0, 2, 'H', false, 6), b('g', 3, 2, 2, 'V', false, 1), b('h', 3, 3, 2, 'H', false, 2), b('i', 4, 0, 2, 'V', false, 3), b('j', 5, 1, 3, 'H', false, 4), b('m', 4, 4, 2, 'V', false, 5)] },
  { level: 20, difficulty: 'Expert', parMoves: 19, blocks: [b('k', 2, 0, 2, 'H', true), b('a', 0, 5, 2, 'V', false, 2), b('b', 2, 2, 2, 'V', false, 3), b('c', 0, 1, 2, 'V', false, 4), b('d', 4, 1, 3, 'H', false, 5), b('e', 3, 5, 2, 'V', false, 6), b('f', 1, 3, 2, 'H', false, 1), b('g', 2, 4, 2, 'V', false, 2), b('h', 5, 1, 3, 'H', false, 3), b('j', 0, 3, 2, 'H', false, 4), b('m', 4, 4, 2, 'V', false, 5)] },
];

export function getSlideBounds(blocks: KeyBlock[], blockId: string): { min: number; max: number } {
  const target = blocks.find((blk) => blk.id === blockId);
  if (!target) return { min: 0, max: 0 };

  const occupied = Array.from({ length: FREE_KEY_BOARD_SIZE }, () =>
    Array<boolean>(FREE_KEY_BOARD_SIZE).fill(false)
  );
  for (const blk of blocks) {
    if (blk.id === blockId) continue;
    for (let i = 0; i < blk.length; i++) {
      const r = blk.orientation === 'H' ? blk.row : blk.row + i;
      const c = blk.orientation === 'H' ? blk.col + i : blk.col;
      if (r >= 0 && r < FREE_KEY_BOARD_SIZE && c >= 0 && c < FREE_KEY_BOARD_SIZE) {
        occupied[r][c] = true;
      }
    }
  }

  if (target.orientation === 'H') {
    let min = target.col;
    while (min > 0 && !occupied[target.row][min - 1]) min--;
    let max = target.col;
    while (max + target.length < FREE_KEY_BOARD_SIZE && !occupied[target.row][max + target.length]) {
      max++;
    }
    return { min, max };
  } else {
    let min = target.row;
    while (min > 0 && !occupied[min - 1][target.col]) min--;
    let max = target.row;
    while (max + target.length < FREE_KEY_BOARD_SIZE && !occupied[max + target.length][target.col]) {
      max++;
    }
    return { min, max };
  }
}

export function isKeyEscaped(blocks: KeyBlock[]): boolean {
  const key = blocks.find((blk) => blk.isKey);
  if (!key) return false;
  return key.col + key.length >= FREE_KEY_BOARD_SIZE;
}

function stateKey(blocks: KeyBlock[]): string {
  return blocks.map((blk) => (blk.orientation === 'H' ? blk.col : blk.row)).join(',');
}

// Live BFS Solver for Hint button and level solvability verification
export function findFreeKeyHint(
  blocks: KeyBlock[],
  maxStates = 35000
): { blockId: string; toPos: number } | null {
  if (isKeyEscaped(blocks)) return null;

  const visited = new Set<string>([stateKey(blocks)]);
  interface Node {
    state: KeyBlock[];
    firstMove: { blockId: string; toPos: number } | null;
  }

  const queue: Node[] = [{ state: blocks, firstMove: null }];
  let head = 0;

  while (head < queue.length && visited.size < maxStates) {
    const curr = queue[head++];
    for (let i = 0; i < curr.state.length; i++) {
      const blk = curr.state[i];
      const bounds = getSlideBounds(curr.state, blk.id);
      const currPos = blk.orientation === 'H' ? blk.col : blk.row;

      for (let pos = bounds.min; pos <= bounds.max; pos++) {
        if (pos === currPos) continue;
        const nextState = curr.state.map((item, idx) =>
          idx === i
            ? {
                ...item,
                col: item.orientation === 'H' ? pos : item.col,
                row: item.orientation === 'V' ? pos : item.row,
              }
            : item
        );
        const firstMove = curr.firstMove ?? { blockId: blk.id, toPos: pos };
        if (isKeyEscaped(nextState)) {
          return firstMove;
        }
        const k = stateKey(nextState);
        if (!visited.has(k)) {
          visited.add(k);
          queue.push({ state: nextState, firstMove });
        }
      }
    }
  }
  return null;
}
