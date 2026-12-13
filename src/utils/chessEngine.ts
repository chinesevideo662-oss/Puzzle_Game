export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface ChessPiece {
  color: PieceColor;
  type: PieceType;
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface ChessMove {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  promotion?: PieceType;
  isCastle?: 'K' | 'Q';
  isEnPassant?: boolean;
  captured?: ChessPiece | null;
}

export interface ChessGameState {
  board: (ChessPiece | null)[][];
  turn: PieceColor;
  castling: CastlingRights;
  enPassant: { row: number; col: number } | null;
  halfMoveClock: number;
  fullMoveNumber: number;
  history: string[];
  capturedByW: ChessPiece[];
  capturedByB: ChessPiece[];
}

export type ChessDifficulty = 'easy' | 'medium' | 'hard';

export function createInitialChessState(): ChessGameState {
  const emptyRow = () => Array<ChessPiece | null>(8).fill(null);
  const board: (ChessPiece | null)[][] = Array.from({ length: 8 }, emptyRow);

  const backRank: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let c = 0; c < 8; c++) {
    board[0][c] = { color: 'b', type: backRank[c] };
    board[1][c] = { color: 'b', type: 'p' };
    board[6][c] = { color: 'w', type: 'p' };
    board[7][c] = { color: 'w', type: backRank[c] };
  }

  return {
    board,
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    halfMoveClock: 0,
    fullMoveNumber: 1,
    history: [],
    capturedByW: [],
    capturedByB: [],
  };
}

function cloneBoard(board: (ChessPiece | null)[][]): (ChessPiece | null)[][] {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export function isSquareAttacked(
  board: (ChessPiece | null)[][],
  targetRow: number,
  targetCol: number,
  byColor: PieceColor
): boolean {
  // Pawns
  const pawnDir = byColor === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) {
    const r = targetRow + pawnDir;
    const c = targetCol + dc;
    if (inBounds(r, c)) {
      const p = board[r][c];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }

  // Knights
  const knightOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightOffsets) {
    const r = targetRow + dr;
    const c = targetCol + dc;
    if (inBounds(r, c)) {
      const p = board[r][c];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  // King
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const r = targetRow + dr;
      const c = targetCol + dc;
      if (inBounds(r, c)) {
        const p = board[r][c];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }
  }

  // Rook / Queen orthogonal
  const orthDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of orthDirs) {
    let r = targetRow + dr;
    let c = targetCol + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // Bishop / Queen diagonal
  const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diagDirs) {
    let r = targetRow + dr;
    let c = targetCol + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

export function findKing(board: (ChessPiece | null)[][], color: PieceColor): { row: number; col: number } | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'k') return { row: r, col: c };
    }
  }
  return null;
}

export function isInCheck(board: (ChessPiece | null)[][], color: PieceColor): boolean {
  const king = findKing(board, color);
  if (!king) return false;
  return isSquareAttacked(board, king.row, king.col, color === 'w' ? 'b' : 'w');
}

function generatePseudoMoves(state: ChessGameState, r: number, c: number): ChessMove[] {
  const piece = state.board[r][c];
  if (!piece || piece.color !== state.turn) return [];
  const moves: ChessMove[] = [];
  const enemy: PieceColor = piece.color === 'w' ? 'b' : 'w';

  if (piece.type === 'p') {
    const dir = piece.color === 'w' ? -1 : 1;
    const startRow = piece.color === 'w' ? 6 : 1;
    const promoRow = piece.color === 'w' ? 0 : 7;

    // Single push
    const nr = r + dir;
    if (inBounds(nr, c) && !state.board[nr][c]) {
      if (nr === promoRow) {
        for (const promo of ['q', 'r', 'b', 'n'] as PieceType[]) {
          moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: c, promotion: promo });
        }
      } else {
        moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: c });
        // Double push
        const nr2 = r + dir * 2;
        if (r === startRow && !state.board[nr2][c]) {
          moves.push({ fromRow: r, fromCol: c, toRow: nr2, toCol: c });
        }
      }
    }

    // Captures & En Passant
    for (const dc of [-1, 1]) {
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      const target = state.board[nr][nc];
      if (target && target.color === enemy) {
        if (nr === promoRow) {
          for (const promo of ['q', 'r', 'b', 'n'] as PieceType[]) {
            moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, promotion: promo, captured: target });
          }
        } else {
          moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, captured: target });
        }
      } else if (state.enPassant && state.enPassant.row === nr && state.enPassant.col === nc) {
        moves.push({
          fromRow: r,
          fromCol: c,
          toRow: nr,
          toCol: nc,
          isEnPassant: true,
          captured: { color: enemy, type: 'p' },
        });
      }
    }
  } else if (piece.type === 'n') {
    const offsets = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
    for (const [dr, dc] of offsets) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      const target = state.board[nr][nc];
      if (!target || target.color === enemy) {
        moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, captured: target });
      }
    }
  } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
    const dirs: number[][] = [];
    if (piece.type === 'b' || piece.type === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    if (piece.type === 'r' || piece.type === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);

    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const target = state.board[nr][nc];
        if (!target) {
          moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc });
        } else {
          if (target.color === enemy) {
            moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, captured: target });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (piece.type === 'k') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        const target = state.board[nr][nc];
        if (!target || target.color === enemy) {
          moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, captured: target });
        }
      }
    }

    // Castling
    const homeRow = piece.color === 'w' ? 7 : 0;
    if (r === homeRow && c === 4 && !isSquareAttacked(state.board, homeRow, 4, enemy)) {
      const canK = piece.color === 'w' ? state.castling.wK : state.castling.bK;
      const canQ = piece.color === 'w' ? state.castling.wQ : state.castling.bQ;

      if (
        canK &&
        !state.board[homeRow][5] &&
        !state.board[homeRow][6] &&
        state.board[homeRow][7]?.type === 'r' &&
        state.board[homeRow][7]?.color === piece.color &&
        !isSquareAttacked(state.board, homeRow, 5, enemy) &&
        !isSquareAttacked(state.board, homeRow, 6, enemy)
      ) {
        moves.push({ fromRow: r, fromCol: c, toRow: homeRow, toCol: 6, isCastle: 'K' });
      }

      if (
        canQ &&
        !state.board[homeRow][3] &&
        !state.board[homeRow][2] &&
        !state.board[homeRow][1] &&
        state.board[homeRow][0]?.type === 'r' &&
        state.board[homeRow][0]?.color === piece.color &&
        !isSquareAttacked(state.board, homeRow, 3, enemy) &&
        !isSquareAttacked(state.board, homeRow, 2, enemy)
      ) {
        moves.push({ fromRow: r, fromCol: c, toRow: homeRow, toCol: 2, isCastle: 'Q' });
      }
    }
  }

  return moves;
}

export function applyChessMove(state: ChessGameState, move: ChessMove): ChessGameState {
  const nextBoard = cloneBoard(state.board);
  const movingPiece = nextBoard[move.fromRow][move.fromCol]!;
  const capturedPiece = move.isEnPassant
    ? nextBoard[move.fromRow][move.toCol]
    : nextBoard[move.toRow][move.toCol];

  nextBoard[move.fromRow][move.fromCol] = null;
  if (move.isEnPassant) {
    nextBoard[move.fromRow][move.toCol] = null;
  }

  nextBoard[move.toRow][move.toCol] = move.promotion
    ? { color: movingPiece.color, type: move.promotion }
    : { ...movingPiece };

  if (move.isCastle === 'K') {
    nextBoard[move.toRow][5] = nextBoard[move.toRow][7];
    nextBoard[move.toRow][7] = null;
  } else if (move.isCastle === 'Q') {
    nextBoard[move.toRow][3] = nextBoard[move.toRow][0];
    nextBoard[move.toRow][0] = null;
  }

  const nextCastling = { ...state.castling };
  if (movingPiece.type === 'k') {
    if (movingPiece.color === 'w') { nextCastling.wK = false; nextCastling.wQ = false; }
    else { nextCastling.bK = false; nextCastling.bQ = false; }
  }
  if (movingPiece.type === 'r') {
    if (move.fromRow === 7 && move.fromCol === 7) nextCastling.wK = false;
    if (move.fromRow === 7 && move.fromCol === 0) nextCastling.wQ = false;
    if (move.fromRow === 0 && move.fromCol === 7) nextCastling.bK = false;
    if (move.fromRow === 0 && move.fromCol === 0) nextCastling.bQ = false;
  }
  if (move.toRow === 7 && move.toCol === 7) nextCastling.wK = false;
  if (move.toRow === 7 && move.toCol === 0) nextCastling.wQ = false;
  if (move.toRow === 0 && move.toCol === 7) nextCastling.bK = false;
  if (move.toRow === 0 && move.toCol === 0) nextCastling.bQ = false;

  const nextEnPassant =
    movingPiece.type === 'p' && Math.abs(move.toRow - move.fromRow) === 2
      ? { row: (move.fromRow + move.toRow) / 2, col: move.fromCol }
      : null;

  const files = 'abcdefgh';
  const ranks = '87654321';
  const notation = move.isCastle === 'K'
    ? 'O-O'
    : move.isCastle === 'Q'
      ? 'O-O-O'
      : `${movingPiece.type === 'p' ? '' : movingPiece.type.toUpperCase()}${
          capturedPiece ? (movingPiece.type === 'p' ? files[move.fromCol] : '') + 'x' : ''
        }${files[move.toCol]}${ranks[move.toRow]}${move.promotion ? '=' + move.promotion.toUpperCase() : ''}`;

  const capturedByW = [...state.capturedByW];
  const capturedByB = [...state.capturedByB];
  if (capturedPiece) {
    if (movingPiece.color === 'w') capturedByW.push(capturedPiece);
    else capturedByB.push(capturedPiece);
  }

  return {
    board: nextBoard,
    turn: state.turn === 'w' ? 'b' : 'w',
    castling: nextCastling,
    enPassant: nextEnPassant,
    halfMoveClock: movingPiece.type === 'p' || capturedPiece ? 0 : state.halfMoveClock + 1,
    fullMoveNumber: state.turn === 'b' ? state.fullMoveNumber + 1 : state.fullMoveNumber,
    history: [...state.history, notation],
    capturedByW,
    capturedByB,
  };
}

export function getLegalMovesForSquare(state: ChessGameState, r: number, c: number): ChessMove[] {
  const pseudo = generatePseudoMoves(state, r, c);
  return pseudo.filter((m) => {
    const next = applyChessMove(state, m);
    return !isInCheck(next.board, state.turn);
  });
}

export function getAllLegalMoves(state: ChessGameState): ChessMove[] {
  const all: ChessMove[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (p && p.color === state.turn) {
        all.push(...getLegalMovesForSquare(state, r, c));
      }
    }
  }
  return all;
}

export type ChessOutcome =
  | { status: 'playing'; inCheck: boolean }
  | { status: 'checkmate'; winner: PieceColor }
  | { status: 'stalemate' }
  | { status: 'draw'; reason: string };

function isInsufficientMaterial(board: (ChessPiece | null)[][]): boolean {
  const minors: PieceType[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.type === 'k') continue;
      if (p.type === 'p' || p.type === 'r' || p.type === 'q') return false;
      minors.push(p.type);
    }
  }
  return minors.length <= 1;
}

export function getChessOutcome(state: ChessGameState): ChessOutcome {
  const legal = getAllLegalMoves(state);
  const inCheck = isInCheck(state.board, state.turn);
  if (legal.length === 0) {
    if (inCheck) {
      return { status: 'checkmate', winner: state.turn === 'w' ? 'b' : 'w' };
    }
    return { status: 'stalemate' };
  }
  if (state.halfMoveClock >= 100) {
    return { status: 'draw', reason: '50-move rule' };
  }
  if (isInsufficientMaterial(state.board)) {
    return { status: 'draw', reason: 'Insufficient material' };
  }
  return { status: 'playing', inCheck };
}

const PIECE_VALUES: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const PAWN_PST = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [10, 10, 20, 30, 30, 20, 10, 10],
  [5, 5, 10, 25, 25, 10, 5, 5],
  [0, 0, 0, 20, 20, 0, 0, 0],
  [5, -5, -10, 0, 0, -10, -5, 5],
  [5, 10, 10, -20, -20, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

function evaluateBoard(state: ChessGameState): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      let val = PIECE_VALUES[p.type];
      if (p.type === 'p') {
        val += p.color === 'w' ? PAWN_PST[r][c] : PAWN_PST[7 - r][c];
      } else if (p.type === 'n' || p.type === 'b') {
        const centerDist = Math.abs(3.5 - r) + Math.abs(3.5 - c);
        val += Math.round((4 - centerDist) * 8);
      }
      score += p.color === 'w' ? val : -val;
    }
  }
  return score;
}

function minimax(
  state: ChessGameState,
  depth: number,
  alpha: number,
  beta: number,
  maximizingWhite: boolean
): number {
  const legal = getAllLegalMoves(state);
  if (legal.length === 0) {
    if (isInCheck(state.board, state.turn)) {
      return state.turn === 'w' ? -99999 - depth : 99999 + depth;
    }
    return 0;
  }
  if (depth === 0) {
    return evaluateBoard(state);
  }

  // Order captures first for faster alpha-beta pruning
  legal.sort((a, b) => (b.captured ? PIECE_VALUES[b.captured.type] : 0) - (a.captured ? PIECE_VALUES[a.captured.type] : 0));

  if (maximizingWhite) {
    let maxEval = -Infinity;
    for (const m of legal) {
      const ev = minimax(applyChessMove(state, m), depth - 1, alpha, beta, false);
      maxEval = Math.max(maxEval, ev);
      alpha = Math.max(alpha, ev);
      if (beta <= alpha) break;
    }
    return maxEval;
  } else {
    let minEval = Infinity;
    for (const m of legal) {
      const ev = minimax(applyChessMove(state, m), depth - 1, alpha, beta, true);
      minEval = Math.min(minEval, ev);
      beta = Math.min(beta, ev);
      if (beta <= alpha) break;
    }
    return minEval;
  }
}

export function chooseChessAIMove(state: ChessGameState, difficulty: ChessDifficulty): ChessMove | null {
  const legal = getAllLegalMoves(state);
  if (legal.length === 0) return null;

  const depth = difficulty === 'easy' ? 1 : difficulty === 'medium' ? 2 : 3;
  const maximizingWhite = state.turn === 'w';

  legal.sort((a, b) => (b.captured ? PIECE_VALUES[b.captured.type] : 0) - (a.captured ? PIECE_VALUES[a.captured.type] : 0));

  const scored: { move: ChessMove; score: number }[] = [];
  for (const m of legal) {
    let score = minimax(applyChessMove(state, m), depth - 1, -Infinity, Infinity, !maximizingWhite);
    if (difficulty === 'easy') {
      score += (Math.random() - 0.5) * 90;
    } else if (difficulty === 'medium') {
      score += (Math.random() - 0.5) * 16;
    }
    scored.push({ move: m, score });
  }

  scored.sort((a, b) => (maximizingWhite ? b.score - a.score : a.score - b.score));
  return scored[0].move;
}

export const PIECE_UNICODE: Record<PieceColor, Record<PieceType, string>> = {
  w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
  b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
};
