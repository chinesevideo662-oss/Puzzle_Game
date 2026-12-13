import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, Cpu, Pause, Play, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface DotsAndBoxesGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

type GridSize = 4 | 5 | 6;
type GameMode = '2p' | 'ai';

interface BoardState {
  hLines: (0 | 1 | 2)[][]; // [row 0..n-1][col 0..n-2]
  vLines: (0 | 1 | 2)[][]; // [row 0..n-2][col 0..n-1]
  boxes: (0 | 1 | 2)[][]; // [row 0..n-2][col 0..n-2]
}

function createEmptyBoard(dots: GridSize): BoardState {
  const hLines = Array.from({ length: dots }, () => Array<0 | 1 | 2>(dots - 1).fill(0));
  const vLines = Array.from({ length: dots - 1 }, () => Array<0 | 1 | 2>(dots).fill(0));
  const boxes = Array.from({ length: dots - 1 }, () => Array<0 | 1 | 2>(dots - 1).fill(0));
  return { hLines, vLines, boxes };
}

function countBoxSides(b: BoardState, r: number, c: number): number {
  let s = 0;
  if (b.hLines[r][c] !== 0) s++;
  if (b.hLines[r + 1][c] !== 0) s++;
  if (b.vLines[r][c] !== 0) s++;
  if (b.vLines[r][c + 1] !== 0) s++;
  return s;
}

function chooseSmartAiMove(
  b: BoardState,
  dots: GridSize
): { kind: 'h' | 'v'; r: number; c: number } | null {
  const candidates: { kind: 'h' | 'v'; r: number; c: number; priority: number }[] = [];

  const evalMove = (kind: 'h' | 'v', r: number, c: number): number => {
    const adjacentBoxes: [number, number][] = [];
    if (kind === 'h') {
      if (r > 0) adjacentBoxes.push([r - 1, c]);
      if (r < dots - 1) adjacentBoxes.push([r, c]);
    } else {
      if (c > 0) adjacentBoxes.push([r, c - 1]);
      if (c < dots - 1) adjacentBoxes.push([r, c]);
    }

    let completesBox = false;
    let createsThreeSided = false;
    for (const [br, bc] of adjacentBoxes) {
      const sides = countBoxSides(b, br, bc);
      if (sides === 3) completesBox = true;
      else if (sides === 2) createsThreeSided = true;
    }

    if (completesBox) return 3;
    if (!createsThreeSided) return 2;
    return 1;
  };

  for (let r = 0; r < dots; r++) {
    for (let c = 0; c < dots - 1; c++) {
      if (b.hLines[r][c] === 0) {
        candidates.push({ kind: 'h', r, c, priority: evalMove('h', r, c) });
      }
    }
  }
  for (let r = 0; r < dots - 1; r++) {
    for (let c = 0; c < dots; c++) {
      if (b.vLines[r][c] === 0) {
        candidates.push({ kind: 'v', r, c, priority: evalMove('v', r, c) });
      }
    }
  }

  if (candidates.length === 0) return null;
  const maxPrio = Math.max(...candidates.map((m) => m.priority));
  const bestPool = candidates.filter((m) => m.priority === maxPrio);
  return bestPool[Math.floor(Math.random() * bestPool.length)];
}

export const DotsAndBoxesGame: React.FC<DotsAndBoxesGameProps> = ({
  onBack,
  onMatchFinish,
  currentUserUid,
  currentPlayerAvatar,
  activeOnlineRoom,
  onReplaceOnlineRoom,
  onOpenFriends,
  onRecordOnlineResult,
}) => {
  const isOnline = Boolean(activeOnlineRoom?.gameType === 'dotsboxes' && currentUserUid);
  const [dots, setDots] = useState<GridSize>(5);
  const [mode, setMode] = useState<GameMode>('2p');
  const [board, setBoard] = useState<BoardState>(() => createEmptyBoard(5));
  const [turn, setTurn] = useState<1 | 2>(1);
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [paused, setPaused] = useState(false);
  const [winner, setWinner] = useState<1 | 2 | 'draw' | null>(null);
  const [reported, setReported] = useState(false);

  const online = useOnlineMatch({
    initialRoom: isOnline ? activeOnlineRoom : null,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1, p2) => {
      onRecordOnlineResult?.(outcome, Math.max(p1, p2) * 30);
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  // Hydrate flat board state in online mode
  useEffect(() => {
    if (!isOnline || !online.room) return;
    const payload = online.room.statePayload as Record<string, unknown> | undefined;
    if (!payload || !Array.isArray(payload.hFlat) || !Array.isArray(payload.vFlat) || !Array.isArray(payload.boxesFlat)) {
      const sz: GridSize = 5;
      setDots(sz);
      setBoard(createEmptyBoard(sz));
      setTurn(1);
      setP1Score(0);
      setP2Score(0);
      setWinner(null);
      return;
    }
    const sz = ((payload.dots as number) || 5) as GridSize;
    const hFlat = payload.hFlat as (0 | 1 | 2)[];
    const vFlat = payload.vFlat as (0 | 1 | 2)[];
    const boxesFlat = payload.boxesFlat as (0 | 1 | 2)[];
    const hLines: (0 | 1 | 2)[][] = [];
    for (let r = 0; r < sz; r++) hLines.push(hFlat.slice(r * (sz - 1), (r + 1) * (sz - 1)));
    const vLines: (0 | 1 | 2)[][] = [];
    for (let r = 0; r < sz - 1; r++) vLines.push(vFlat.slice(r * sz, (r + 1) * sz));
    const boxes: (0 | 1 | 2)[][] = [];
    for (let r = 0; r < sz - 1; r++) boxes.push(boxesFlat.slice(r * (sz - 1), (r + 1) * (sz - 1)));

    setDots(sz);
    setBoard({ hLines, vLines, boxes });
    setTurn((payload.turn as 1 | 2) || 1);
    setP1Score(boxesFlat.filter((v) => v === 1).length);
    setP2Score(boxesFlat.filter((v) => v === 2).length);
    setWinner((payload.winner as 1 | 2 | 'draw' | null) ?? null);
  }, [isOnline, online.room]);

  const resetGame = useCallback((nextDots: GridSize, nextMode: GameMode) => {
    setDots(nextDots);
    setMode(nextMode);
    setBoard(createEmptyBoard(nextDots));
    setTurn(1);
    setP1Score(0);
    setP2Score(0);
    setElapsedSec(0);
    setPaused(false);
    setWinner(null);
    setReported(false);
  }, []);

  // Match timer
  useEffect(() => {
    if (paused || winner !== null) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [paused, winner]);

  const applyLineMove = useCallback(
    (kind: 'h' | 'v', r: number, c: number) => {
      if (paused || winner !== null) return;
      const ol = onlineRef.current;
      if (isOnline && (!ol.canPlay || !ol.isMyTurn)) return;

      const lineTaken = kind === 'h' ? board.hLines[r][c] !== 0 : board.vLines[r][c] !== 0;
      if (lineTaken) return;

      const actor: 1 | 2 = isOnline ? (ol.isHost ? 1 : 2) : turn;
      const nextH = board.hLines.map((row) => [...row]);
      const nextV = board.vLines.map((row) => [...row]);
      const nextBoxes = board.boxes.map((row) => [...row]);

      if (kind === 'h') nextH[r][c] = actor;
      else nextV[r][c] = actor;

      const updated: BoardState = { hLines: nextH, vLines: nextV, boxes: nextBoxes };

      let newlyCompleted = 0;
      for (let br = 0; br < dots - 1; br++) {
        for (let bc = 0; bc < dots - 1; bc++) {
          if (nextBoxes[br][bc] === 0 && countBoxSides(updated, br, bc) === 4) {
            nextBoxes[br][bc] = actor;
            newlyCompleted++;
          }
        }
      }

      const totalP1 = nextBoxes.flat().filter((v) => v === 1).length;
      const totalP2 = nextBoxes.flat().filter((v) => v === 2).length;
      setBoard(updated);
      setP1Score(totalP1);
      setP2Score(totalP2);

      const nextTurn: 1 | 2 = newlyCompleted > 0 ? actor : actor === 1 ? 2 : 1;
      if (newlyCompleted > 0) {
        soundEngine.playTubeComplete();
      } else {
        soundEngine.playArrowSlide();
        setTurn(nextTurn);
      }

      const totalBoxes = (dots - 1) * (dots - 1);
      const finishedRes: 1 | 2 | 'draw' | null =
        totalP1 + totalP2 === totalBoxes ? (totalP1 > totalP2 ? 1 : totalP2 > totalP1 ? 2 : 'draw') : null;

      if (finishedRes !== null) {
        setWinner(finishedRes);
        soundEngine.playVictory();
      }

      if (isOnline && ol.room) {
        const winnerUid =
          finishedRes === 'draw'
            ? 'draw'
            : finishedRes === 1
              ? ol.room.hostUid
              : finishedRes === 2
                ? ol.room.guestUid
                : '';
        ol.submitTurnMove({
          nextTurnUid: finishedRes !== null || newlyCompleted > 0 ? ol.myUid : ol.opponentUid,
          p1Score: totalP1,
          p2Score: totalP2,
          status: finishedRes !== null ? 'finished' : 'playing',
          winnerUid,
          statePayload: {
            dots,
            hFlat: nextH.flat(),
            vFlat: nextV.flat(),
            boxesFlat: nextBoxes.flat(),
            turn: nextTurn,
            winner: finishedRes,
          },
        });
        return;
      }

      if (finishedRes !== null && !reported) {
        setReported(true);
        onMatchFinish(
          finishedRes === 1 ? 'win' : finishedRes === 2 ? 'loss' : 'draw',
          totalP1 * 30 + (finishedRes === 1 ? 80 : 20),
          Math.max(10, elapsedSec)
        );
      }
    },
    [board, dots, elapsedSec, isOnline, onMatchFinish, paused, reported, turn, winner]
  );

  // Smart AI Turn
  useEffect(() => {
    if (isOnline || mode !== 'ai' || turn !== 2 || paused || winner !== null) return;
    const t = window.setTimeout(() => {
      const move = chooseSmartAiMove(board, dots);
      if (move) {
        applyLineMove(move.kind, move.r, move.c);
      }
    }, 450);
    return () => clearTimeout(t);
  }, [applyLineMove, board, dots, isOnline, mode, paused, turn, winner]);

  // SVG Layout Coordinates
  const SVG_SIZE = 340;
  const PAD = 30;
  const STEP = (SVG_SIZE - PAD * 2) / (dots - 1);

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-[#081026] text-white select-none">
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
      <header className="px-3 py-2.5 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (isOnline) {
              online.forfeitMatch();
              onReplaceOnlineRoom?.(null);
            }
            onBack();
          }}
          className="min-h-[40px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Menu</span>
        </button>

        <h1 className="text-sm font-black tracking-wide text-cyan-300">DOTS &amp; BOXES</h1>

        {!isOnline ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center"
              aria-label="Pause or Resume"
            >
              {paused ? <Play className="w-4 h-4 text-emerald-400" /> : <Pause className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => resetGame(dots, mode)}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center"
              aria-label="Restart Match"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <span className="text-[11px] font-black text-emerald-300 px-2">ONLINE</span>
        )}
      </header>

      {/* Mode & Grid Selector */}
      <div className="w-full px-3 sm:px-6 pt-2 space-y-2 shrink-0">
        {!isOnline && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-0.5">
              <button
                type="button"
                onClick={() => resetGame(dots, '2p')}
                className={`px-2 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 ${
                  mode === '2p' ? 'bg-blue-600 text-white' : 'text-slate-400'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>2P</span>
              </button>
              <button
                type="button"
                onClick={() => resetGame(dots, 'ai')}
                className={`px-2 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 ${
                  mode === 'ai' ? 'bg-blue-600 text-white' : 'text-slate-400'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" />
                <span>AI</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenFriends?.()}
                className="px-2 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 text-emerald-300 hover:bg-emerald-500/20"
              >
                <Wifi className="w-3.5 h-3.5" />
                <span>Online</span>
              </button>
            </div>

            <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-0.5">
              {([4, 5, 6] as GridSize[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => resetGame(g, mode)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold ${
                    dots === g ? 'bg-amber-400 text-slate-950' : 'text-slate-400'
                  }`}
                >
                  {g}x{g}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Scores & Active Turn */}
        <div className="grid grid-cols-3 gap-2 text-center bg-slate-900/90 border border-slate-800 rounded-2xl p-1.5 items-center">
          <div
            className={`rounded-xl py-1 px-2 transition-all ${
              turn === 1 ? 'bg-blue-600/30 ring-2 ring-blue-400' : ''
            }`}
          >
            <p className="text-[11px] font-bold text-blue-300 truncate">
              {isOnline ? (online.room?.player1Name || 'Player 1') : 'Player 1'}
            </p>
            <p className="text-xl font-black tabular-nums">{p1Score}</p>
          </div>
          <div>
            <p className="text-[10px] text-slate-400 font-bold uppercase">
              {isOnline ? (online.isMyTurn ? 'Your Turn' : 'Opponent') : 'Timer'}
            </p>
            <p className="text-sm font-black text-amber-300 tabular-nums">{elapsedSec}s</p>
          </div>
          <div
            className={`rounded-xl py-1 px-2 transition-all ${
              turn === 2 ? 'bg-rose-600/30 ring-2 ring-rose-400' : ''
            }`}
          >
            <p className="text-[11px] font-bold text-rose-300 truncate">
              {isOnline ? (online.room?.player2Name || 'Player 2') : mode === 'ai' ? 'Smart AI' : 'Player 2'}
            </p>
            <p className="text-xl font-black tabular-nums">{p2Score}</p>
          </div>
        </div>
      </div>

      {/* Full-Screen Interactive Dots & Boxes SVG Grid */}
      <main className="game-stage p-2 sm:p-4 relative">
        <div className="fit-square rounded-3xl bg-[#0D1838] border-2 border-sky-500/35 p-2 sm:p-3 shadow-[0_0_50px_rgba(37,99,235,0.2)] flex items-center justify-center">
          <svg viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`} className="w-full h-full touch-manipulation">
            {/* Completed Boxes */}
            {board.boxes.map((row, r) =>
              row.map((owner, c) => {
                if (owner === 0) return null;
                const x = PAD + c * STEP + 4;
                const y = PAD + r * STEP + 4;
                const w = STEP - 8;
                return (
                  <g key={`box-${r}-${c}`}>
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={w}
                      rx={8}
                      fill={owner === 1 ? 'rgba(59,130,246,0.35)' : 'rgba(244,63,94,0.35)'}
                    />
                    <text
                      x={x + w / 2}
                      y={y + w / 2 + 5}
                      textAnchor="middle"
                      fontSize={Math.max(12, Math.round(STEP * 0.28))}
                      fontWeight="900"
                      fill={owner === 1 ? '#93C5FD' : '#FDA4AF'}
                    >
                      {owner === 1 ? 'P1' : mode === 'ai' ? 'AI' : 'P2'}
                    </text>
                  </g>
                );
              })
            )}

            {/* Horizontal Edges */}
            {board.hLines.map((row, r) =>
              row.map((owner, c) => {
                const x1 = PAD + c * STEP;
                const y1 = PAD + r * STEP;
                const x2 = x1 + STEP;
                const disabled = owner !== 0 || (isOnline ? !online.canPlay || !online.isMyTurn : mode === 'ai' && turn === 2);
                return (
                  <g
                    key={`h-${r}-${c}`}
                    onClick={() => !disabled && applyLineMove('h', r, c)}
                    className={disabled ? '' : 'cursor-pointer'}
                  >
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y1}
                      stroke={
                        owner === 1 ? '#3B82F6' : owner === 2 ? '#F43F5E' : 'rgba(148,163,184,0.25)'
                      }
                      strokeWidth={owner !== 0 ? 7 : 4}
                      strokeLinecap="round"
                    />
                    {/* Wide touch hit target */}
                    <line x1={x1 + 8} y1={y1} x2={x2 - 8} y2={y1} stroke="transparent" strokeWidth={24} />
                  </g>
                );
              })
            )}

            {/* Vertical Edges */}
            {board.vLines.map((row, r) =>
              row.map((owner, c) => {
                const x1 = PAD + c * STEP;
                const y1 = PAD + r * STEP;
                const y2 = y1 + STEP;
                const disabled = owner !== 0 || (isOnline ? !online.canPlay || !online.isMyTurn : mode === 'ai' && turn === 2);
                return (
                  <g
                    key={`v-${r}-${c}`}
                    onClick={() => !disabled && applyLineMove('v', r, c)}
                    className={disabled ? '' : 'cursor-pointer'}
                  >
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x1}
                      y2={y2}
                      stroke={
                        owner === 1 ? '#3B82F6' : owner === 2 ? '#F43F5E' : 'rgba(148,163,184,0.25)'
                      }
                      strokeWidth={owner !== 0 ? 7 : 4}
                      strokeLinecap="round"
                    />
                    {/* Wide touch hit target */}
                    <line x1={x1} y1={y1 + 8} x2={x1} y2={y2 - 8} stroke="transparent" strokeWidth={24} />
                  </g>
                );
              })
            )}

            {/* Glowing Grid Dots */}
            {Array.from({ length: dots }, (_, r) =>
              Array.from({ length: dots }, (_, c) => (
                <circle
                  key={`dot-${r}-${c}`}
                  cx={PAD + c * STEP}
                  cy={PAD + r * STEP}
                  r={6.5}
                  fill="#F8FAFC"
                  stroke="#38BDF8"
                  strokeWidth={2}
                />
              ))
            )}
          </svg>
        </div>

        {/* Pause Modal */}
        {paused && (
          <div className="absolute inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-slate-700 p-6 text-center space-y-4">
              <h2 className="text-xl font-black">Game Paused</h2>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setPaused(false)}
                  className="min-h-[44px] rounded-xl bg-emerald-500 text-slate-950 font-black text-sm"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={() => resetGame(dots, mode)}
                  className="min-h-[44px] rounded-xl bg-slate-800 text-white font-bold text-sm"
                >
                  Restart
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="min-h-[44px] rounded-xl bg-slate-800 text-slate-300 font-bold text-sm"
                >
                  Main Menu
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Winner Screen */}
        {winner !== null && !isOnline && (
          <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border-2 border-amber-400/60 p-6 text-center space-y-4 shadow-2xl">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
                <Trophy className="w-8 h-8 text-amber-300 animate-bounce" />
              </div>
              <h2 className="text-2xl font-black">
                {winner === 1
                  ? 'Player 1 Wins!'
                  : winner === 2
                    ? mode === 'ai'
                      ? 'AI Wins!'
                      : 'Player 2 Wins!'
                    : 'Draw Match!'}
              </h2>
              <p className="text-sm font-bold text-slate-300 tabular-nums">
                Score: {p1Score} — {p2Score} · Time: {elapsedSec}s
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => resetGame(dots, mode)}
                  className="min-h-[44px] rounded-xl bg-emerald-500 text-slate-950 font-black text-sm"
                >
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="min-h-[44px] rounded-xl bg-slate-800 text-white font-bold text-sm"
                >
                  Main Menu
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
