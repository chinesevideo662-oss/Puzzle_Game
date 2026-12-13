export type Mark = 'X' | 'O';
export type CellValue = Mark | null;
export type TttDifficulty = 'easy' | 'medium' | 'hard';
export type TttVariant = 'classic' | 'infinity' | '5x5' | '6x6' | 'ultimate';

const WIN_LINES_3X3 = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function checkMiniBoardWinner(cells: CellValue[]): { winner: Mark | 'DRAW' | null; line: number[] | null } {
  for (const line of WIN_LINES_3X3) {
    const [a, b, c] = line;
    if (cells[a] && cells[a] === cells[b] && cells[a] === cells[c]) {
      return { winner: cells[a], line };
    }
  }
  if (cells.every((c) => c !== null)) {
    return { winner: 'DRAW', line: null };
  }
  return { winner: null, line: null };
}

export function checkGridWinner(
  cells: CellValue[],
  size: number,
  winLen: number
): { winner: Mark | 'DRAW' | null; line: number[] | null } {
  const dirs: [number, number][] = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const start = cells[r * size + c];
      if (!start) continue;

      for (const [dr, dc] of dirs) {
        const endR = r + (winLen - 1) * dr;
        const endC = c + (winLen - 1) * dc;
        if (endR < 0 || endR >= size || endC < 0 || endC >= size) continue;

        const line: number[] = [r * size + c];
        let matched = true;
        for (let k = 1; k < winLen; k++) {
          const idx = (r + k * dr) * size + (c + k * dc);
          if (cells[idx] !== start) {
            matched = false;
            break;
          }
          line.push(idx);
        }
        if (matched) {
          return { winner: start, line };
        }
      }
    }
  }

  if (cells.every((v) => v !== null)) {
    return { winner: 'DRAW', line: null };
  }
  return { winner: null, line: null };
}

// --- Classic 3x3 Minimax ---
function minimaxClassic(
  board: CellValue[],
  depth: number,
  alpha: number,
  beta: number,
  isMax: boolean,
  aiMark: Mark,
  humanMark: Mark
): number {
  const { winner } = checkMiniBoardWinner(board);
  if (winner === aiMark) return 10 - depth;
  if (winner === humanMark) return depth - 10;
  if (winner === 'DRAW') return 0;

  if (isMax) {
    let best = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (!board[i]) {
        board[i] = aiMark;
        best = Math.max(best, minimaxClassic(board, depth + 1, alpha, beta, false, aiMark, humanMark));
        board[i] = null;
        alpha = Math.max(alpha, best);
        if (beta <= alpha) break;
      }
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      if (!board[i]) {
        board[i] = humanMark;
        best = Math.min(best, minimaxClassic(board, depth + 1, alpha, beta, true, aiMark, humanMark));
        board[i] = null;
        beta = Math.min(beta, best);
        if (beta <= alpha) break;
      }
    }
    return best;
  }
}

export function chooseClassicAIMove(board: CellValue[], aiMark: Mark, difficulty: TttDifficulty): number {
  const empty = board.map((v, i) => (v === null ? i : -1)).filter((i) => i !== -1);
  if (empty.length === 0) return -1;

  if (difficulty === 'easy') {
    return empty[Math.floor(Math.random() * empty.length)];
  }
  if (difficulty === 'medium' && Math.random() < 0.35) {
    return empty[Math.floor(Math.random() * empty.length)];
  }

  const humanMark: Mark = aiMark === 'X' ? 'O' : 'X';
  let bestScore = -Infinity;
  let bestMoves: number[] = [];
  const copy = [...board];
  for (const idx of empty) {
    copy[idx] = aiMark;
    const score = minimaxClassic(copy, 0, -Infinity, Infinity, false, aiMark, humanMark);
    copy[idx] = null;
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [idx];
    } else if (score === bestScore) {
      bestMoves.push(idx);
    }
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

// --- Infinity 3x3 (Max 3 active marks per player; oldest disappears on 4th placement) ---
export interface InfinityBoardState {
  board: CellValue[];
  xQueue: number[];
  oQueue: number[];
  turn: Mark;
  winner: Mark | null;
  winLine: number[] | null;
}

export function createInfinityState(startingMark: Mark = 'X'): InfinityBoardState {
  return {
    board: Array<CellValue>(9).fill(null),
    xQueue: [],
    oQueue: [],
    turn: startingMark,
    winner: null,
    winLine: null,
  };
}

export function getInfinityVanishingIndex(state: InfinityBoardState): number | null {
  if (state.winner) return null;
  const q = state.turn === 'X' ? state.xQueue : state.oQueue;
  return q.length >= 3 ? q[0] : null;
}

export function applyInfinityMove(state: InfinityBoardState, cellIdx: number): InfinityBoardState | null {
  if (state.winner) return null;
  if (cellIdx < 0 || cellIdx >= 9 || state.board[cellIdx] !== null) return null;

  const nextBoard = [...state.board];
  let nextX = [...state.xQueue];
  let nextO = [...state.oQueue];

  if (state.turn === 'X') {
    if (nextX.length >= 3) {
      const removed = nextX.shift()!;
      nextBoard[removed] = null;
    }
    nextX.push(cellIdx);
  } else {
    if (nextO.length >= 3) {
      const removed = nextO.shift()!;
      nextBoard[removed] = null;
    }
    nextO.push(cellIdx);
  }

  nextBoard[cellIdx] = state.turn;
  const res = checkMiniBoardWinner(nextBoard);
  const winner = res.winner === 'X' || res.winner === 'O' ? res.winner : null;

  return {
    board: nextBoard,
    xQueue: nextX,
    oQueue: nextO,
    turn: state.turn === 'X' ? 'O' : 'X',
    winner,
    winLine: winner ? res.line : null,
  };
}

function evaluateInfinityLinePotential(board: CellValue[], aiMark: Mark, humanMark: Mark): number {
  let score = 0;
  for (const [a, b, c] of WIN_LINES_3X3) {
    const vals = [board[a], board[b], board[c]];
    const aiCnt = vals.filter((v) => v === aiMark).length;
    const huCnt = vals.filter((v) => v === humanMark).length;
    if (aiCnt === 2 && huCnt === 0) score += 8;
    if (huCnt === 2 && aiCnt === 0) score -= 8;
  }
  if (board[4] === aiMark) score += 2;
  if (board[4] === humanMark) score -= 2;
  return score;
}

function minimaxInfinity(
  state: InfinityBoardState,
  depth: number,
  maxDepth: number,
  alpha: number,
  beta: number,
  isMax: boolean,
  aiMark: Mark,
  humanMark: Mark
): number {
  if (state.winner === aiMark) return 100 - depth;
  if (state.winner === humanMark) return depth - 100;
  if (depth >= maxDepth) return evaluateInfinityLinePotential(state.board, aiMark, humanMark);

  if (isMax) {
    let best = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (state.board[i] !== null) continue;
      const next = applyInfinityMove(state, i);
      if (!next) continue;
      best = Math.max(best, minimaxInfinity(next, depth + 1, maxDepth, alpha, beta, false, aiMark, humanMark));
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      if (state.board[i] !== null) continue;
      const next = applyInfinityMove(state, i);
      if (!next) continue;
      best = Math.min(best, minimaxInfinity(next, depth + 1, maxDepth, alpha, beta, true, aiMark, humanMark));
      beta = Math.min(beta, best);
      if (beta <= alpha) break;
    }
    return best;
  }
}

export function chooseInfinityAIMove(state: InfinityBoardState, aiMark: Mark, difficulty: TttDifficulty): number {
  const empty = state.board.map((v, i) => (v === null ? i : -1)).filter((i) => i !== -1);
  if (empty.length === 0) return -1;
  if (difficulty === 'easy') return empty[Math.floor(Math.random() * empty.length)];
  if (difficulty === 'medium' && Math.random() < 0.3) return empty[Math.floor(Math.random() * empty.length)];

  const humanMark: Mark = aiMark === 'X' ? 'O' : 'X';
  const maxDepth = difficulty === 'hard' ? 5 : 3;
  let bestScore = -Infinity;
  let bestMoves: number[] = [];

  for (const idx of empty) {
    const next = applyInfinityMove(state, idx);
    if (!next) continue;
    const score = minimaxInfinity(next, 0, maxDepth, -Infinity, Infinity, false, aiMark, humanMark);
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [idx];
    } else if (score === bestScore) {
      bestMoves.push(idx);
    }
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)] ?? empty[0];
}

// --- NxN Grid AI (5x5 & 6x6, win length 4) ---
function scoreNxNWindow(windowMarks: CellValue[], aiMark: Mark, humanMark: Mark): number {
  let ai = 0;
  let hu = 0;
  for (const m of windowMarks) {
    if (m === aiMark) ai++;
    else if (m === humanMark) hu++;
  }
  if (ai > 0 && hu > 0) return 0;
  if (ai === 4) return 10000;
  if (hu === 4) return -10000;
  if (ai === 3) return 140;
  if (hu === 3) return -180;
  if (ai === 2) return 22;
  if (hu === 2) return -25;
  if (ai === 1) return 3;
  if (hu === 1) return -3;
  return 0;
}

function evaluateNxNBoard(board: CellValue[], size: number, winLen: number, aiMark: Mark, humanMark: Mark): number {
  let score = 0;
  const dirs: [number, number][] = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      for (const [dr, dc] of dirs) {
        const endR = r + (winLen - 1) * dr;
        const endC = c + (winLen - 1) * dc;
        if (endR < 0 || endR >= size || endC < 0 || endC >= size) continue;
        const w: CellValue[] = [];
        for (let k = 0; k < winLen; k++) {
          w.push(board[(r + k * dr) * size + (c + k * dc)]);
        }
        score += scoreNxNWindow(w, aiMark, humanMark);
      }
    }
  }
  return score;
}

export function chooseNxNAIMove(
  board: CellValue[],
  size: number,
  winLen: number,
  aiMark: Mark,
  difficulty: TttDifficulty
): number {
  const empty = board.map((v, i) => (v === null ? i : -1)).filter((i) => i !== -1);
  if (empty.length === 0) return -1;

  const humanMark: Mark = aiMark === 'X' ? 'O' : 'X';

  // Immediate win check
  for (const idx of empty) {
    board[idx] = aiMark;
    const w = checkGridWinner(board, size, winLen).winner;
    board[idx] = null;
    if (w === aiMark) return idx;
  }

  if (difficulty === 'easy') {
    return empty[Math.floor(Math.random() * empty.length)];
  }

  // Immediate threat block
  for (const idx of empty) {
    board[idx] = humanMark;
    const w = checkGridWinner(board, size, winLen).winner;
    board[idx] = null;
    if (w === humanMark) return idx;
  }

  if (difficulty === 'medium' && Math.random() < 0.28) {
    return empty[Math.floor(Math.random() * empty.length)];
  }

  // Score candidate moves + center bias + 1-ply opponent reply lookahead for hard
  const mid = (size - 1) / 2;
  const scored = empty.map((idx) => {
    const r = Math.floor(idx / size);
    const c = idx % size;
    const centerBonus = (size - (Math.abs(r - mid) + Math.abs(c - mid))) * 2.5;
    board[idx] = aiMark;
    const baseEval = evaluateNxNBoard(board, size, winLen, aiMark, humanMark);
    board[idx] = null;
    return { idx, heuristic: baseEval + centerBonus };
  });

  scored.sort((a, b) => b.heuristic - a.heuristic);
  const topCandidates = scored.slice(0, difficulty === 'hard' ? 10 : 5);

  if (difficulty === 'medium') {
    return topCandidates[0].idx;
  }

  let bestScore = -Infinity;
  let bestIdx = topCandidates[0].idx;
  for (const cand of topCandidates) {
    board[cand.idx] = aiMark;
    // Assume opponent picks highest threat reduction
    let worstReply = Infinity;
    for (const opp of scored.slice(0, 8)) {
      if (opp.idx === cand.idx || board[opp.idx] !== null) continue;
      board[opp.idx] = humanMark;
      const val = evaluateNxNBoard(board, size, winLen, aiMark, humanMark);
      board[opp.idx] = null;
      if (val < worstReply) worstReply = val;
    }
    board[cand.idx] = null;
    const finalVal = worstReply === Infinity ? cand.heuristic : worstReply;
    if (finalVal > bestScore) {
      bestScore = finalVal;
      bestIdx = cand.idx;
    }
  }
  return bestIdx;
}

// --- Ultimate Tic Tac Toe (9 sub-boards) ---
export interface UltimateBoardState {
  boards: CellValue[][]; // 9 x 9
  macroOwners: (Mark | 'DRAW' | null)[]; // 9
  activeBoard: number | null; // null means free choice among unwon non-full boards
  turn: Mark;
  macroWinner: Mark | 'DRAW' | null;
  macroWinLine: number[] | null;
}

export function createUltimateState(startingMark: Mark = 'X'): UltimateBoardState {
  return {
    boards: Array.from({ length: 9 }, () => Array<CellValue>(9).fill(null)),
    macroOwners: Array<Mark | 'DRAW' | null>(9).fill(null),
    activeBoard: null,
    turn: startingMark,
    macroWinner: null,
    macroWinLine: null,
  };
}

export function applyUltimateMove(
  state: UltimateBoardState,
  boardIdx: number,
  cellIdx: number
): UltimateBoardState | null {
  if (state.macroWinner) return null;
  if (state.activeBoard !== null && state.activeBoard !== boardIdx) return null;
  if (state.macroOwners[boardIdx] !== null) return null;
  if (state.boards[boardIdx][cellIdx] !== null) return null;

  const nextBoards = state.boards.map((b, i) => (i === boardIdx ? [...b] : b));
  nextBoards[boardIdx][cellIdx] = state.turn;

  const nextMacro = [...state.macroOwners];
  const miniRes = checkMiniBoardWinner(nextBoards[boardIdx]);
  if (miniRes.winner) {
    nextMacro[boardIdx] = miniRes.winner;
  }

  // Check macro 3-in-a-row (DRAW cells cannot count for X or O)
  const macroCellsOnlyMarks: CellValue[] = nextMacro.map((v) => (v === 'X' || v === 'O' ? v : null));
  let macroWinner: Mark | 'DRAW' | null = null;
  let macroWinLine: number[] | null = null;

  for (const line of WIN_LINES_3X3) {
    const [a, b, c] = line;
    if (
      macroCellsOnlyMarks[a] &&
      macroCellsOnlyMarks[a] === macroCellsOnlyMarks[b] &&
      macroCellsOnlyMarks[a] === macroCellsOnlyMarks[c]
    ) {
      macroWinner = macroCellsOnlyMarks[a];
      macroWinLine = line;
      break;
    }
  }
  if (!macroWinner && nextMacro.every((v) => v !== null)) {
    macroWinner = 'DRAW';
  }

  // Forced board rule: send opponent to board `cellIdx` unless already decided
  const nextTarget = nextMacro[cellIdx] === null ? cellIdx : null;

  return {
    boards: nextBoards,
    macroOwners: nextMacro,
    activeBoard: macroWinner ? null : nextTarget,
    turn: state.turn === 'X' ? 'O' : 'X',
    macroWinner,
    macroWinLine,
  };
}

export function chooseUltimateAIMove(
  state: UltimateBoardState,
  aiMark: Mark,
  difficulty: TttDifficulty
): { boardIdx: number; cellIdx: number } | null {
  const candidates: { boardIdx: number; cellIdx: number; score: number }[] = [];
  const validBoards =
    state.activeBoard !== null
      ? [state.activeBoard]
      : state.macroOwners.map((v, i) => (v === null ? i : -1)).filter((i) => i !== -1);

  const humanMark: Mark = aiMark === 'X' ? 'O' : 'X';

  for (const b of validBoards) {
    for (let c = 0; c < 9; c++) {
      if (state.boards[b][c] !== null) continue;
      let score = 0;
      const next = applyUltimateMove(state, b, c);
      if (!next) continue;
      if (next.macroWinner === aiMark) score += 10000;
      if (next.macroOwners[b] === aiMark) score += 250;
      if (c === 4) score += 25;
      if (b === 4) score += 20;

      // Penalize giving human free choice or sending human to a board where human can immediately win
      if (next.activeBoard === null) score -= 45;
      else {
        const targetCells = next.boards[next.activeBoard];
        for (let hc = 0; hc < 9; hc++) {
          if (targetCells[hc] === null) {
            const test = [...targetCells];
            test[hc] = humanMark;
            if (checkMiniBoardWinner(test).winner === humanMark) {
              score -= 120;
              break;
            }
          }
        }
      }

      if (difficulty === 'easy') score = Math.random() * 50;
      else if (difficulty === 'medium') score += Math.random() * 40;
      else score += Math.random() * 4;

      candidates.push({ boardIdx: b, cellIdx: c, score });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return { boardIdx: candidates[0].boardIdx, cellIdx: candidates[0].cellIdx };
}
