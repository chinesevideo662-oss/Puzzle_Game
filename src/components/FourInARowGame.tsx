import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface FourInARowGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

type Cell = 0 | 1 | 2; // 0 empty, 1 Red (P1), 2 Yellow (P2/AI)
type Difficulty = 'easy' | 'medium' | 'hard';

const ROWS = 6;
const COLS = 7;

function createEmptyBoard(): Cell[][] {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(0) as Cell[]);
}

function getDropRow(board: Cell[][], col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r][col] === 0) return r;
  }
  return -1;
}

function findWinningCells(board: Cell[][], player: 1 | 2): [number, number][] | null {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c] !== player) continue;
      for (const [dr, dc] of dirs) {
        const line: [number, number][] = [[r, c]];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || board[nr][nc] !== player) break;
          line.push([nr, nc]);
        }
        if (line.length === 4) return line;
      }
    }
  }
  return null;
}

function isBoardFull(board: Cell[][]): boolean {
  return board[0].every((c) => c !== 0);
}

function evaluateBoard(board: Cell[][]): number {
  let score = 0;
  // Center column preference
  for (let r = 0; r < ROWS; r++) {
    if (board[r][3] === 2) score += 4;
    else if (board[r][3] === 1) score -= 4;
  }
  const windows: Cell[][] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c <= COLS - 4; c++) {
      windows.push([board[r][c], board[r][c + 1], board[r][c + 2], board[r][c + 3]]);
    }
  }
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r <= ROWS - 4; r++) {
      windows.push([board[r][c], board[r + 1][c], board[r + 2][c], board[r + 3][c]]);
    }
  }
  for (let r = 0; r <= ROWS - 4; r++) {
    for (let c = 0; c <= COLS - 4; c++) {
      windows.push([board[r][c], board[r + 1][c + 1], board[r + 2][c + 2], board[r + 3][c + 3]]);
      windows.push([board[r + 3][c], board[r + 2][c + 1], board[r + 1][c + 2], board[r][c + 3]]);
    }
  }
  for (const w of windows) {
    const aiCount = w.filter((x) => x === 2).length;
    const p1Count = w.filter((x) => x === 1).length;
    const emptyCount = w.filter((x) => x === 0).length;
    if (aiCount === 4) score += 10000;
    else if (aiCount === 3 && emptyCount === 1) score += 45;
    else if (aiCount === 2 && emptyCount === 2) score += 8;
    if (p1Count === 4) score -= 10000;
    else if (p1Count === 3 && emptyCount === 1) score -= 55;
    else if (p1Count === 2 && emptyCount === 2) score -= 6;
  }
  return score;
}

function minimax(board: Cell[][], depth: number, alpha: number, beta: number, maximizing: boolean): { col: number; score: number } {
  const validCols = [3, 2, 4, 1, 5, 0, 6].filter((c) => getDropRow(board, c) !== -1);
  if (findWinningCells(board, 2)) return { col: -1, score: 100000 + depth };
  if (findWinningCells(board, 1)) return { col: -1, score: -100000 - depth };
  if (validCols.length === 0 || depth === 0) return { col: validCols[0] ?? -1, score: evaluateBoard(board) };

  if (maximizing) {
    let bestVal = -Infinity;
    let bestCol = validCols[0];
    for (const col of validCols) {
      const r = getDropRow(board, col);
      board[r][col] = 2;
      const val = minimax(board, depth - 1, alpha, beta, false).score;
      board[r][col] = 0;
      if (val > bestVal) {
        bestVal = val;
        bestCol = col;
      }
      alpha = Math.max(alpha, bestVal);
      if (alpha >= beta) break;
    }
    return { col: bestCol, score: bestVal };
  } else {
    let bestVal = Infinity;
    let bestCol = validCols[0];
    for (const col of validCols) {
      const r = getDropRow(board, col);
      board[r][col] = 1;
      const val = minimax(board, depth - 1, alpha, beta, true).score;
      board[r][col] = 0;
      if (val < bestVal) {
        bestVal = val;
        bestCol = col;
      }
      beta = Math.min(beta, bestVal);
      if (alpha >= beta) break;
    }
    return { col: bestCol, score: bestVal };
  }
}

export const FourInARowGame: React.FC<FourInARowGameProps> = ({
  onBack,
  onMatchFinish,
  currentUserUid,
  currentPlayerAvatar,
  activeOnlineRoom,
  onReplaceOnlineRoom,
  onOpenFriends,
  onRecordOnlineResult,
}) => {
  const isOnline = Boolean(activeOnlineRoom?.gameType === 'fourinarow' && currentUserUid);
  const [board, setBoard] = useState<Cell[][]>(() => createEmptyBoard());
  const [mode, setMode] = useState<'ai' | '2p'>('ai');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [turn, setTurn] = useState<1 | 2>(1);
  const [winner, setWinner] = useState<'1' | '2' | 'draw' | null>(null);
  const [winCells, setWinCells] = useState<[number, number][]>([]);
  const [lastDrop, setLastDrop] = useState<[number, number] | null>(null);
  const [p1Wins, setP1Wins] = useState(0);
  const [p2Wins, setP2Wins] = useState(0);
  const [hoverCol, setHoverCol] = useState<number | null>(null);

  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);

  const online = useOnlineMatch({
    initialRoom: isOnline ? activeOnlineRoom : null,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1, p2) => {
      onRecordOnlineResult?.(outcome, Math.max(p1, p2) * 100);
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  // Sync Firestore board state in online mode
  useEffect(() => {
    if (!isOnline || !online.room) return;
    const payload = online.room.statePayload as Record<string, unknown> | undefined;
    if (!payload || !Array.isArray(payload.flatBoard)) {
      setBoard(createEmptyBoard());
      setTurn(1);
      setWinner(null);
      setWinCells([]);
      setLastDrop(null);
      return;
    }
    const flat = payload.flatBoard as Cell[];
    const rebuilt: Cell[][] = [];
    for (let r = 0; r < ROWS; r++) {
      rebuilt.push(flat.slice(r * COLS, (r + 1) * COLS));
    }
    setBoard(rebuilt);
    setTurn((payload.turn as 1 | 2) || 1);
    setWinner((payload.winner as '1' | '2' | 'draw' | null) ?? null);
    if (typeof payload.lastR === 'number' && typeof payload.lastC === 'number') {
      setLastDrop([payload.lastR, payload.lastC]);
    }
    if (Array.isArray(payload.winCellsFlat)) {
      const flatWin = payload.winCellsFlat as number[];
      const pairs: [number, number][] = [];
      for (let i = 0; i < flatWin.length; i += 2) {
        pairs.push([flatWin[i], flatWin[i + 1]]);
      }
      setWinCells(pairs);
    } else {
      setWinCells([]);
    }
  }, [isOnline, online.room]);

  const resetMatch = useCallback((nextMode: 'ai' | '2p' = mode) => {
    setMode(nextMode);
    setBoard(createEmptyBoard());
    setTurn(1);
    setWinner(null);
    setWinCells([]);
    setLastDrop(null);
    startMsRef.current = Date.now();
    reportedRef.current = false;
  }, [mode]);

  const finishGame = useCallback(
    (res: '1' | '2' | 'draw', cells: [number, number][] = []) => {
      setWinner(res);
      setWinCells(cells);
      if (res === '1') {
        setP1Wins((v) => v + 1);
        soundEngine.playVictory();
      } else if (res === '2') {
        setP2Wins((v) => v + 1);
        if (mode === '2p' || isOnline) soundEngine.playVictory();
        else soundEngine.playError();
      } else {
        soundEngine.playTap();
      }

      if (!isOnline && !reportedRef.current) {
        reportedRef.current = true;
        const dur = Math.max(8, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(
          res === '1' ? 'win' : res === '2' ? (mode === '2p' ? 'win' : 'loss') : 'draw',
          res === '1' ? 120 : res === 'draw' ? 50 : 25,
          dur
        );
      }
    },
    [isOnline, mode, onMatchFinish]
  );

  const dropInColumn = useCallback(
    (col: number, actor: 1 | 2) => {
      if (winner) return;
      const ol = onlineRef.current;
      if (isOnline && (!ol.canPlay || !ol.isMyTurn || actor !== (ol.isHost ? 1 : 2))) return;

      const r = getDropRow(board, col);
      if (r === -1) return;
      const copy = board.map((row) => [...row]) as Cell[][];
      copy[r][col] = actor;
      setBoard(copy);
      setLastDrop([r, col]);
      soundEngine.playClack(0.9);

      const win = findWinningCells(copy, actor);
      const draw = !win && isBoardFull(copy);
      const nextTurn: 1 | 2 = actor === 1 ? 2 : 1;

      if (isOnline && ol.room) {
        const resStr: '1' | '2' | 'draw' | null = win ? (actor === 1 ? '1' : '2') : draw ? 'draw' : null;
        if (resStr) {
          setWinner(resStr);
          if (win) setWinCells(win);
        } else {
          setTurn(nextTurn);
        }
        const p1Score = ol.room.p1Score + (resStr === '1' ? 1 : 0);
        const p2Score = ol.room.p2Score + (resStr === '2' ? 1 : 0);
        const winnerUid =
          resStr === 'draw'
            ? 'draw'
            : resStr === '1'
              ? ol.room.hostUid
              : resStr === '2'
                ? ol.room.guestUid
                : '';
        ol.submitTurnMove({
          nextTurnUid: resStr ? ol.myUid : ol.opponentUid,
          p1Score,
          p2Score,
          status: resStr ? 'finished' : 'playing',
          winnerUid,
          statePayload: {
            flatBoard: copy.flat(),
            turn: nextTurn,
            winner: resStr,
            lastR: r,
            lastC: col,
            winCellsFlat: win ? win.flat() : [],
          },
        });
        return;
      }

      if (win) {
        setTimeout(() => finishGame(actor === 1 ? '1' : '2', win), 120);
      } else if (draw) {
        setTimeout(() => finishGame('draw'), 120);
      } else {
        setTurn(nextTurn);
      }
    },
    [board, finishGame, isOnline, winner]
  );

  // AI Turn
  useEffect(() => {
    if (isOnline || mode !== 'ai' || turn !== 2 || winner) return;
    const t = window.setTimeout(() => {
      const validCols = [0, 1, 2, 3, 4, 5, 6].filter((c) => getDropRow(board, c) !== -1);
      if (validCols.length === 0) return;

      let chosen = validCols[Math.floor(Math.random() * validCols.length)];
      if (difficulty === 'easy') {
        if (Math.random() < 0.5) {
          chosen = minimax(board.map((r) => [...r]) as Cell[][], 2, -Infinity, Infinity, true).col;
        }
      } else if (difficulty === 'medium') {
        chosen = minimax(board.map((r) => [...r]) as Cell[][], 3, -Infinity, Infinity, true).col;
      } else {
        chosen = minimax(board.map((r) => [...r]) as Cell[][], 5, -Infinity, Infinity, true).col;
      }
      if (chosen < 0 || getDropRow(board, chosen) === -1) chosen = validCols[0];
      dropInColumn(chosen, 2);
    }, 420);
    return () => clearTimeout(t);
  }, [board, difficulty, dropInColumn, isOnline, mode, turn, winner]);

  const isWinCell = (r: number, c: number) => winCells.some(([wr, wc]) => wr === r && wc === c);

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden bg-gradient-to-b from-[#0F172A] via-[#172554] to-[#0B1120] text-white select-none">
      {isOnline && (
        <OnlineRoomOverlays
          room={online.room}
          currentUserUid={currentUserUid}
          countdown={online.countdown}
          browserOffline={online.browserOffline}
          reconnecting={online.reconnecting}
          onReconnect={online.handleReconnect}
          onPlayAgain={online.triggerRematch}
          onExitRoom={() => {
            online.forfeitMatch();
            onReplaceOnlineRoom?.(null);
            onBack();
          }}
        />
      )}
      {/* Header */}
      <header className="shrink-0 px-3 pt-2.5 pb-2 flex items-center justify-between gap-2 border-b border-white/10 bg-black/25">
        <button
          type="button"
          onClick={() => {
            if (isOnline) {
              online.forfeitMatch();
              onReplaceOnlineRoom?.(null);
            }
            onBack();
          }}
          className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-1.5 text-xs font-bold"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        {!isOnline ? (
          <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => resetMatch('ai')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 ${
                mode === 'ai' ? 'bg-amber-400 text-slate-950' : 'text-white/70'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>1P AI</span>
            </button>
            <button
              type="button"
              onClick={() => resetMatch('2p')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 ${
                mode === '2p' ? 'bg-sky-400 text-slate-950' : 'text-white/70'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>2P</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenFriends?.()}
              className="px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 bg-emerald-500/20 text-emerald-300"
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>Online</span>
            </button>
          </div>
        ) : (
          <span className="text-xs font-black text-emerald-300 uppercase tracking-wider">Online 4-in-a-Row</span>
        )}

        {!isOnline && (
          <button
            type="button"
            onClick={() => resetMatch(mode)}
            className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
            aria-label="Restart Match"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        )}
      </header>

      {/* Score & Mode Strip */}
      <div className="shrink-0 px-4 py-2 flex items-center justify-between gap-2 max-w-md mx-auto w-full">
        <div
          className={`flex items-center gap-2 px-3 py-1.5 rounded-2xl border ${
            turn === 1 && !winner ? 'bg-rose-500/25 border-rose-400 shadow-md' : 'bg-white/5 border-white/10 opacity-75'
          }`}
        >
          <span className="w-4 h-4 rounded-full bg-rose-500 border border-white/60 shadow" />
          <div className="leading-tight">
            <p className="text-[10px] font-bold text-rose-200 truncate max-w-[85px]">
              {isOnline ? (online.room?.player1Name || 'Player 1') : 'PLAYER 1'}
            </p>
            <p className="text-sm font-black tabular-nums">
              {isOnline ? (online.room?.p1Score || 0) : p1Wins}
            </p>
          </div>
        </div>

        {isOnline ? (
          <span className="text-[11px] font-black text-sky-200 uppercase tracking-wider">
            {online.isMyTurn ? 'Your Turn' : 'Wait Turn'}
          </span>
        ) : mode === 'ai' ? (
          <div className="flex items-center gap-1 bg-black/35 p-1 rounded-xl border border-white/10">
            {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDifficulty(d)}
                className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase ${
                  difficulty === d ? 'bg-amber-400 text-slate-950' : 'text-white/60'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-xs font-black text-sky-200 uppercase tracking-wider">Pass &amp; Play</span>
        )}

        <div
          className={`flex items-center gap-2 px-3 py-1.5 rounded-2xl border ${
            turn === 2 && !winner ? 'bg-amber-400/25 border-amber-300 shadow-md' : 'bg-white/5 border-white/10 opacity-75'
          }`}
        >
          <div className="leading-tight text-right">
            <p className="text-[10px] font-bold text-amber-200 truncate max-w-[85px]">
              {isOnline ? (online.room?.player2Name || 'Player 2') : mode === 'ai' ? 'AI BOT' : 'PLAYER 2'}
            </p>
            <p className="text-sm font-black tabular-nums">
              {isOnline ? (online.room?.p2Score || 0) : p2Wins}
            </p>
          </div>
          <span className="w-4 h-4 rounded-full bg-amber-400 border border-white/60 shadow" />
        </div>
      </div>

      {/* Interactive 7x6 Board Stage */}
      <main className="flex-1 min-h-0 flex flex-col items-center justify-center px-3 pb-3">
        <p className="text-xs font-bold text-sky-200/80 mb-2">
          {winner
            ? winner === 'draw'
              ? 'Board Full — Draw Match!'
              : winner === '1'
                ? 'Red Connects 4!'
                : `${isOnline ? (online.room?.player2Name || 'Yellow') : mode === 'ai' ? 'AI Bot' : 'Yellow'} Connects 4!`
            : isOnline
              ? !online.canPlay
                ? 'Waiting for match start...'
                : online.isMyTurn
                  ? `Your Turn! Drop ${online.isHost ? 'Red' : 'Yellow'} disc`
                  : `${online.opponentName} is thinking...`
              : mode === 'ai' && turn === 2
                ? 'AI Bot is thinking...'
                : `Tap any column to drop ${turn === 1 ? 'Red' : 'Yellow'} disc`}
        </p>

        <div className="w-full max-w-[400px] aspect-[7/6] rounded-3xl bg-gradient-to-b from-[#2563EB] to-[#1D4ED8] border-4 border-[#60A5FA] p-2.5 shadow-[0_18px_45px_rgba(0,0,0,0.6),inset_0_3px_0_rgba(255,255,255,0.4)]">
          <div className="w-full h-full grid grid-cols-7 gap-1.5">
            {Array.from({ length: COLS }).map((_, col) => {
              const canDrop =
                !winner &&
                (isOnline ? online.canPlay && online.isMyTurn : !(mode === 'ai' && turn === 2)) &&
                getDropRow(board, col) !== -1;
              return (
                <button
                  key={col}
                  type="button"
                  disabled={!canDrop}
                  onMouseEnter={() => setHoverCol(col)}
                  onMouseLeave={() => setHoverCol(null)}
                  onClick={() => dropInColumn(col, turn)}
                  className={`h-full grid grid-rows-6 gap-1.5 rounded-xl p-0.5 transition-colors ${
                    canDrop && hoverCol === col ? 'bg-white/10' : ''
                  }`}
                  aria-label={`Drop disc in column ${col + 1}`}
                >
                  {Array.from({ length: ROWS }).map((__, row) => {
                    const val = board[row][col];
                    const highlight = isWinCell(row, col);
                    const isLatest = lastDrop?.[0] === row && lastDrop?.[1] === col;
                    return (
                      <div
                        key={row}
                        className={`w-full h-full rounded-full flex items-center justify-center shadow-[inset_0_4px_6px_rgba(0,0,0,0.65)] transition-all ${
                          val === 0
                            ? 'bg-[#091534]'
                            : val === 1
                              ? 'bg-gradient-to-b from-rose-400 via-rose-500 to-rose-700 border-2 border-rose-200'
                              : 'bg-gradient-to-b from-yellow-300 via-amber-400 to-amber-600 border-2 border-yellow-100'
                        } ${isLatest ? 'animate-pop' : ''} ${
                          highlight ? 'ring-3 ring-white scale-105 shadow-[0_0_16px_rgba(255,255,255,0.95)]' : ''
                        }`}
                      />
                    );
                  })}
                </button>
              );
            })}
          </div>
        </div>
      </main>

      {winner && !isOnline && (
        <div className="fixed inset-0 z-40 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#0F1E46] border-2 border-sky-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">
              {winner === 'draw'
                ? 'Draw Match!'
                : winner === '1'
                  ? 'Player 1 Wins!'
                  : mode === 'ai'
                    ? 'AI Bot Wins!'
                    : 'Player 2 Wins!'}
            </h2>
            <p className="text-xs text-sky-200/80">
              Scoreboard: Red {p1Wins} – {p2Wins} {mode === 'ai' ? 'Bot' : 'Yellow'}
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => resetMatch(mode)}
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
