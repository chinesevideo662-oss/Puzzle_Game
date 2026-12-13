import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, Crosshair, RotateCcw, Shuffle, Trophy, Users, Wifi } from 'lucide-react';
import { soundEngine } from '../utils/sound';
import { OnlineMultiplayerProps } from '../types/game';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface ShipBattleGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const SIZE = 8;
const FLEET_LENGTHS = [4, 3, 3, 2, 2];

type CellState = 'empty' | 'ship' | 'miss' | 'hit';

function createRandomBoard(): CellState[][] {
  const grid: CellState[][] = Array.from({ length: SIZE }, () => Array(SIZE).fill('empty'));
  for (const len of FLEET_LENGTHS) {
    let placed = false;
    for (let tries = 0; tries < 200 && !placed; tries++) {
      const horiz = Math.random() < 0.5;
      const r = Math.floor(Math.random() * (horiz ? SIZE : SIZE - len + 1));
      const c = Math.floor(Math.random() * (horiz ? SIZE - len + 1 : SIZE));
      let ok = true;
      for (let i = 0; i < len; i++) {
        const nr = r + (horiz ? 0 : i);
        const nc = c + (horiz ? i : 0);
        if (grid[nr][nc] !== 'empty') {
          ok = false;
          break;
        }
      }
      if (ok) {
        for (let i = 0; i < len; i++) {
          const nr = r + (horiz ? 0 : i);
          const nc = c + (horiz ? i : 0);
          grid[nr][nc] = 'ship';
        }
        placed = true;
      }
    }
  }
  return grid;
}

function countRemainingShips(grid: CellState[][]): number {
  let count = 0;
  for (const row of grid) for (const cell of row) if (cell === 'ship') count++;
  return count;
}

function fromFlatBoard(arr: CellState[]): CellState[][] {
  return Array.from({ length: SIZE }, (_, r) => arr.slice(r * SIZE, r * SIZE + SIZE));
}

export const ShipBattleGame: React.FC<ShipBattleGameProps> = ({
  onBack,
  onMatchFinish,
  currentUserUid,
  currentPlayerAvatar,
  activeOnlineRoom,
  onReplaceOnlineRoom,
  onOpenFriends,
  onRecordOnlineResult,
}) => {
  const isOnline = Boolean(activeOnlineRoom && currentUserUid);
  const [mode, setMode] = useState<'ai' | '2p'>(isOnline ? '2p' : 'ai');
  const [phase, setPhase] = useState<'setup' | 'battle' | 'handoff' | 'done'>(isOnline ? 'battle' : 'setup');
  const [turn, setTurn] = useState<1 | 2>(1);
  const [p1Board, setP1Board] = useState<CellState[][]>(() => createRandomBoard());
  const [p2Board, setP2Board] = useState<CellState[][]>(() => createRandomBoard());
  const [status, setStatus] = useState(isOnline ? 'Tap enemy waters to fire!' : 'Shuffle your fleet, then Start Battle!');
  const [winner, setWinner] = useState<1 | 2 | null>(null);

  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);
  const seededRoomRef = useRef('');

  const online = useOnlineMatch({
    initialRoom: activeOnlineRoom,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1s) => {
      if (!reportedRef.current) {
        reportedRef.current = true;
        onRecordOnlineResult?.(outcome);
        const dur = Math.max(10, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(outcome, p1s * 15 + (outcome === 'win' ? 80 : 20), dur);
      }
    },
  });

  useEffect(() => {
    if (!isOnline || !online.room) return;
    setMode('2p');
    const payload = (online.room.statePayload || {}) as {
      p1Flat?: CellState[];
      p2Flat?: CellState[];
      status?: string;
    };
    if (Array.isArray(payload.p1Flat) && payload.p1Flat.length === SIZE * SIZE) {
      setP1Board(fromFlatBoard(payload.p1Flat));
    }
    if (Array.isArray(payload.p2Flat) && payload.p2Flat.length === SIZE * SIZE) {
      setP2Board(fromFlatBoard(payload.p2Flat));
    }
    if (
      online.isHost &&
      (!Array.isArray(payload.p1Flat) || !Array.isArray(payload.p2Flat)) &&
      seededRoomRef.current !== online.room.roomId
    ) {
      seededRoomRef.current = online.room.roomId;
      const b1 = createRandomBoard();
      const b2 = createRandomBoard();
      setP1Board(b1);
      setP2Board(b2);
      online.pushHostRealtimeState({
        p1Score: 0,
        p2Score: 0,
        force: true,
        statePayload: {
          p1Flat: b1.flat(),
          p2Flat: b2.flat(),
          status: 'Tap enemy waters to fire!',
        },
      });
    }
    setTurn(online.room.currentTurnUid === online.room.hostUid ? 1 : 2);
    if (payload.status) setStatus(payload.status);
    if (online.room.status === 'finished' || online.room.status === 'abandoned') {
      setPhase('done');
      setWinner(online.room.winnerUid === online.room.hostUid ? 1 : 2);
    } else {
      setPhase('battle');
      setWinner(null);
    }
  }, [isOnline, online.room, online.isHost]);

  const resetGame = useCallback((nextMode: 'ai' | '2p' = mode) => {
    setMode(nextMode);
    setP1Board(createRandomBoard());
    setP2Board(createRandomBoard());
    setTurn(1);
    setWinner(null);
    setPhase('setup');
    setStatus('Shuffle your fleet, then Start Battle!');
    startMsRef.current = Date.now();
    reportedRef.current = false;
  }, [mode]);

  const finishBattle = useCallback(
    (w: 1 | 2, hitsLanded: number) => {
      setWinner(w);
      setPhase('done');
      if (w === 1 || mode === '2p') soundEngine.playVictory();
      else soundEngine.playError();
      if (!reportedRef.current) {
        reportedRef.current = true;
        const dur = Math.max(10, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(w === 1 ? 'win' : mode === '2p' ? 'win' : 'loss', hitsLanded * 15 + (w === 1 ? 80 : 20), dur);
      }
    },
    [mode, onMatchFinish]
  );

  // AI Shot
  useEffect(() => {
    if (isOnline || mode !== 'ai' || phase !== 'battle' || turn !== 2 || winner) return;
    const t = window.setTimeout(() => {
      const candidates: [number, number][] = [];
      const huntTargets: [number, number][] = [];
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
          if (p1Board[r][c] === 'empty' || p1Board[r][c] === 'ship') {
            candidates.push([r, c]);
            const adj = [
              [r - 1, c],
              [r + 1, c],
              [r, c - 1],
              [r, c + 1],
            ];
            if (adj.some(([ar, ac]) => ar >= 0 && ar < SIZE && ac >= 0 && ac < SIZE && p1Board[ar][ac] === 'hit')) {
              huntTargets.push([r, c]);
            }
          }
        }
      }
      const pool = huntTargets.length > 0 ? huntTargets : candidates;
      if (pool.length === 0) return;
      const [tr, tc] = pool[Math.floor(Math.random() * pool.length)];

      const next = p1Board.map((row) => [...row]) as CellState[][];
      const isHit = next[tr][tc] === 'ship';
      next[tr][tc] = isHit ? 'hit' : 'miss';
      setP1Board(next);

      if (isHit) {
        soundEngine.playPop(2);
        setStatus('Enemy HIT your ship!');
        if (countRemainingShips(next) === 0) {
          finishBattle(2, 14);
          return;
        }
      } else {
        soundEngine.playTap();
        setStatus('Enemy missed! Fire your salvo!');
        setTurn(1);
      }
    }, 550);
    return () => clearTimeout(t);
  }, [finishBattle, mode, p1Board, phase, turn, winner]);

  const fireAtEnemy = (r: number, c: number) => {
    if (phase !== 'battle' || winner) return;
    if (isOnline) {
      if (!online.canPlay || !online.isMyTurn || !online.room) return;
    } else if (mode === 'ai' && turn === 2) {
      return;
    }

    const activePlayer: 1 | 2 = isOnline ? (online.isHost ? 1 : 2) : turn;
    const targetBoard = activePlayer === 1 ? p2Board : p1Board;
    const cell = targetBoard[r][c];
    if (cell === 'hit' || cell === 'miss') return;

    const next = targetBoard.map((row) => [...row]) as CellState[][];
    const isHit = cell === 'ship';
    next[r][c] = isHit ? 'hit' : 'miss';

    const nextP1Board = activePlayer === 1 ? p1Board : next;
    const nextP2Board = activePlayer === 1 ? next : p2Board;
    if (activePlayer === 1) setP2Board(next);
    else setP1Board(next);

    if (isOnline && online.room) {
      const sunkAll = countRemainingShips(next) === 0;
      const nextStatus = sunkAll
        ? `VICTORY! ${online.myName} sank the enemy fleet!`
        : isHit
          ? `DIRECT HIT! ${online.myName} fires again!`
          : `Splash! ${online.opponentName}'s salvo!`;
      setStatus(nextStatus);
      if (isHit) soundEngine.playPop(3);
      else soundEngine.playTap();

      const p1Hits = 14 - countRemainingShips(nextP2Board);
      const p2Hits = 14 - countRemainingShips(nextP1Board);
      online.submitTurnMove({
        nextTurnUid: sunkAll || isHit ? online.myUid : online.opponentUid,
        p1Score: p1Hits,
        p2Score: p2Hits,
        status: sunkAll ? 'finished' : 'playing',
        winnerUid: sunkAll ? online.myUid : '',
        statePayload: {
          p1Flat: nextP1Board.flat(),
          p2Flat: nextP2Board.flat(),
          status: nextStatus,
        },
      }).catch(() => {});
      return;
    }

    if (isHit) {
      soundEngine.playPop(3);
      setStatus(`DIRECT HIT! ${turn === 1 ? 'P1' : 'P2'} fires again!`);
      if (countRemainingShips(next) === 0) {
        finishBattle(turn, 14);
      }
    } else {
      soundEngine.playTap();
      if (mode === 'ai') {
        setStatus('Splash! AI aiming...');
        setTurn(2);
      } else {
        setTurn(turn === 1 ? 2 : 1);
        setPhase('handoff');
      }
    }
  };

  const myPlayerNum: 1 | 2 = isOnline ? (online.isHost ? 1 : 2) : turn;
  const viewTargetBoard = myPlayerNum === 1 ? p2Board : p1Board;
  const viewOwnBoard = myPlayerNum === 1 ? p1Board : p2Board;

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden bg-gradient-to-b from-[#0C4A6E] via-[#0F172A] to-[#020617] text-white select-none">
      <header className="shrink-0 px-3 pt-2.5 pb-2 flex items-center justify-between gap-2 border-b border-white/10 bg-black/30">
        <button
          type="button"
          onClick={() => {
            if (isOnline) void online.forfeitMatch();
            onBack();
          }}
          className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-1.5 text-xs font-bold"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{isOnline ? 'Exit' : 'Back'}</span>
        </button>

        {isOnline ? (
          <span className="px-3 py-1 rounded-xl bg-sky-500/20 border border-sky-400/40 text-[11px] font-black text-sky-300">
            Online Ship Battle · {online.isMyTurn ? 'Your Salvo' : `${online.opponentName}'s Salvo`}
          </span>
        ) : (
          <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => resetGame('ai')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 ${
                mode === 'ai' ? 'bg-amber-400 text-slate-950' : 'text-white/70'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>1P AI</span>
            </button>
            <button
              type="button"
              onClick={() => resetGame('2p')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 ${
                mode === '2p' ? 'bg-sky-400 text-slate-950' : 'text-white/70'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>2P</span>
            </button>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          {!isOnline && onOpenFriends && (
            <button
              type="button"
              onClick={onOpenFriends}
              className="h-9 px-2.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs flex items-center gap-1"
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>Online</span>
            </button>
          )}
          {!isOnline && (
            <button
              type="button"
              onClick={() => resetGame(mode)}
              className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
              aria-label="Reset Fleet"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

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
            void online.forfeitMatch();
            onBack();
          }}
        />
      )}

      <main className="flex-1 min-h-0 flex flex-col items-center justify-between py-2 px-3 max-w-md mx-auto w-full">
        <div className="w-full flex items-center justify-between text-xs font-black px-1">
          <span className="text-sky-300">P1 Fleet: {countRemainingShips(p1Board)}</span>
          <span className="text-amber-300 text-[11px] text-center">{status}</span>
          <span className="text-rose-300">
            {mode === 'ai' ? 'AI' : 'P2'} Fleet: {countRemainingShips(p2Board)}
          </span>
        </div>

        {phase === 'setup' && (
          <div className="flex-1 w-full flex flex-col items-center justify-center gap-3">
            <p className="text-xs font-bold text-sky-200">Your Fleet Formation (8×8)</p>
            <div className="w-[min(78vw,300px)] aspect-square grid grid-cols-8 gap-1 p-2 rounded-2xl bg-sky-950/80 border-2 border-sky-400/40">
              {p1Board.map((row, r) =>
                row.map((cell, c) => (
                  <div
                    key={`${r}-${c}`}
                    className={`rounded-md ${
                      cell === 'ship' ? 'bg-emerald-400 border border-emerald-200' : 'bg-sky-900/60'
                    }`}
                  />
                ))
              )}
            </div>
            <div className="flex items-center gap-2 w-full max-w-[300px]">
              <button
                type="button"
                onClick={() => {
                  setP1Board(createRandomBoard());
                  if (mode === '2p') setP2Board(createRandomBoard());
                  soundEngine.playTap();
                }}
                className="flex-1 min-h-[44px] rounded-2xl bg-white/15 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Shuffle className="w-4 h-4" />
                <span>Shuffle</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPhase('battle');
                  setStatus('Tap enemy waters to fire!');
                  soundEngine.playCountdownTick(true);
                }}
                className="flex-1 min-h-[44px] rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
              >
                <Crosshair className="w-4 h-4" />
                <span>Start Battle</span>
              </button>
            </div>
          </div>
        )}

        {phase === 'handoff' && (
          <div className="flex-1 w-full flex flex-col items-center justify-center gap-4 text-center p-4">
            <p className="text-lg font-black text-amber-300">Pass Device to Player {turn}</p>
            <p className="text-xs text-sky-200/80">Keep your ships hidden from your opponent!</p>
            <button
              type="button"
              onClick={() => {
                setPhase('battle');
                setStatus(`Player ${turn}: Select target square!`);
              }}
              className="px-6 min-h-[48px] rounded-2xl bg-gradient-to-r from-sky-400 to-blue-500 text-slate-950 font-black text-sm"
            >
              Ready — Show Radar
            </button>
          </div>
        )}

        {(phase === 'battle' || phase === 'done') && (
          <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-center gap-2">
            <p className="text-[11px] font-black uppercase tracking-wider text-rose-300">
              Enemy Waters — Tap to Strike
            </p>
            <div className="w-[min(74vw,275px)] aspect-square grid grid-cols-8 gap-1 p-1.5 rounded-2xl bg-slate-900 border-2 border-rose-400/40 shadow-lg">
              {viewTargetBoard.map((row, r) =>
                row.map((cell, c) => (
                  <button
                    key={`t-${r}-${c}`}
                    type="button"
                    onClick={() => fireAtEnemy(r, c)}
                    disabled={cell === 'hit' || cell === 'miss' || (isOnline ? !online.canPlay || !online.isMyTurn : mode === 'ai' && turn === 2)}
                    className={`rounded-md flex items-center justify-center text-xs font-black transition-all active:scale-90 ${
                      cell === 'hit'
                        ? 'bg-rose-500 text-white shadow-[0_0_8px_rgba(244,63,94,0.8)]'
                        : cell === 'miss'
                          ? 'bg-slate-700 text-sky-300'
                          : 'bg-sky-900/75 hover:bg-sky-700/80'
                    }`}
                  >
                    {cell === 'hit' ? '✕' : cell === 'miss' ? '•' : ''}
                  </button>
                ))
              )}
            </div>

            <p className="text-[10px] font-bold uppercase tracking-wider text-sky-300">Your Fleet Status</p>
            <div className="w-[min(42vw,145px)] aspect-square grid grid-cols-8 gap-0.5 p-1 rounded-xl bg-sky-950/80 border border-sky-400/30">
              {viewOwnBoard.map((row, r) =>
                row.map((cell, c) => (
                  <div
                    key={`o-${r}-${c}`}
                    className={`rounded-[2px] ${
                      cell === 'hit'
                        ? 'bg-rose-500'
                        : cell === 'ship'
                          ? 'bg-emerald-400'
                          : cell === 'miss'
                            ? 'bg-slate-600'
                            : 'bg-sky-900/50'
                    }`}
                  />
                ))
              )}
            </div>
          </div>
        )}
      </main>

      {!isOnline && winner && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#0F172A] border-2 border-amber-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">
              {winner === 1 ? 'Player 1 Fleet Victorious!' : mode === 'ai' ? 'AI Sunk Your Fleet!' : 'Player 2 Wins!'}
            </h2>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => resetGame(mode)}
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
