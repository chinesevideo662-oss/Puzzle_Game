import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  ChevronLeft,
  Cpu,
  Flag,
  Lightbulb,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Star,
  Timer,
  Trophy,
  Undo2,
  Users,
  Wifi,
} from 'lucide-react';
import {
  applyChessMove,
  ChessDifficulty,
  ChessGameState,
  ChessMove,
  ChessPiece,
  chooseChessAIMove,
  createInitialChessState,
  getChessOutcome,
  getLegalMovesForSquare,
  PieceColor,
  PieceType,
} from '../utils/chessEngine';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { ChessPieceSvg } from './ChessPieceSvg';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface ChessProGameProps extends OnlineMultiplayerProps {
  hintsAvailable: number;
  onBack: () => void;
  onUseHint: () => boolean;
  onRequestHintAd: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

function serializeChessState(s: ChessGameState, lastMove: { fromR: number; fromC: number; toR: number; toC: number } | null) {
  return {
    flatBoard: s.board.flat().map((p) => (p ? `${p.color}${p.type}` : '')),
    turn: s.turn,
    castling: s.castling,
    enPassant: s.enPassant ? [s.enPassant.row, s.enPassant.col] : null,
    halfMoveClock: s.halfMoveClock,
    fullMoveNumber: s.fullMoveNumber,
    history: s.history.slice(-60),
    capturedByW: s.capturedByW.map((p) => `${p.color}${p.type}`),
    capturedByB: s.capturedByB.map((p) => `${p.color}${p.type}`),
    lastMove: lastMove ? [lastMove.fromR, lastMove.fromC, lastMove.toR, lastMove.toC] : null,
  };
}

function deserializeChessState(payload: Record<string, unknown>): {
  state: ChessGameState;
  lastMove: { fromR: number; fromC: number; toR: number; toC: number } | null;
} | null {
  if (!Array.isArray(payload.flatBoard) || payload.flatBoard.length !== 64) return null;
  const parsePiece = (code: string): ChessPiece | null => {
    if (!code || code.length < 2) return null;
    return { color: code[0] as PieceColor, type: code[1] as PieceType };
  };
  const board: (ChessPiece | null)[][] = [];
  const flat = payload.flatBoard as string[];
  for (let r = 0; r < 8; r++) {
    board.push(flat.slice(r * 8, (r + 1) * 8).map(parsePiece));
  }
  const ep = Array.isArray(payload.enPassant) && payload.enPassant.length === 2
    ? { row: Number(payload.enPassant[0]), col: Number(payload.enPassant[1]) }
    : null;
  const lmArr = Array.isArray(payload.lastMove) && payload.lastMove.length === 4 ? (payload.lastMove as number[]) : null;
  return {
    state: {
      board,
      turn: (payload.turn as PieceColor) || 'w',
      castling: (payload.castling as ChessGameState['castling']) || { wK: true, wQ: true, bK: true, bQ: true },
      enPassant: ep,
      halfMoveClock: Number(payload.halfMoveClock || 0),
      fullMoveNumber: Number(payload.fullMoveNumber || 1),
      history: Array.isArray(payload.history) ? (payload.history as string[]) : [],
      capturedByW: Array.isArray(payload.capturedByW)
        ? ((payload.capturedByW as string[]).map(parsePiece).filter(Boolean) as ChessPiece[])
        : [],
      capturedByB: Array.isArray(payload.capturedByB)
        ? ((payload.capturedByB as string[]).map(parsePiece).filter(Boolean) as ChessPiece[])
        : [],
    },
    lastMove: lmArr ? { fromR: lmArr[0], fromC: lmArr[1], toR: lmArr[2], toC: lmArr[3] } : null,
  };
}

interface ChessBotSpec {
  id: string;
  name: string;
  elo: number;
  tier: string;
  difficulty: ChessDifficulty;
  badgeColor: string;
  pieceIcon: PieceType;
}

const CHESS_BOTS: ChessBotSpec[] = [
  { id: 'pebble', name: 'Pebble', elo: 400, tier: 'Newcomer', difficulty: 'easy', badgeColor: '#3B82F6', pieceIcon: 'p' },
  { id: 'sunny', name: 'Sunny', elo: 600, tier: 'Newcomer', difficulty: 'easy', badgeColor: '#F59E0B', pieceIcon: 'p' },
  { id: 'knightly', name: 'Knightly', elo: 800, tier: 'Beginner', difficulty: 'easy', badgeColor: '#F43F5E', pieceIcon: 'n' },
  { id: 'belle', name: 'Bishop Belle', elo: 1000, tier: 'Beginner', difficulty: 'medium', badgeColor: '#8B5CF6', pieceIcon: 'b' },
  { id: 'mint', name: 'Cheerful Mint', elo: 1200, tier: 'Casual', difficulty: 'medium', badgeColor: '#10B981', pieceIcon: 'n' },
  { id: 'rookford', name: 'Rookford', elo: 1400, tier: 'Club', difficulty: 'medium', badgeColor: '#D97706', pieceIcon: 'r' },
  { id: 'cobalt', name: 'Castle Guard', elo: 1600, tier: 'Club', difficulty: 'hard', badgeColor: '#EC4899', pieceIcon: 'b' },
  { id: 'maestro', name: 'Maestro', elo: 1800, tier: 'Master', difficulty: 'hard', badgeColor: '#0EA5E9', pieceIcon: 'r' },
  { id: 'clara', name: 'Queen Clara', elo: 2000, tier: 'Master', difficulty: 'hard', badgeColor: '#84CC16', pieceIcon: 'q' },
  { id: 'viktor', name: 'Apex King', elo: 2200, tier: 'Grandmaster', difficulty: 'hard', badgeColor: '#EAB308', pieceIcon: 'k' },
];

type BoardThemeKey = 'classic' | 'walnut' | 'ocean';
const BOARD_THEMES: Record<BoardThemeKey, { label: string; light: string; dark: string; highlight: string }> = {
  classic: { label: 'Tournament Green', light: '#EEEED2', dark: '#769656', highlight: '#BACA44' },
  walnut: { label: 'Warm Walnut', light: '#F0D9B5', dark: '#B58863', highlight: '#CDD26A' },
  ocean: { label: 'Ocean Slate', light: '#DEE3E6', dark: '#8CA2AD', highlight: '#7FC4DD' },
};

const PIECE_MAT: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const CHESS_BOT_STARS_KEY = 'puzzles_chess_bot_stars_v2';
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

export const ChessProGame: React.FC<ChessProGameProps> = ({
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
  const isOnline = Boolean(activeOnlineRoom?.gameType === 'chess' && currentUserUid);
  const [phase, setPhase] = useState<'lobby' | 'playing'>(isOnline ? 'playing' : 'lobby');
  const [playMode, setPlayMode] = useState<'bots' | 'local'>('bots');
  const [selectedBot, setSelectedBot] = useState<ChessBotSpec>(CHESS_BOTS[0]);
  const [sidePref, setSidePref] = useState<'w' | 'random' | 'b'>('w');
  const [humanColor, setHumanColor] = useState<PieceColor>('w');
  const [boardTheme, setBoardTheme] = useState<BoardThemeKey>('classic');
  const [showThemePicker, setShowThemePicker] = useState(false);

  const [timerMinutes, setTimerMinutes] = useState<number>(10);
  const [whiteTime, setWhiteTime] = useState<number>(600);
  const [blackTime, setBlackTime] = useState<number>(600);
  const [timedOutWinner, setTimedOutWinner] = useState<PieceColor | null>(null);
  const [resignedWinner, setResignedWinner] = useState<PieceColor | null>(null);
  const [paused, setPaused] = useState(false);

  const [botStars, setBotStars] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(CHESS_BOT_STARS_KEY);
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });

  const [gameState, setGameState] = useState<ChessGameState>(() => createInitialChessState());
  const [undoStack, setUndoStack] = useState<ChessGameState[]>([]);
  const [lastMove, setLastMove] = useState<{ fromR: number; fromC: number; toR: number; toC: number } | null>(null);
  const [selected, setSelected] = useState<{ row: number; col: number } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<ChessMove | null>(null);
  const [hintMove, setHintMove] = useState<ChessMove | null>(null);
  const [aiThinking, setAiThinking] = useState(false);

  // Pointer Drag-and-Drop state (works cleanly on mobile touch + desktop mouse)
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [dragState, setDragState] = useState<{
    fromRow: number;
    fromCol: number;
    piece: { color: PieceColor; type: PieceType };
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);

  const startTimeRef = useRef<number>(Date.now());
  const reportedRef = useRef<boolean>(false);

  const online = useOnlineMatch({
    initialRoom: isOnline ? activeOnlineRoom : null,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1, p2) => {
      onRecordOnlineResult?.(outcome, Math.max(p1, p2) * 300);
    },
  });

  const myOnlineColor: PieceColor = online.isHost ? 'w' : 'b';

  useEffect(() => {
    if (!isOnline || !online.room) return;
    setPhase('playing');
    const payload = online.room.statePayload as Record<string, unknown> | undefined;
    if (!payload || !Array.isArray(payload.flatBoard)) {
      setGameState(createInitialChessState());
      setLastMove(null);
      setSelected(null);
      setTimedOutWinner(null);
      setResignedWinner(null);
      return;
    }
    const parsed = deserializeChessState(payload);
    if (parsed) {
      setGameState(parsed.state);
      setLastMove(parsed.lastMove);
      setSelected(null);
    }
  }, [isOnline, online.room]);

  const outcome = useMemo(() => getChessOutcome(gameState), [gameState]);
  const flipped = isOnline ? !online.isHost : playMode === 'bots' && humanColor === 'b';
  const botColor: PieceColor = humanColor === 'w' ? 'b' : 'w';

  const legalMovesForSelected = useMemo(
    () => (selected ? getLegalMovesForSquare(gameState, selected.row, selected.col) : []),
    [gameState, selected]
  );

  // Persist bot stars
  useEffect(() => {
    try {
      localStorage.setItem(CHESS_BOT_STARS_KEY, JSON.stringify(botStars));
    } catch {
      // Ignore storage error
    }
  }, [botStars]);

  // Countdown Timer
  useEffect(() => {
    if (phase !== 'playing' || paused || timerMinutes <= 0 || outcome.status !== 'playing' || timedOutWinner || resignedWinner) {
      return;
    }
    const id = window.setInterval(() => {
      if (gameState.turn === 'w') {
        setWhiteTime((t) => {
          if (t <= 1) {
            setTimedOutWinner('b');
            return 0;
          }
          return t - 1;
        });
      } else {
        setBlackTime((t) => {
          if (t <= 1) {
            setTimedOutWinner('w');
            return 0;
          }
          return t - 1;
        });
      }
    }, 1000);
    return () => clearInterval(id);
  }, [phase, paused, timerMinutes, gameState.turn, outcome.status, timedOutWinner, resignedWinner]);

  // Report completion once
  useEffect(() => {
    if (isOnline || phase !== 'playing' || reportedRef.current) return;
    const endWinner = timedOutWinner || resignedWinner || (outcome.status === 'checkmate' ? outcome.winner : null);

    if (endWinner) {
      reportedRef.current = true;
      const dur = Math.max(10, Math.round((Date.now() - startTimeRef.current) / 1000));
      soundEngine.playVictory();
      if (playMode === 'bots') {
        const humanWon = endWinner === humanColor;
        if (humanWon) {
          const stars = gameState.fullMoveNumber <= 30 ? 3 : gameState.fullMoveNumber <= 50 ? 2 : 1;
          setBotStars((prev) => ({
            ...prev,
            [selectedBot.id]: Math.max(prev[selectedBot.id] || 0, stars),
          }));
        }
        onMatchFinish(humanWon ? 'win' : 'loss', humanWon ? Math.round(selectedBot.elo * 0.6) : 60, dur);
      } else {
        onMatchFinish('win', 300, dur);
      }
    } else if (outcome.status === 'stalemate' || outcome.status === 'draw') {
      reportedRef.current = true;
      const dur = Math.max(10, Math.round((Date.now() - startTimeRef.current) / 1000));
      onMatchFinish('draw', 150, dur);
    }
  }, [
    isOnline,
    phase,
    outcome,
    timedOutWinner,
    resignedWinner,
    playMode,
    humanColor,
    selectedBot,
    gameState.fullMoveNumber,
    onMatchFinish,
  ]);

  // Bot Turn Execution
  useEffect(() => {
    if (
      isOnline ||
      phase !== 'playing' ||
      paused ||
      playMode !== 'bots' ||
      gameState.turn !== botColor ||
      outcome.status !== 'playing' ||
      timedOutWinner ||
      resignedWinner
    ) {
      return;
    }

    setAiThinking(true);
    const t = window.setTimeout(() => {
      const aiMove = chooseChessAIMove(gameState, selectedBot.difficulty);
      if (aiMove) {
        if (aiMove.captured) soundEngine.playPop(2);
        else soundEngine.playTap();
        setUndoStack((prev) => [...prev, gameState]);
        setGameState(applyChessMove(gameState, aiMove));
        setLastMove({ fromR: aiMove.fromRow, fromC: aiMove.fromCol, toR: aiMove.toRow, toC: aiMove.toCol });
      }
      setAiThinking(false);
    }, 340);

    return () => clearTimeout(t);
  }, [isOnline, phase, paused, playMode, gameState, botColor, selectedBot.difficulty, outcome.status, timedOutWinner, resignedWinner]);

  const startNewMatch = (targetMode: 'bots' | 'local' = playMode, mins = timerMinutes) => {
    soundEngine.playTap();
    const resolvedSide: PieceColor =
      targetMode === 'local' ? 'w' : sidePref === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : sidePref;
    setPlayMode(targetMode);
    setHumanColor(resolvedSide);
    setGameState(createInitialChessState());
    setUndoStack([]);
    setSelected(null);
    setLastMove(null);
    setHintMove(null);
    setPendingPromotion(null);
    setTimedOutWinner(null);
    setResignedWinner(null);
    setPaused(false);
    setWhiteTime(mins * 60);
    setBlackTime(mins * 60);
    startTimeRef.current = Date.now();
    reportedRef.current = false;
    setPhase('playing');
  };

  const executeMove = (move: ChessMove) => {
    if (move.captured) soundEngine.playPop(2);
    else soundEngine.playTap();
    const nextState = applyChessMove(gameState, move);
    const nextLast = { fromR: move.fromRow, fromC: move.fromCol, toR: move.toRow, toC: move.toCol };
    setUndoStack((prev) => [...prev, gameState]);
    setGameState(nextState);
    setLastMove(nextLast);
    setSelected(null);
    setHintMove(null);

    if (isOnline && online.room) {
      const nextOutcome = getChessOutcome(nextState);
      const finished = nextOutcome.status !== 'playing';
      const winnerUid =
        nextOutcome.status === 'checkmate'
          ? nextOutcome.winner === 'w'
            ? online.room.hostUid
            : online.room.guestUid
          : nextOutcome.status === 'stalemate' || nextOutcome.status === 'draw'
            ? 'draw'
            : '';
      const p1Score = online.room.p1Score + (nextOutcome.status === 'checkmate' && nextOutcome.winner === 'w' ? 1 : 0);
      const p2Score = online.room.p2Score + (nextOutcome.status === 'checkmate' && nextOutcome.winner === 'b' ? 1 : 0);
      online.submitTurnMove({
        nextTurnUid: finished ? online.myUid : online.opponentUid,
        p1Score,
        p2Score,
        status: finished ? 'finished' : 'playing',
        winnerUid,
        statePayload: serializeChessState(nextState, nextLast),
      });
    }
  };

  const trySquareMoveOrSelect = (r: number, c: number) => {
    if (phase !== 'playing' || paused || outcome.status !== 'playing' || timedOutWinner || resignedWinner || aiThinking) {
      return;
    }
    if (isOnline) {
      if (!online.canPlay || !online.isMyTurn || gameState.turn !== myOnlineColor) return;
    } else if (playMode === 'bots' && gameState.turn !== humanColor) {
      return;
    }

    const matching = legalMovesForSelected.filter((m) => m.toRow === r && m.toCol === c);
    if (matching.length > 0) {
      if (matching.some((m) => m.promotion)) {
        setPendingPromotion(matching[0]);
      } else {
        executeMove(matching[0]);
      }
      return;
    }

    const piece = gameState.board[r][c];
    if (piece && piece.color === gameState.turn) {
      soundEngine.playTap();
      setSelected({ row: r, col: c });
    } else {
      setSelected(null);
    }
  };

  const boardCellFromPoint = (clientX: number, clientY: number): { r: number; c: number } | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    const visCol = Math.min(7, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 8)));
    const visRow = Math.min(7, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 8)));
    return {
      r: flipped ? 7 - visRow : visRow,
      c: flipped ? 7 - visCol : visCol,
    };
  };

  useEffect(() => {
    if (!dragState) return;
    const onMove = (e: PointerEvent) => {
      setDragState((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY, moved: true } : null));
    };
    const onUp = (e: PointerEvent) => {
      const dropCell = boardCellFromPoint(e.clientX, e.clientY);
      const fromR = dragState.fromRow;
      const fromC = dragState.fromCol;
      setDragState(null);

      if (dropCell && (dropCell.r !== fromR || dropCell.c !== fromC)) {
        const moves = getLegalMovesForSquare(gameState, fromR, fromC).filter(
          (m) => m.toRow === dropCell.r && m.toCol === dropCell.c
        );
        if (moves.length > 0) {
          if (moves.some((m) => m.promotion)) setPendingPromotion(moves[0]);
          else executeMove(moves[0]);
        }
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  });

  const handleUndo = () => {
    if (undoStack.length === 0 || aiThinking || paused) return;
    soundEngine.playTap();
    const stepsBack = playMode === 'bots' && gameState.turn === humanColor && undoStack.length >= 2 ? 2 : 1;
    const idx = Math.max(0, undoStack.length - stepsBack);
    setGameState(undoStack[idx]);
    setUndoStack((prev) => prev.slice(0, idx));
    setSelected(null);
    setHintMove(null);
    setLastMove(null);
    setTimedOutWinner(null);
    setResignedWinner(null);
    reportedRef.current = false;
  };

  const handleHint = () => {
    if (phase !== 'playing' || outcome.status !== 'playing' || aiThinking || paused) return;
    if (hintsAvailable <= 0) {
      onRequestHintAd();
      return;
    }
    const rec = chooseChessAIMove(gameState, 'medium');
    if (rec && onUseHint()) {
      soundEngine.playTap();
      setHintMove(rec);
      setSelected({ row: rec.fromRow, col: rec.fromCol });
    }
  };

  const formatTime = (sec: number) => `${Math.floor(sec / 60)}:${(sec % 60).toString().padStart(2, '0')}`;

  const matWhite = gameState.capturedByW.reduce((s, p) => s + PIECE_MAT[p.type], 0);
  const matBlack = gameState.capturedByB.reduce((s, p) => s + PIECE_MAT[p.type], 0);
  const topColor: PieceColor = flipped ? 'w' : 'b';
  const bottomColor: PieceColor = flipped ? 'b' : 'w';
  const theme = BOARD_THEMES[boardTheme];
  const isFinished = Boolean(timedOutWinner || resignedWinner || outcome.status !== 'playing');

  return (
    <div className="w-full min-h-dvh lg:h-dvh lg:overflow-hidden flex flex-col bg-[#262421] text-[#F1F1EF]">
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
      {/* Compact Header */}
      <header className="shrink-0 z-30 bg-[#1E1D1A]/95 backdrop-blur-md border-b border-white/10 px-3 sm:px-6 h-12 sm:h-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (isOnline) {
                online.forfeitMatch();
                onReplaceOnlineRoom?.(null);
              }
              onBack();
            }}
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl hover:bg-white/10"
            aria-label="Back to Home"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <div>
            <h1 className="text-base font-extrabold tracking-tight leading-tight">Chess Pro</h1>
            <p className="text-[11px] text-[#B8B6B0]">
              {isOnline
                ? `Online · ${online.isMyTurn ? 'Your Move' : `${online.opponentName}'s Move`}`
                : phase === 'lobby'
                  ? 'Select Opponent & Side'
                  : playMode === 'bots'
                    ? `${selectedBot.name} (${selectedBot.elo})`
                    : '2-Player Pass & Play'}
            </p>
          </div>
        </div>

        {!isOnline && (
          <div className="flex items-center gap-2">
            {phase === 'playing' && (
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold flex items-center gap-1.5"
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{paused ? 'Resume' : 'Pause'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPhase('lobby')}
              className="min-h-[38px] px-3 rounded-xl bg-[#F59E0B] text-slate-950 text-xs font-extrabold"
            >
              Bots
            </button>
          </div>
        )}
      </header>

      <main className="flex-1 w-full px-3 sm:px-6 py-2 lg:min-h-0 grid grid-cols-1 lg:grid-cols-[56px_minmax(0,1fr)_340px] gap-3 items-stretch">
        {/* Poki Left Mode Rail */}
        <nav className="flex lg:flex-col items-center justify-around lg:justify-start gap-2 bg-[#1D1C19] border border-white/10 rounded-2xl p-2 lg:self-start">
          {!isOnline && (
            <>
              <button
                type="button"
                onClick={() => {
                  setPlayMode('bots');
                  setPhase('lobby');
                }}
                className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                  playMode === 'bots' ? 'bg-[#F59E0B]/20 text-[#F59E0B] border border-[#F59E0B]/40' : 'text-slate-400 hover:bg-white/5'
                }`}
                title="Play Bots"
              >
                <Cpu className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => startNewMatch('local', timerMinutes)}
                className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                  playMode === 'local' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'text-slate-400 hover:bg-white/5'
                }`}
                title="2-Player Local"
              >
                <Users className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => onOpenFriends?.()}
                className="w-11 h-11 rounded-xl flex items-center justify-center transition-colors text-emerald-300 hover:bg-emerald-500/15"
                title="Play With Friends Online"
              >
                <Wifi className="w-5 h-5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowThemePicker((s) => !s)}
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
              showThemePicker ? 'bg-cyan-500/20 text-cyan-400' : 'text-slate-400 hover:bg-white/5'
            }`}
            title="Board Theme"
          >
            <Palette className="w-5 h-5" />
          </button>
          {!isOnline && (
            <button
              type="button"
              onClick={() => {
                const opts = [0, 5, 10, 15];
                const next = opts[(opts.indexOf(timerMinutes) + 1) % opts.length];
                setTimerMinutes(next);
                setWhiteTime(next * 60);
                setBlackTime(next * 60);
              }}
              className="w-11 h-11 rounded-xl flex flex-col items-center justify-center text-slate-300 hover:bg-white/5"
              title="Toggle Timer"
            >
              <Timer className="w-4 h-4" />
              <span className="text-[9px] font-bold">{timerMinutes === 0 ? 'OFF' : `${timerMinutes}m`}</span>
            </button>
          )}
        </nav>

        {/* Center Board Column */}
        <section className="flex flex-col items-center gap-2 w-full lg:h-full lg:min-h-0">
          {showThemePicker && (
            <div className="w-full max-w-2xl shrink-0 flex items-center gap-1.5 bg-[#1D1C19] border border-white/10 rounded-xl p-1.5">
              {(Object.keys(BOARD_THEMES) as BoardThemeKey[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setBoardTheme(k);
                    setShowThemePicker(false);
                  }}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-bold ${
                    boardTheme === k ? 'bg-white/15 text-white' : 'text-slate-400'
                  }`}
                >
                  {BOARD_THEMES[k].label}
                </button>
              ))}
            </div>
          )}

          {/* Top Player Strip */}
          <div className="w-full max-w-2xl shrink-0 flex items-center justify-between px-3 py-1.5 rounded-xl bg-[#1D1C19] border border-white/10">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                style={{ backgroundColor: playMode === 'bots' && topColor === botColor ? selectedBot.badgeColor : '#334155' }}
              >
                <ChessPieceSvg color={topColor} type={playMode === 'bots' && topColor === botColor ? selectedBot.pieceIcon : 'k'} className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">
                  {playMode === 'bots' && topColor === botColor
                    ? `${selectedBot.name} (${selectedBot.elo})`
                    : topColor === 'w'
                      ? 'White'
                      : 'Black'}
                  {aiThinking && gameState.turn === topColor ? ' · Thinking...' : ''}
                </p>
                <div className="flex items-center gap-1 text-[11px] text-slate-400">
                  {(topColor === 'w' ? gameState.capturedByW : gameState.capturedByB).map((p, idx) => (
                    <span key={idx} className="w-3.5 h-3.5 inline-block">
                      <ChessPieceSvg color={p.color} type={p.type} className="w-full h-full" />
                    </span>
                  ))}
                  {topColor === 'w' && matWhite > matBlack && <span className="font-bold text-emerald-400">+{matWhite - matBlack}</span>}
                  {topColor === 'b' && matBlack > matWhite && <span className="font-bold text-emerald-400">+{matBlack - matWhite}</span>}
                </div>
              </div>
            </div>
            {timerMinutes > 0 && (
              <span
                className={`px-2.5 py-1 rounded-lg font-mono text-xs font-extrabold tabular-nums ${
                  gameState.turn === topColor ? 'bg-[#F59E0B] text-slate-950' : 'bg-white/10 text-slate-300'
                }`}
              >
                {formatTime(topColor === 'w' ? whiteTime : blackTime)}
              </span>
            )}
          </div>

          {/* 8x8 Chessboard */}
          <div className="lg-game-stage w-full flex justify-center">
            <div
              ref={boardRef}
              className="lg-fit-square w-full aspect-square relative rounded-xl overflow-hidden border-2 border-[#3A3733] shadow-2xl grid grid-cols-8 grid-rows-8 select-none touch-none"
            >
            {Array.from({ length: 8 }).map((_, visRow) =>
              Array.from({ length: 8 }).map((__, visCol) => {
                const r = flipped ? 7 - visRow : visRow;
                const c = flipped ? 7 - visCol : visCol;
                const piece = gameState.board[r][c];
                const isLight = (r + c) % 2 === 0;
                const isSelected = selected?.row === r && selected?.col === c;
                const isLast =
                  lastMove &&
                  ((lastMove.fromR === r && lastMove.fromC === c) || (lastMove.toR === r && lastMove.toC === c));
                const isLegalDest = legalMovesForSelected.some((m) => m.toRow === r && m.toCol === c);
                const isHintCell =
                  hintMove &&
                  ((hintMove.fromRow === r && hintMove.fromCol === c) || (hintMove.toRow === r && hintMove.toCol === c));
                const isCheckedKing =
                  outcome.status === 'playing' &&
                  outcome.inCheck &&
                  piece?.type === 'k' &&
                  piece.color === gameState.turn;
                const isBeingDragged = dragState?.moved && dragState.fromRow === r && dragState.fromCol === c;

                const bg = isCheckedKing
                  ? '#EF4444'
                  : isSelected || isLast
                    ? theme.highlight
                    : isHintCell
                      ? '#38BDF8'
                      : isLight
                        ? theme.light
                        : theme.dark;

                const labelColor = isLight ? theme.dark : theme.light;

                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    onPointerDown={(e) => {
                      if (
                        phase === 'playing' &&
                        !paused &&
                        !aiThinking &&
                        piece &&
                        piece.color === gameState.turn &&
                        (isOnline
                          ? online.canPlay && online.isMyTurn && piece.color === myOnlineColor
                          : playMode === 'local' || piece.color === humanColor)
                      ) {
                        setSelected({ row: r, col: c });
                        setDragState({
                          fromRow: r,
                          fromCol: c,
                          piece,
                          x: e.clientX,
                          y: e.clientY,
                          moved: false,
                        });
                      }
                    }}
                    onClick={() => trySquareMoveOrSelect(r, c)}
                    style={{ backgroundColor: bg }}
                    className="relative flex items-center justify-center transition-colors focus:outline-none"
                    aria-label={`Square ${FILES[c]}${8 - r}`}
                  >
                    {/* Algebraic coordinates on edge squares matching Poki Chess Pro */}
                    {visCol === 0 && (
                      <span
                        className="absolute top-0.5 left-1 text-[10px] font-bold leading-none pointer-events-none"
                        style={{ color: labelColor }}
                      >
                        {8 - r}
                      </span>
                    )}
                    {visRow === 7 && (
                      <span
                        className="absolute bottom-0.5 right-1 text-[10px] font-bold leading-none pointer-events-none"
                        style={{ color: labelColor }}
                      >
                        {FILES[c]}
                      </span>
                    )}

                    {piece && !isBeingDragged && <ChessPieceSvg color={piece.color} type={piece.type} />}

                    {isLegalDest && !piece && (
                      <span className="w-3.5 h-3.5 rounded-full bg-black/25 pointer-events-none" />
                    )}
                    {isLegalDest && piece && (
                      <span className="absolute inset-1 rounded-full border-[3.5px] border-black/30 pointer-events-none" />
                    )}
                  </button>
                );
              })
            )}

            {paused && (
              <div className="absolute inset-0 bg-black/75 backdrop-blur-xs flex flex-col items-center justify-center gap-3 z-20">
                <p className="text-xl font-extrabold">Match Paused</p>
                <button
                  type="button"
                  onClick={() => setPaused(false)}
                  className="px-6 min-h-[44px] rounded-xl bg-[#F59E0B] text-slate-950 font-extrabold text-sm"
                >
                  Resume Match
                </button>
              </div>
            )}
            </div>
          </div>

          {/* Bottom Player Strip */}
          <div className="w-full max-w-2xl shrink-0 flex items-center justify-between px-3 py-1.5 rounded-xl bg-[#1D1C19] border border-white/10">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-slate-700 flex items-center justify-center shrink-0">
                <ChessPieceSvg color={bottomColor} type="k" className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">
                  {playMode === 'bots' ? `You (${bottomColor === 'w' ? 'White' : 'Black'})` : bottomColor === 'w' ? 'White' : 'Black'}
                </p>
                <div className="flex items-center gap-1 text-[11px] text-slate-400">
                  {(bottomColor === 'w' ? gameState.capturedByW : gameState.capturedByB).map((p, idx) => (
                    <span key={idx} className="w-3.5 h-3.5 inline-block">
                      <ChessPieceSvg color={p.color} type={p.type} className="w-full h-full" />
                    </span>
                  ))}
                  {bottomColor === 'w' && matWhite > matBlack && <span className="font-bold text-emerald-400">+{matWhite - matBlack}</span>}
                  {bottomColor === 'b' && matBlack > matWhite && <span className="font-bold text-emerald-400">+{matBlack - matWhite}</span>}
                </div>
              </div>
            </div>
            {timerMinutes > 0 && (
              <span
                className={`px-2.5 py-1 rounded-lg font-mono text-xs font-extrabold tabular-nums ${
                  gameState.turn === bottomColor ? 'bg-[#F59E0B] text-slate-950' : 'bg-white/10 text-slate-300'
                }`}
              >
                {formatTime(bottomColor === 'w' ? whiteTime : blackTime)}
              </span>
            )}
          </div>
        </section>

        {/* Right Column: Poki "Play bots" Lobby OR Active Match Console */}
        <aside className="rounded-2xl bg-[#1D1C19] border border-white/10 p-4 space-y-4 lg:overflow-y-auto lg:max-h-full">
          {phase === 'lobby' ? (
            <>
              <h2 className="text-lg font-extrabold tracking-tight">Play bots</h2>

              {/* Featured Selected Bot Card (matches Poki Screenshot 51) */}
              <div className="rounded-xl bg-[#2A2825] border border-white/10 p-3 flex items-center gap-3">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: selectedBot.badgeColor }}
                >
                  <ChessPieceSvg color="w" type={selectedBot.pieceIcon} className="w-7 h-7" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold truncate">
                    {selectedBot.name} <span className="text-slate-400 font-semibold">({selectedBot.elo})</span>
                  </p>
                  <p className="text-[11px] text-emerald-400 font-bold">
                    {selectedBot.tier} · {botStars[selectedBot.id] || 0}/3 Stars Earned
                  </p>
                </div>
              </div>

              {/* 10 Bot Grid (400..2200) */}
              <div className="grid grid-cols-5 gap-2">
                {CHESS_BOTS.map((bot) => {
                  const active = selectedBot.id === bot.id;
                  const earned = botStars[bot.id] || 0;
                  return (
                    <button
                      key={bot.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playTap();
                        setSelectedBot(bot);
                      }}
                      className={`rounded-xl p-1.5 flex flex-col items-center gap-1 border transition-all ${
                        active ? 'bg-white/10 border-[#F59E0B] ring-2 ring-[#F59E0B]/40' : 'bg-[#2A2825] border-white/5 hover:border-white/20'
                      }`}
                    >
                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center"
                        style={{ backgroundColor: bot.badgeColor }}
                      >
                        <ChessPieceSvg color="w" type={bot.pieceIcon} className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] font-extrabold tabular-nums">{bot.elo}</span>
                      <div className="flex gap-0.5">
                        {[1, 2, 3].map((s) => (
                          <Star
                            key={s}
                            className={`w-2.5 h-2.5 ${s <= earned ? 'text-amber-400 fill-amber-400' : 'text-slate-600'}`}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* "I play as" White / Random / Black Selector */}
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-slate-300">I play as</p>
                <div className="grid grid-cols-3 gap-1.5 bg-[#2A2825] p-1 rounded-xl">
                  {(
                    [
                      ['w', 'White'],
                      ['random', 'Random'],
                      ['b', 'Black'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setSidePref(val)}
                      className={`min-h-[38px] rounded-lg text-xs font-extrabold transition-colors ${
                        sidePref === val ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => startNewMatch('bots', timerMinutes)}
                className="w-full min-h-[50px] rounded-xl bg-[#F59E0B] hover:bg-[#FBBF24] text-slate-950 font-extrabold text-sm shadow-lg active:scale-[0.98] transition-all"
              >
                Play {selectedBot.name} ({selectedBot.elo})
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold">Move History</h2>
                <span className="text-xs text-slate-400 tabular-nums">{gameState.history.length} plies</span>
              </div>

              <div className="max-h-56 overflow-y-auto rounded-xl bg-[#151412] border border-white/5 p-3 text-xs font-mono grid grid-cols-2 gap-x-3 gap-y-1.5">
                {gameState.history.length === 0 ? (
                  <p className="col-span-2 text-slate-400 font-sans">
                    Drag or tap a piece to play your opening move.
                  </p>
                ) : (
                  gameState.history.map((m, i) => (
                    <div key={i} className="tabular-nums">
                      <span className="text-slate-500 mr-1.5">
                        {Math.floor(i / 2) + 1}
                        {i % 2 === 0 ? '.' : '...'}
                      </span>
                      <span>{m}</span>
                    </div>
                  ))
                )}
              </div>

              {!isOnline ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0 || aiThinking || paused}
                    className="min-h-[44px] rounded-xl bg-[#2A2825] hover:bg-white/10 disabled:opacity-40 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Undo2 className="w-4 h-4" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleHint}
                    disabled={isFinished || aiThinking || paused}
                    className="min-h-[44px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5"
                  >
                    <Lightbulb className="w-4 h-4" />
                    <span>Hint ({hintsAvailable})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startNewMatch(playMode, timerMinutes)}
                    className="min-h-[44px] rounded-xl bg-[#2A2825] hover:bg-white/10 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Restart</span>
                  </button>
                  <button
                    type="button"
                    disabled={isFinished}
                    onClick={() => setResignedWinner(gameState.turn === 'w' ? 'b' : 'w')}
                    className="min-h-[44px] rounded-xl bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-40 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Flag className="w-4 h-4" />
                    <span>Resign</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isFinished}
                  onClick={() => online.forfeitMatch()}
                  className="w-full min-h-[44px] rounded-xl bg-rose-500/20 hover:bg-rose-500/35 disabled:opacity-40 text-rose-200 text-xs font-black flex items-center justify-center gap-1.5"
                >
                  <Flag className="w-4 h-4" />
                  <span>Resign Online Match</span>
                </button>
              )}
            </>
          )}
        </aside>
      </main>

      {/* Floating Piece Ghost during Touch/Mouse Drag */}
      {dragState && dragState.moved && (
        <div
          className="fixed z-50 pointer-events-none w-14 h-14 -translate-x-1/2 -translate-y-1/2"
          style={{ left: dragState.x, top: dragState.y }}
        >
          <ChessPieceSvg color={dragState.piece.color} type={dragState.piece.type} className="w-full h-full" />
        </div>
      )}

      {/* Pawn Promotion Modal */}
      {pendingPromotion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="rounded-3xl bg-[#1D1C19] border border-white/15 p-6 max-w-xs w-full text-center space-y-4">
            <h3 className="text-lg font-extrabold">Promote Pawn</h3>
            <div className="grid grid-cols-4 gap-2">
              {(['q', 'r', 'b', 'n'] as PieceType[]).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => {
                    executeMove({ ...pendingPromotion, promotion: pt });
                    setPendingPromotion(null);
                  }}
                  className="h-16 rounded-2xl bg-[#2A2825] hover:bg-[#F59E0B] flex items-center justify-center transition-colors"
                >
                  <ChessPieceSvg color={gameState.turn} type={pt} className="w-11 h-11" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Match Result Modal */}
      {!isOnline && phase === 'playing' && isFinished && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
          <div className="rounded-3xl bg-[#1D1C19] border border-white/15 p-6 max-w-sm w-full text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 flex items-center justify-center">
              <Trophy className="w-7 h-7 text-amber-400" />
            </div>
            <h2 className="text-xl font-extrabold">
              {resignedWinner
                ? `${resignedWinner === 'w' ? 'White' : 'Black'} Wins by Resignation`
                : timedOutWinner
                  ? `${timedOutWinner === 'w' ? 'White' : 'Black'} Wins on Time!`
                  : outcome.status === 'checkmate'
                    ? `Checkmate! ${outcome.winner === 'w' ? 'White' : 'Black'} Wins!`
                    : outcome.status === 'stalemate'
                      ? 'Draw by Stalemate'
                      : `Draw (${outcome.status === 'draw' ? outcome.reason : ''})`}
            </h2>
            {playMode === 'bots' && outcome.status === 'checkmate' && outcome.winner === humanColor && (
              <p className="text-xs font-bold text-emerald-400 flex items-center justify-center gap-1.5">
                <Award className="w-4 h-4" />
                <span>Defeated {selectedBot.name} ({selectedBot.elo})!</span>
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => startNewMatch(playMode, timerMinutes)}
                className="flex-1 min-h-[46px] rounded-xl bg-[#F59E0B] hover:bg-[#FBBF24] text-slate-950 font-extrabold text-sm"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={() => setPhase('lobby')}
                className="min-h-[46px] px-4 rounded-xl bg-[#2A2825] hover:bg-white/10 text-xs font-bold"
              >
                Bots
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
