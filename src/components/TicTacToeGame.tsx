import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  Cpu,
  History,
  Lightbulb,
  Menu,
  Palette,
  RotateCcw,
  Trophy,
  Undo2,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import {
  applyInfinityMove,
  applyUltimateMove,
  CellValue,
  checkGridWinner,
  checkMiniBoardWinner,
  chooseClassicAIMove,
  chooseInfinityAIMove,
  chooseNxNAIMove,
  chooseUltimateAIMove,
  createInfinityState,
  createUltimateState,
  getInfinityVanishingIndex,
  InfinityBoardState,
  Mark,
  TttDifficulty,
  TttVariant,
  UltimateBoardState,
} from '../utils/tttEngine';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface TicTacToeGameProps extends OnlineMultiplayerProps {
  hintsAvailable: number;
  onBack: () => void;
  onUseHint: () => boolean;
  onRequestHintAd: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number) => void;
}

type ThemeId = 'violet' | 'cyber' | 'royal';

const THEMES: Record<
  ThemeId,
  {
    name: string;
    bg: string;
    card: string;
    boardBg: string;
    gridLine: string;
    xColor: string;
    oColor: string;
    xGlow: string;
    oGlow: string;
    accentBtn: string;
  }
> = {
  violet: {
    name: 'Neon Violet',
    bg: 'bg-[#120726]',
    card: 'bg-[#1D0D3B]/90 border-purple-500/30',
    boardBg: 'bg-[#180A32] border-purple-500/40 shadow-[0_0_50px_rgba(139,92,246,0.22)]',
    gridLine: 'rgba(167, 139, 250, 0.55)',
    xColor: '#FF3D9A',
    oColor: '#22D3EE',
    xGlow: 'drop-shadow(0 0 10px rgba(255,61,154,0.65))',
    oGlow: 'drop-shadow(0 0 10px rgba(34,211,238,0.65))',
    accentBtn: 'bg-gradient-to-r from-fuchsia-600 to-purple-600 text-white shadow-[0_0_20px_rgba(217,70,239,0.45)]',
  },
  cyber: {
    name: 'Cyber Slate',
    bg: 'bg-[#090F1E]',
    card: 'bg-slate-900/90 border-cyan-500/25',
    boardBg: 'bg-[#0F172A] border-cyan-500/35 shadow-[0_0_45px_rgba(34,211,238,0.16)]',
    gridLine: 'rgba(56, 189, 248, 0.45)',
    xColor: '#F43F5E',
    oColor: '#38BDF8',
    xGlow: 'drop-shadow(0 0 8px rgba(244,63,94,0.6))',
    oGlow: 'drop-shadow(0 0 8px rgba(56,189,248,0.6))',
    accentBtn: 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_18px_rgba(6,182,212,0.4)]',
  },
  royal: {
    name: 'Royal Emerald',
    bg: 'bg-[#081A18]',
    card: 'bg-[#0E2623]/90 border-emerald-500/25',
    boardBg: 'bg-[#0B1F1C] border-emerald-400/35 shadow-[0_0_45px_rgba(16,185,129,0.18)]',
    gridLine: 'rgba(52, 211, 153, 0.45)',
    xColor: '#FBBF24',
    oColor: '#34D399',
    xGlow: 'drop-shadow(0 0 8px rgba(251,191,36,0.6))',
    oGlow: 'drop-shadow(0 0 8px rgba(52,211,153,0.6))',
    accentBtn: 'bg-gradient-to-r from-emerald-500 to-teal-600 text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.4)]',
  },
};

const MarkSvg: React.FC<{
  mark: Mark;
  color: string;
  glow: string;
  faded?: boolean;
  sizeClass?: string;
}> = ({ mark, color, glow, faded = false, sizeClass = 'w-[62%] h-[62%]' }) => {
  if (mark === 'X') {
    return (
      <svg
        viewBox="0 0 100 100"
        className={`${sizeClass} transition-all duration-200 ${faded ? 'opacity-40 scale-90 animate-pulse' : 'animate-pop'}`}
        style={{ filter: faded ? undefined : glow }}
      >
        <line x1="20" y1="20" x2="80" y2="80" stroke={color} strokeWidth="14" strokeLinecap="round" />
        <line x1="80" y1="20" x2="20" y2="80" stroke={color} strokeWidth="14" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 100 100"
      className={`${sizeClass} transition-all duration-200 ${faded ? 'opacity-40 scale-90 animate-pulse' : 'animate-pop'}`}
      style={{ filter: faded ? undefined : glow }}
    >
      <circle cx="50" cy="50" r="31" fill="none" stroke={color} strokeWidth="14" strokeLinecap="round" />
    </svg>
  );
};

interface UndoSnapshot {
  variant: TttVariant;
  gridBoard: CellValue[];
  gridTurn: Mark;
  infinityState: InfinityBoardState;
  ultimateState: UltimateBoardState;
}

export const TicTacToeGame: React.FC<TicTacToeGameProps> = ({
  hintsAvailable,
  onBack,
  onUseHint,
  onRequestHintAd,
  onMatchFinish,
  currentUserUid,
  currentPlayerAvatar,
  activeOnlineRoom,
  onReplaceOnlineRoom,
  onOpenFriends,
  onRecordOnlineResult,
}) => {
  const isOnlineMode = Boolean(activeOnlineRoom?.gameType === 'tictactoe' && currentUserUid);
  const [variant, setVariant] = useState<TttVariant>('classic');
  const [showMoreModes, setShowMoreModes] = useState(false);
  const [playMode, setPlayMode] = useState<'ai' | 'local'>('ai');
  const [difficulty, setDifficulty] = useState<TttDifficulty>('medium');
  const [playerSide, setPlayerSide] = useState<Mark>('X');
  const [themeId, setThemeId] = useState<ThemeId>('violet');
  const [menuOpen, setMenuOpen] = useState(false);

  const online = useOnlineMatch({
    initialRoom: isOnlineMode ? activeOnlineRoom : null,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnlineMode,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1, p2) => {
      onRecordOnlineResult?.(outcome, Math.max(p1, p2) * 100);
    },
  });

  // Classic (3x3), 5x5, 6x6 board state
  const gridSize = variant === '5x5' ? 5 : variant === '6x6' ? 6 : 3;
  const winLen = variant === '5x5' || variant === '6x6' ? 4 : 3;

  const [gridBoard, setGridBoard] = useState<CellValue[]>(Array(9).fill(null));
  const [gridTurn, setGridTurn] = useState<Mark>('X');

  // Infinity state
  const [infinityState, setInfinityState] = useState<InfinityBoardState>(() => createInfinityState('X'));

  // Ultimate 9-board state
  const [ultimateState, setUltimateState] = useState<UltimateBoardState>(() => createUltimateState('X'));

  // Undo history stack
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);

  const [scores, setScores] = useState({ X: 0, O: 0, draws: 0 });
  const [matchHistory, setMatchHistory] = useState<string[]>([]);
  const [hintCell, setHintCell] = useState<{ b: number; c: number } | null>(null);
  const [reported, setReported] = useState(false);

  const theme = THEMES[themeId];
  const effectivePlayerSide: Mark = isOnlineMode ? (online.isHost ? 'X' : 'O') : playerSide;
  const aiSide: Mark = effectivePlayerSide === 'X' ? 'O' : 'X';

  const gridResult = useMemo(() => {
    if (variant === 'classic') return checkMiniBoardWinner(gridBoard);
    if (variant === '5x5' || variant === '6x6') return checkGridWinner(gridBoard, gridSize, winLen);
    return { winner: null, line: null };
  }, [variant, gridBoard, gridSize, winLen]);

  const currentTurn: Mark =
    variant === 'infinity' ? infinityState.turn : variant === 'ultimate' ? ultimateState.turn : gridTurn;

  const winner: Mark | 'DRAW' | null =
    variant === 'infinity'
      ? infinityState.winner
      : variant === 'ultimate'
        ? ultimateState.macroWinner
        : gridResult.winner;

  const winLine: number[] | null =
    variant === 'infinity'
      ? infinityState.winLine
      : variant === 'ultimate'
        ? ultimateState.macroWinLine
        : gridResult.line;

  const vanishingIdx = variant === 'infinity' ? getInfinityVanishingIndex(infinityState) : null;

  const startFreshMatch = (targetVariant: TttVariant = variant, nextStartTurn: Mark = 'X') => {
    const newSize = targetVariant === '5x5' ? 5 : targetVariant === '6x6' ? 6 : 3;
    setGridBoard(Array<CellValue>(newSize * newSize).fill(null));
    setGridTurn(nextStartTurn);
    setInfinityState(createInfinityState(nextStartTurn));
    setUltimateState(createUltimateState(nextStartTurn));
    setUndoStack([]);
    setHintCell(null);
    setReported(false);
  };

  // Synchronize online board state from Firestore room
  useEffect(() => {
    if (!isOnlineMode || !online.room) return;
    const payload = online.room.statePayload as Record<string, unknown> | undefined;
    if (!payload || Object.keys(payload).length === 0) {
      setVariant('classic');
      setGridBoard(Array(9).fill(null));
      setGridTurn('X');
      setInfinityState(createInfinityState('X'));
      setUltimateState(createUltimateState('X'));
      setReported(false);
      return;
    }
    const nextVar = (payload.variant as TttVariant) || 'classic';
    setVariant(nextVar);
    if (nextVar === 'infinity' && payload.infinityState) {
      setInfinityState(payload.infinityState as InfinityBoardState);
    } else if (nextVar === 'ultimate' && payload.ultimateBoards && payload.ultimateMacroOwners) {
      const flatBoards = payload.ultimateBoards as CellValue[];
      const rebuiltBoards: CellValue[][] = [];
      for (let i = 0; i < 9; i++) {
        rebuiltBoards.push(flatBoards.slice(i * 9, i * 9 + 9));
      }
      setUltimateState({
        boards: rebuiltBoards,
        macroOwners: payload.ultimateMacroOwners as (Mark | 'DRAW' | null)[],
        activeBoard: (payload.activeBoard as number | null) ?? null,
        turn: (payload.turn as Mark) || 'X',
        macroWinner: (payload.macroWinner as Mark | 'DRAW' | null) ?? null,
        macroWinLine: (payload.macroWinLine as number[] | null) ?? null,
      });
    } else if (Array.isArray(payload.gridBoard)) {
      setGridBoard(payload.gridBoard as CellValue[]);
      setGridTurn((payload.gridTurn as Mark) || 'X');
    }
  }, [isOnlineMode, online.room]);

  const handleSelectVariant = (nextVar: TttVariant) => {
    if (isOnlineMode && !online.isHost) return;
    if (isOnlineMode && online.room && online.room.turnNumber > 0) return;
    soundEngine.playTap();
    setVariant(nextVar);
    startFreshMatch(nextVar, 'X');
    if (isOnlineMode && online.isHost) {
      const sz = nextVar === '5x5' ? 5 : nextVar === '6x6' ? 6 : 3;
      online.pushHostRealtimeState({
        statePayload: {
          variant: nextVar,
          gridBoard: Array(sz * sz).fill(null),
          gridTurn: 'X',
        },
        p1Score: online.room?.p1Score || 0,
        p2Score: online.room?.p2Score || 0,
        force: true,
      });
    }
  };

  const pushSnapshot = () => {
    setUndoStack((prev) => [
      ...prev.slice(-30),
      {
        variant,
        gridBoard: [...gridBoard],
        gridTurn,
        infinityState: {
          ...infinityState,
          board: [...infinityState.board],
          xQueue: [...infinityState.xQueue],
          oQueue: [...infinityState.oQueue],
        },
        ultimateState: {
          ...ultimateState,
          boards: ultimateState.boards.map((b) => [...b]),
          macroOwners: [...ultimateState.macroOwners],
        },
      },
    ]);
  };

  const handleUndo = () => {
    if (undoStack.length === 0 || winner) return;
    soundEngine.playTap();
    setHintCell(null);

    // In Bot mode, pop back to the last snapshot where it was the human's turn
    let idx = undoStack.length - 1;
    if (playMode === 'ai') {
      while (idx > 0) {
        const snap = undoStack[idx];
        const snapTurn =
          snap.variant === 'infinity'
            ? snap.infinityState.turn
            : snap.variant === 'ultimate'
              ? snap.ultimateState.turn
              : snap.gridTurn;
        if (snapTurn === playerSide) break;
        idx--;
      }
    }

    const chosen = undoStack[idx];
    setGridBoard(chosen.gridBoard);
    setGridTurn(chosen.gridTurn);
    setInfinityState(chosen.infinityState);
    setUltimateState(chosen.ultimateState);
    setUndoStack(undoStack.slice(0, idx));
  };

  // Record match conclusion
  useEffect(() => {
    if (!winner || reported) return;
    setReported(true);
    const label =
      variant === 'infinity'
        ? 'Infinity'
        : variant === '5x5'
          ? '5x5'
          : variant === '6x6'
            ? '6x6'
            : variant === 'ultimate'
              ? 'Ultimate'
              : 'Classic';

    if (winner === 'DRAW') {
      setScores((s) => ({ ...s, draws: s.draws + 1 }));
      setMatchHistory((h) => [`${label}: Draw`, ...h].slice(0, 10));
      if (!isOnlineMode) onMatchFinish('draw', 80);
    } else {
      soundEngine.playVictory();
      setScores((s) => ({ ...s, [winner]: s[winner] + 1 }));
      const who = isOnlineMode
        ? winner === effectivePlayerSide
          ? 'You won'
          : `${online.opponentName} won`
        : playMode === 'ai'
          ? winner === playerSide
            ? 'You won'
            : 'Bot won'
          : `${winner} won`;
      setMatchHistory((h) => [`${label}: ${who}`, ...h].slice(0, 10));
      if (!isOnlineMode) {
        if (playMode === 'ai') {
          onMatchFinish(winner === playerSide ? 'win' : 'loss', winner === playerSide ? 250 : 50);
        } else {
          onMatchFinish('win', 180);
        }
      }
    }
  }, [winner, reported, variant, playMode, playerSide, effectivePlayerSide, isOnlineMode, online.opponentName, onMatchFinish]);

  // Bot automated turn
  useEffect(() => {
    if (isOnlineMode || playMode !== 'ai' || winner || currentTurn !== aiSide) return;

    const timer = window.setTimeout(() => {
      if (variant === 'classic') {
        const idx = chooseClassicAIMove(gridBoard, aiSide, difficulty);
        if (idx >= 0) {
          soundEngine.playTap();
          setGridBoard((prev) => {
            const copy = [...prev];
            copy[idx] = aiSide;
            return copy;
          });
          setGridTurn(playerSide);
        }
      } else if (variant === '5x5' || variant === '6x6') {
        const idx = chooseNxNAIMove([...gridBoard], gridSize, winLen, aiSide, difficulty);
        if (idx >= 0) {
          soundEngine.playTap();
          setGridBoard((prev) => {
            const copy = [...prev];
            copy[idx] = aiSide;
            return copy;
          });
          setGridTurn(playerSide);
        }
      } else if (variant === 'infinity') {
        const idx = chooseInfinityAIMove(infinityState, aiSide, difficulty);
        if (idx >= 0) {
          const next = applyInfinityMove(infinityState, idx);
          if (next) {
            soundEngine.playTap();
            setInfinityState(next);
          }
        }
      } else {
        const move = chooseUltimateAIMove(ultimateState, aiSide, difficulty);
        if (move) {
          const next = applyUltimateMove(ultimateState, move.boardIdx, move.cellIdx);
          if (next) {
            soundEngine.playTap();
            setUltimateState(next);
          }
        }
      }
    }, 360);

    return () => clearTimeout(timer);
  }, [
    playMode,
    winner,
    currentTurn,
    aiSide,
    variant,
    gridBoard,
    gridSize,
    winLen,
    infinityState,
    ultimateState,
    difficulty,
    playerSide,
  ]);

  const handleGridCellClick = (idx: number) => {
    if (winner) return;
    if (isOnlineMode) {
      if (!online.canPlay || !online.isMyTurn || currentTurn !== effectivePlayerSide) return;
    } else if (playMode === 'ai' && currentTurn !== playerSide) {
      return;
    }

    if (variant === 'infinity') {
      if (infinityState.board[idx] !== null) return;
      if (!isOnlineMode) pushSnapshot();
      const next = applyInfinityMove(infinityState, idx);
      if (next) {
        soundEngine.playTap();
        setHintCell(null);
        setInfinityState(next);
        if (isOnlineMode && online.room) {
          const p1Score = online.room.p1Score + (next.winner === 'X' ? 1 : 0);
          const p2Score = online.room.p2Score + (next.winner === 'O' ? 1 : 0);
          const winnerUid = next.winner === 'X' ? online.room.hostUid : next.winner === 'O' ? online.room.guestUid : '';
          online.submitTurnMove({
            nextTurnUid: next.winner ? online.myUid : online.opponentUid,
            p1Score,
            p2Score,
            status: next.winner ? 'finished' : 'playing',
            winnerUid,
            statePayload: { variant: 'infinity', infinityState: next },
          });
        }
      }
      return;
    }

    if (gridBoard[idx] !== null) return;
    if (!isOnlineMode) pushSnapshot();
    soundEngine.playTap();
    setHintCell(null);
    const nextBoard = [...gridBoard];
    nextBoard[idx] = gridTurn;
    const nextTurn: Mark = gridTurn === 'X' ? 'O' : 'X';
    setGridBoard(nextBoard);
    setGridTurn(nextTurn);

    if (isOnlineMode && online.room) {
      const res = variant === 'classic' ? checkMiniBoardWinner(nextBoard) : checkGridWinner(nextBoard, gridSize, winLen);
      const isDraw = res.winner === 'DRAW';
      const p1Score = online.room.p1Score + (res.winner === 'X' ? 1 : 0);
      const p2Score = online.room.p2Score + (res.winner === 'O' ? 1 : 0);
      const winnerUid = isDraw
        ? 'draw'
        : res.winner === 'X'
          ? online.room.hostUid
          : res.winner === 'O'
            ? online.room.guestUid
            : '';
      online.submitTurnMove({
        nextTurnUid: res.winner ? online.myUid : online.opponentUid,
        p1Score,
        p2Score,
        status: res.winner ? 'finished' : 'playing',
        winnerUid,
        statePayload: { variant, gridBoard: nextBoard, gridTurn: nextTurn },
      });
    }
  };

  const handleUltimateCellClick = (boardIdx: number, cellIdx: number) => {
    if (winner) return;
    if (isOnlineMode) {
      if (!online.canPlay || !online.isMyTurn || ultimateState.turn !== effectivePlayerSide) return;
    } else if (playMode === 'ai' && ultimateState.turn !== playerSide) {
      return;
    }
    const next = applyUltimateMove(ultimateState, boardIdx, cellIdx);
    if (!next) {
      soundEngine.playError();
      return;
    }
    if (!isOnlineMode) pushSnapshot();
    soundEngine.playTap();
    setHintCell(null);
    setUltimateState(next);
    if (isOnlineMode && online.room) {
      const isDraw = next.macroWinner === 'DRAW';
      const p1Score = online.room.p1Score + (next.macroWinner === 'X' ? 1 : 0);
      const p2Score = online.room.p2Score + (next.macroWinner === 'O' ? 1 : 0);
      const winnerUid = isDraw
        ? 'draw'
        : next.macroWinner === 'X'
          ? online.room.hostUid
          : next.macroWinner === 'O'
            ? online.room.guestUid
            : '';
      online.submitTurnMove({
        nextTurnUid: next.macroWinner ? online.myUid : online.opponentUid,
        p1Score,
        p2Score,
        status: next.macroWinner ? 'finished' : 'playing',
        winnerUid,
        statePayload: {
          variant: 'ultimate',
          ultimateBoards: next.boards.flat(),
          ultimateMacroOwners: next.macroOwners,
          activeBoard: next.activeBoard,
          turn: next.turn,
          macroWinner: next.macroWinner,
          macroWinLine: next.macroWinLine,
        },
      });
    }
  };

  const handleHint = () => {
    if (winner || isOnlineMode) return;
    if (playMode === 'ai' && currentTurn !== playerSide) return;
    if (hintsAvailable <= 0) {
      onRequestHintAd();
      return;
    }

    let suggested: { b: number; c: number } | null = null;
    if (variant === 'classic') {
      const idx = chooseClassicAIMove(gridBoard, currentTurn, 'hard');
      if (idx >= 0) suggested = { b: 0, c: idx };
    } else if (variant === '5x5' || variant === '6x6') {
      const idx = chooseNxNAIMove([...gridBoard], gridSize, winLen, currentTurn, 'hard');
      if (idx >= 0) suggested = { b: 0, c: idx };
    } else if (variant === 'infinity') {
      const idx = chooseInfinityAIMove(infinityState, currentTurn, 'hard');
      if (idx >= 0) suggested = { b: 0, c: idx };
    } else {
      const mv = chooseUltimateAIMove(ultimateState, currentTurn, 'hard');
      if (mv) suggested = { b: mv.boardIdx, c: mv.cellIdx };
    }

    if (suggested && onUseHint()) {
      soundEngine.playTap();
      setHintCell(suggested);
    }
  };

  const cycleTheme = () => {
    soundEngine.playTap();
    const order: ThemeId[] = ['violet', 'cyber', 'royal'];
    setThemeId(order[(order.indexOf(themeId) + 1) % order.length]);
  };

  // Compute SVG winning strike-through coordinates for NxN grids (3x3, 5x5, 6x6, Infinity)
  const strikeCoords = useMemo(() => {
    if (!winLine || winLine.length < 2 || variant === 'ultimate') return null;
    const first = winLine[0];
    const last = winLine[winLine.length - 1];
    const r1 = Math.floor(first / gridSize);
    const c1 = first % gridSize;
    const r2 = Math.floor(last / gridSize);
    const c2 = last % gridSize;
    return {
      x1: ((c1 + 0.5) / gridSize) * 100,
      y1: ((r1 + 0.5) / gridSize) * 100,
      x2: ((c2 + 0.5) / gridSize) * 100,
      y2: ((r2 + 0.5) / gridSize) * 100,
    };
  }, [winLine, gridSize, variant]);

  const youMark = effectivePlayerSide;
  const oppMark: Mark = effectivePlayerSide === 'X' ? 'O' : 'X';
  const youScore = isOnlineMode
    ? (online.isHost ? online.room?.p1Score || 0 : online.room?.p2Score || 0)
    : scores[youMark];
  const oppScore = isOnlineMode
    ? (online.isHost ? online.room?.p2Score || 0 : online.room?.p1Score || 0)
    : scores[oppMark];

  const statusPrompt = winner
    ? winner === 'DRAW'
      ? 'Match Draw!'
      : isOnlineMode
        ? winner === effectivePlayerSide
          ? 'You Win!'
          : `${online.opponentName} Wins!`
        : playMode === 'ai'
          ? winner === playerSide
            ? 'You Win!'
            : 'Bot Wins!'
          : `Player ${winner} Wins!`
    : isOnlineMode
      ? !online.canPlay
        ? 'Connecting match...'
        : online.isMyTurn
          ? `Your Turn (${effectivePlayerSide})`
          : `${online.opponentName}'s Turn...`
      : variant === 'ultimate'
        ? ultimateState.activeBoard === null
          ? `${currentTurn}'s Turn · Any Board`
          : `${currentTurn}'s Turn · Board #${ultimateState.activeBoard + 1}`
        : variant === 'infinity'
          ? vanishingIdx !== null
            ? '4th mark removes oldest!'
            : 'Max 3 marks per player'
          : playMode === 'ai' && currentTurn === aiSide
            ? 'Bot thinking...'
            : 'Tap a square!';

  return (
    <div className={`w-full min-h-dvh lg:h-dvh lg:overflow-hidden flex flex-col text-white ${theme.bg} transition-colors duration-300`}>
      {isOnlineMode && (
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
      {/* Compact Arcade Top Header */}
      <header className="shrink-0 z-30 bg-black/30 backdrop-blur-md border-b border-white/10 px-3 sm:px-6 h-12 sm:h-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (isOnlineMode) {
                online.forfeitMatch();
                onReplaceOnlineRoom?.(null);
              }
              onBack();
            }}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/15 border border-white/10"
            aria-label="Back to Home"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={cycleTheme}
            className="min-h-[38px] px-3 rounded-xl bg-white/5 hover:bg-white/15 border border-amber-400/50 text-xs font-bold flex items-center gap-1.5 text-amber-200"
            title={`Theme: ${theme.name}`}
          >
            <Palette className="w-4 h-4 text-amber-400" />
            <span>Style</span>
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/15 border border-white/10"
            aria-label="Match History & Rules"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>

        <h1 className="text-sm sm:text-base font-extrabold tracking-tight hidden sm:block">
          Tic Tac Toe <span className="text-purple-300">Ultimate</span>
        </h1>

        {!isOnlineMode && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playTap();
              startFreshMatch();
            }}
            className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New Round</span>
          </button>
        )}
      </header>

      {/* Main Poki 3-Column Layout (Stacks cleanly on mobile) */}
      <main className="flex-1 lg:min-h-0 w-full px-3 sm:px-6 py-2 flex flex-col lg:grid lg:grid-cols-[240px_minmax(0,1fr)_250px] items-center lg:items-stretch gap-3">
        {/* Left Column: Scoreboard + Action Buttons */}
        <section className="w-full lg:w-auto flex flex-col justify-between gap-3">
          <div className="grid grid-cols-3 lg:grid-cols-1 gap-2">
            {/* You Card */}
            <button
              type="button"
              disabled={isOnlineMode}
              onClick={() => {
                if (isOnlineMode) return;
                soundEngine.playTap();
                const nextSide: Mark = playerSide === 'X' ? 'O' : 'X';
                setPlayerSide(nextSide);
                startFreshMatch(variant, 'X');
              }}
              className={`rounded-2xl p-2.5 sm:p-3 border transition-all text-left flex items-center justify-between ${
                currentTurn === youMark && !winner
                  ? `${theme.card} ring-2 ring-pink-500/70 shadow-[0_0_20px_rgba(236,72,153,0.25)]`
                  : `${theme.card} opacity-85 hover:opacity-100`
              }`}
              title={isOnlineMode ? online.myName : 'Tap to swap X / O'}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 flex items-center justify-center shrink-0">
                  <MarkSvg
                    mark={youMark}
                    color={youMark === 'X' ? theme.xColor : theme.oColor}
                    glow={youMark === 'X' ? theme.xGlow : theme.oGlow}
                    sizeClass="w-6 h-6"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold flex items-center gap-1 truncate">
                    <span>{isOnlineMode ? online.myName : playMode === 'ai' ? 'You' : `P1 (${youMark})`}</span>
                    {!isOnlineMode && <ArrowLeftRight className="w-3 h-3 text-white/50 shrink-0" />}
                  </p>
                </div>
              </div>
              <span className="text-xl font-black tabular-nums">{youScore}</span>
            </button>

            {/* Draws Card */}
            <div className="rounded-2xl px-3 py-2 border border-white/10 bg-black/25 flex items-center justify-between lg:justify-center gap-2">
              <span className="text-xs font-bold text-slate-300">Draws</span>
              <span className="text-lg font-black tabular-nums text-white">{scores.draws}</span>
            </div>

            {/* Opponent Card */}
            <div
              className={`rounded-2xl p-2.5 sm:p-3 border flex items-center justify-between ${
                currentTurn === oppMark && !winner
                  ? `${theme.card} ring-2 ring-cyan-400/70 shadow-[0_0_20px_rgba(34,211,238,0.25)]`
                  : `${theme.card} opacity-85`
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 flex items-center justify-center shrink-0">
                  <MarkSvg
                    mark={oppMark}
                    color={oppMark === 'X' ? theme.xColor : theme.oColor}
                    glow={oppMark === 'X' ? theme.xGlow : theme.oGlow}
                    sizeClass="w-6 h-6"
                  />
                </div>
                <span className="text-xs font-extrabold truncate">
                  {isOnlineMode ? online.opponentName : playMode === 'ai' ? 'Bot' : `P2 (${oppMark})`}
                </span>
              </div>
              <span className="text-xl font-black tabular-nums">{oppScore}</span>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-center text-sm font-black tracking-tight text-white/95 drop-shadow">
              {statusPrompt}
            </p>
            {!isOnlineMode && (
              <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={handleHint}
                  disabled={Boolean(winner)}
                  className="min-h-[44px] rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 hover:brightness-105 disabled:opacity-45 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition-transform"
                >
                  <Lightbulb className="w-4 h-4" />
                  <span>Hint ({hintsAvailable})</span>
                </button>
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={undoStack.length === 0 || Boolean(winner)}
                  className="min-h-[44px] rounded-2xl bg-amber-950/60 hover:bg-amber-900/70 disabled:opacity-40 border border-amber-400/35 text-amber-200 font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
                >
                  <Undo2 className="w-4 h-4" />
                  <span>Undo</span>
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Center: Main Neon Game Board */}
        <section className="w-full flex flex-col items-center justify-center lg:h-full lg:min-h-0 gap-2">
          <div className="lg-game-stage w-full flex justify-center">
          {variant === 'ultimate' ? (
            <div
              className={`lg-fit-square w-full aspect-square rounded-3xl border-2 p-2.5 sm:p-3 grid grid-cols-3 gap-2 ${theme.boardBg}`}
            >
              {ultimateState.boards.map((subBoard, bIdx) => {
                const owner = ultimateState.macroOwners[bIdx];
                const isForced =
                  !winner &&
                  owner === null &&
                  (ultimateState.activeBoard === null || ultimateState.activeBoard === bIdx);
                const isMacroWinCell = ultimateState.macroWinLine?.includes(bIdx);

                return (
                  <div
                    key={bIdx}
                    className={`relative rounded-xl p-1 grid grid-cols-3 gap-1 transition-all ${
                      isMacroWinCell
                        ? 'bg-emerald-500/25 ring-2 ring-emerald-400'
                        : isForced
                          ? 'bg-white/10 ring-2 ring-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.28)]'
                          : 'bg-black/30 opacity-75'
                    }`}
                  >
                    {subBoard.map((cell, cIdx) => {
                      const isHint = hintCell?.b === bIdx && hintCell?.c === cIdx;
                      return (
                        <button
                          key={cIdx}
                          type="button"
                          disabled={!isForced || cell !== null}
                          onClick={() => handleUltimateCellClick(bIdx, cIdx)}
                          className={`aspect-square rounded-md flex items-center justify-center transition-colors ${
                            isHint
                              ? 'bg-amber-400/35 ring-2 ring-amber-300'
                              : 'bg-white/5 hover:bg-white/15'
                          }`}
                        >
                          {cell && (
                            <MarkSvg
                              mark={cell}
                              color={cell === 'X' ? theme.xColor : theme.oColor}
                              glow={cell === 'X' ? theme.xGlow : theme.oGlow}
                              sizeClass="w-[75%] h-[75%]"
                            />
                          )}
                        </button>
                      );
                    })}

                    {owner && (
                      <div className="absolute inset-0 rounded-xl bg-black/65 backdrop-blur-[1px] flex items-center justify-center">
                        {owner === 'DRAW' ? (
                          <span className="text-lg font-black text-slate-300">—</span>
                        ) : (
                          <MarkSvg
                            mark={owner}
                            color={owner === 'X' ? theme.xColor : theme.oColor}
                            glow={owner === 'X' ? theme.xGlow : theme.oGlow}
                            sizeClass="w-[58%] h-[58%]"
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              className={`lg-fit-square w-full aspect-square relative rounded-3xl border-2 p-4 sm:p-5 ${theme.boardBg}`}
            >
              {/* Glowing Grid Divider Lines */}
              <svg
                viewBox="0 0 100 100"
                className="absolute inset-4 sm:inset-5 w-[calc(100%-2rem)] sm:w-[calc(100%-2.5rem)] h-[calc(100%-2rem)] sm:h-[calc(100%-2.5rem)] pointer-events-none"
              >
                {Array.from({ length: gridSize - 1 }).map((_, idx) => {
                  const pos = ((idx + 1) / gridSize) * 100;
                  return (
                    <React.Fragment key={idx}>
                      <line
                        x1={pos}
                        y1={2}
                        x2={pos}
                        y2={98}
                        stroke={theme.gridLine}
                        strokeWidth={gridSize === 3 ? 1.2 : 0.7}
                        strokeLinecap="round"
                      />
                      <line
                        x1={2}
                        y1={pos}
                        x2={98}
                        y2={pos}
                        stroke={theme.gridLine}
                        strokeWidth={gridSize === 3 ? 1.2 : 0.7}
                        strokeLinecap="round"
                      />
                    </React.Fragment>
                  );
                })}
                {strikeCoords && (
                  <line
                    x1={strikeCoords.x1}
                    y1={strikeCoords.y1}
                    x2={strikeCoords.x2}
                    y2={strikeCoords.y2}
                    stroke="#FFFFFF"
                    strokeWidth={gridSize === 3 ? 3 : 2}
                    strokeLinecap="round"
                    style={{ filter: 'drop-shadow(0 0 8px rgba(255,255,255,0.95))' }}
                  />
                )}
              </svg>

              {/* Cells */}
              <div
                className="relative w-full h-full grid"
                style={{
                  gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${gridSize}, minmax(0, 1fr))`,
                }}
              >
                {Array.from({ length: gridSize * gridSize }).map((_, idx) => {
                  const cell = variant === 'infinity' ? infinityState.board[idx] : gridBoard[idx];
                  const isWin = winLine?.includes(idx);
                  const isHint = hintCell?.c === idx;
                  const isVanishing = vanishingIdx === idx;

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleGridCellClick(idx)}
                      className={`relative flex items-center justify-center rounded-xl transition-all active:scale-95 ${
                        isWin
                          ? 'bg-white/10'
                          : isHint
                            ? 'bg-amber-400/20 ring-2 ring-amber-300'
                            : 'hover:bg-white/[0.04]'
                      }`}
                      aria-label={`Square ${idx + 1}`}
                    >
                      {cell && (
                        <MarkSvg
                          mark={cell}
                          color={cell === 'X' ? theme.xColor : theme.oColor}
                          glow={cell === 'X' ? theme.xGlow : theme.oGlow}
                          faded={isVanishing}
                          sizeClass={gridSize === 3 ? 'w-[60%] h-[60%]' : 'w-[70%] h-[70%]'}
                        />
                      )}
                      {isVanishing && (
                        <span className="absolute bottom-0.5 text-[9px] font-bold text-amber-300/90 pointer-events-none">
                          next out
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          </div>

          {winner && !isOnlineMode && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playTap();
                startFreshMatch();
              }}
              className="shrink-0 px-7 min-h-[44px] rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-black text-sm shadow-lg active:scale-95 transition-transform"
            >
              Play Again
            </button>
          )}
        </section>

        {/* Right Column: Mode, Play Against & Level Selector */}
        <section className="w-full lg:w-auto flex flex-col justify-center gap-4">
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-purple-300/80">Mode</p>
            <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
              {(
                [
                  { id: 'classic', label: 'Classic' },
                  { id: 'infinity', label: 'Infinity', badge: 'NEW' },
                  { id: '5x5', label: '5x5' },
                  { id: '6x6', label: '6x6' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectVariant(m.id)}
                  className={`relative min-h-[40px] px-3 rounded-xl font-extrabold text-xs flex items-center justify-center transition-all ${
                    variant === m.id
                      ? theme.accentBtn
                      : `${theme.card} border text-white/85 hover:bg-white/10`
                  }`}
                >
                  <span>{m.label}</span>
                  {'badge' in m && m.badge && (
                    <span className="absolute -top-1.5 right-2 px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black shadow">
                      {m.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowMoreModes((s) => !s)}
              className={`w-full min-h-[40px] px-3 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1 border transition-all ${
                variant === 'ultimate' ? theme.accentBtn : `${theme.card} text-white/85 hover:bg-white/10`
              }`}
            >
              <span>{variant === 'ultimate' ? 'Ultimate 9-Board' : 'More'}</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showMoreModes ? 'rotate-180' : ''}`} />
            </button>

            {showMoreModes && (
              <button
                type="button"
                onClick={() => {
                  handleSelectVariant('ultimate');
                  setShowMoreModes(false);
                }}
                className={`w-full min-h-[38px] px-3 rounded-xl text-xs font-bold border ${
                  variant === 'ultimate'
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                    : 'bg-black/35 border-white/15 text-white/80 hover:bg-white/10'
                }`}
              >
                Ultimate 9-Board (Forced Rule)
              </button>
            )}
          </div>

          {/* Play Against */}
          {!isOnlineMode && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-purple-300/80">Play Against</p>
              <div className={`grid grid-cols-3 p-1 rounded-xl border gap-1 ${theme.card}`}>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playTap();
                    setPlayMode('ai');
                    startFreshMatch();
                  }}
                  className={`min-h-[34px] rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 ${
                    playMode === 'ai' ? 'bg-cyan-400 text-slate-950 shadow' : 'text-white/75'
                  }`}
                >
                  <Cpu className="w-3.5 h-3.5" />
                  <span>Bot</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playTap();
                    setPlayMode('local');
                    startFreshMatch();
                  }}
                  className={`min-h-[34px] rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 ${
                    playMode === 'local' ? 'bg-cyan-400 text-slate-950 shadow' : 'text-white/75'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>2P</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playTap();
                    onOpenFriends?.();
                  }}
                  className="min-h-[34px] rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/35"
                >
                  <Wifi className="w-3.5 h-3.5" />
                  <span>Online</span>
                </button>
              </div>
            </div>
          )}

          {/* AI Difficulty */}
          {!isOnlineMode && playMode === 'ai' && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-purple-300/80">Level</p>
              <div className={`grid grid-cols-3 p-1 rounded-xl border ${theme.card}`}>
                {(['easy', 'medium', 'hard'] as TttDifficulty[]).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => {
                      soundEngine.playTap();
                      setDifficulty(lvl);
                    }}
                    className={`min-h-[32px] rounded-lg text-xs font-bold capitalize ${
                      difficulty === lvl ? 'bg-emerald-400 text-slate-950 shadow' : 'text-white/75'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Match History & Mode Rules Drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#1A0D35] border border-purple-500/40 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black flex items-center gap-2">
                <History className="w-4 h-4 text-cyan-400" />
                <span>Modes & Match History</span>
              </h2>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-purple-100/85 space-y-1.5 bg-black/30 rounded-2xl p-3 border border-white/10">
              <p><strong>Classic:</strong> Standard 3x3 — get 3 in a row.</p>
              <p><strong>Infinity:</strong> Max 3 active marks per player; your 4th placement removes your oldest mark so draws never happen.</p>
              <p><strong>5x5 & 6x6:</strong> Larger tactical grids — connect 4 in a row to win.</p>
              <p><strong>Ultimate 9-Board:</strong> Win 3 mini-boards in a line; each cell sends your opponent to that corresponding mini-board.</p>
            </div>

            <div>
              <p className="text-xs font-bold text-purple-300 mb-2 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                <span>Recent Matches</span>
              </p>
              {matchHistory.length === 0 ? (
                <p className="text-xs text-white/50">No completed matches yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {matchHistory.map((item, i) => (
                    <span key={i} className="px-2.5 py-1 rounded-lg bg-white/10 text-xs">
                      {item}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
