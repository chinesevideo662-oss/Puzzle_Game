import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, Radar, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { soundEngine } from '../utils/sound';
import { OnlineMultiplayerProps } from '../types/game';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface SeaBattleGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const GRID = 6;
const SUB_COUNT = 5;

function spawnSubPositions(): Set<number> {
  const s = new Set<number>();
  while (s.size < SUB_COUNT) {
    s.add(Math.floor(Math.random() * (GRID * GRID)));
  }
  return s;
}

function shotsToArray(shots: Record<number, 'hit' | 'miss'>): string[] {
  return Array.from({ length: GRID * GRID }, (_, idx) => shots[idx] || '');
}

function arrayToShots(arr: string[]): Record<number, 'hit' | 'miss'> {
  const out: Record<number, 'hit' | 'miss'> = {};
  arr.forEach((v, idx) => {
    if (v === 'hit' || v === 'miss') out[idx] = v;
  });
  return out;
}

export const SeaBattleGame: React.FC<SeaBattleGameProps> = ({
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
  const [turn, setTurn] = useState<1 | 2>(1);
  const [p1Subs, setP1Subs] = useState<Set<number>>(() => spawnSubPositions());
  const [p2Subs, setP2Subs] = useState<Set<number>>(() => spawnSubPositions());
  const [p1Shots, setP1Shots] = useState<Record<number, 'hit' | 'miss'>>({});
  const [p2Shots, setP2Shots] = useState<Record<number, 'hit' | 'miss'>>({});
  const [radarHints, setRadarHints] = useState<number[]>([]);
  const [sonarCharges, setSonarCharges] = useState(2);
  const [status, setStatus] = useState('Fire Torpedoes or use Sonar Ping!');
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
        const dur = Math.max(8, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(outcome, p1s * 35 + (outcome === 'win' ? 40 : 15), dur);
      }
    },
  });

  useEffect(() => {
    if (!isOnline || !online.room) return;
    setMode('2p');
    const payload = (online.room.statePayload || {}) as {
      p1Subs?: number[];
      p2Subs?: number[];
      p1Shots?: string[];
      p2Shots?: string[];
      p1Sonar?: number;
      p2Sonar?: number;
      status?: string;
    };
    if (Array.isArray(payload.p1Subs) && Array.isArray(payload.p2Subs)) {
      setP1Subs(new Set(payload.p1Subs));
      setP2Subs(new Set(payload.p2Subs));
    } else if (online.isHost && seededRoomRef.current !== online.room.roomId) {
      seededRoomRef.current = online.room.roomId;
      const s1 = spawnSubPositions();
      const s2 = spawnSubPositions();
      setP1Subs(s1);
      setP2Subs(s2);
      online.pushHostRealtimeState({
        p1Score: 0,
        p2Score: 0,
        force: true,
        statePayload: {
          p1Subs: Array.from(s1),
          p2Subs: Array.from(s2),
          p1Shots: Array(GRID * GRID).fill(''),
          p2Shots: Array(GRID * GRID).fill(''),
          p1Sonar: 2,
          p2Sonar: 2,
          status: 'Fire Torpedoes or use Sonar Ping!',
        },
      });
    }
    if (Array.isArray(payload.p1Shots)) setP1Shots(arrayToShots(payload.p1Shots));
    if (Array.isArray(payload.p2Shots)) setP2Shots(arrayToShots(payload.p2Shots));
    const mySonar = online.isHost ? payload.p1Sonar : payload.p2Sonar;
    if (typeof mySonar === 'number') setSonarCharges(mySonar);
    setTurn(online.room.currentTurnUid === online.room.hostUid ? 1 : 2);
    if (payload.status) setStatus(payload.status);
    if (online.room.status === 'finished' || online.room.status === 'abandoned') {
      setWinner(online.room.winnerUid === online.room.hostUid ? 1 : 2);
    } else {
      setWinner(null);
    }
  }, [isOnline, online.room, online.isHost]);

  const resetGame = useCallback((nextMode: 'ai' | '2p' = mode) => {
    setMode(nextMode);
    setTurn(1);
    setP1Subs(spawnSubPositions());
    setP2Subs(spawnSubPositions());
    setP1Shots({});
    setP2Shots({});
    setRadarHints([]);
    setSonarCharges(2);
    setWinner(null);
    setStatus('Fire Torpedoes or use Sonar Ping!');
    startMsRef.current = Date.now();
    reportedRef.current = false;
  }, [mode]);

  const countHits = (shots: Record<number, 'hit' | 'miss'>) => Object.values(shots).filter((v) => v === 'hit').length;

  const finishBattle = useCallback(
    (w: 1 | 2, score: number) => {
      setWinner(w);
      if (w === 1 || mode === '2p') soundEngine.playVictory();
      else soundEngine.playError();
      if (!reportedRef.current) {
        reportedRef.current = true;
        const dur = Math.max(8, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(w === 1 ? 'win' : mode === '2p' ? 'win' : 'loss', score, dur);
      }
    },
    [mode, onMatchFinish]
  );

  // AI Torpedo Turn
  useEffect(() => {
    if (isOnline || mode !== 'ai' || turn !== 2 || winner) return;
    const t = window.setTimeout(() => {
      const open: number[] = [];
      for (let i = 0; i < GRID * GRID; i++) {
        if (!p2Shots[i]) open.push(i);
      }
      if (open.length === 0) return;
      const idx = open[Math.floor(Math.random() * open.length)];
      const hit = p1Subs.has(idx);
      const next = { ...p2Shots, [idx]: hit ? 'hit' : 'miss' } as Record<number, 'hit' | 'miss'>;
      setP2Shots(next);
      if (hit) {
        soundEngine.playPop(2);
        setStatus('Enemy torpedo struck your submarine!');
        if (countHits(next) >= SUB_COUNT) {
          finishBattle(2, countHits(p1Shots) * 30);
          return;
        }
      } else {
        soundEngine.playTap();
        setStatus('Enemy missed! Launch torpedo!');
      }
      setTurn(1);
    }, 550);
    return () => clearTimeout(t);
  }, [finishBattle, mode, p1Shots, p1Subs, p2Shots, turn, winner]);

  const fireTorpedo = (idx: number) => {
    if (winner) return;
    if (isOnline) {
      if (!online.canPlay || !online.isMyTurn || !online.room) return;
    } else if (mode === 'ai' && turn === 2) {
      return;
    }

    const activeP: 1 | 2 = isOnline ? (online.isHost ? 1 : 2) : turn;
    const shots = activeP === 1 ? p1Shots : p2Shots;
    if (shots[idx]) return;

    const targetSubs = activeP === 1 ? p2Subs : p1Subs;
    const isHit = targetSubs.has(idx);
    const nextShots = { ...shots, [idx]: isHit ? 'hit' : 'miss' } as Record<number, 'hit' | 'miss'>;
    const nextP1Shots = activeP === 1 ? nextShots : p1Shots;
    const nextP2Shots = activeP === 2 ? nextShots : p2Shots;
    if (activeP === 1) setP1Shots(nextShots);
    else setP2Shots(nextShots);

    if (isOnline && online.room) {
      const hitsCount = countHits(nextShots);
      const sunkAll = hitsCount >= SUB_COUNT;
      const nextStatus = sunkAll
        ? `${online.myName} sank all submarines!`
        : isHit
          ? `SUBMARINE SUNK! (${hitsCount}/${SUB_COUNT}) Fire again!`
          : `Water splash! ${online.opponentName}'s turn`;
      setStatus(nextStatus);
      if (isHit) soundEngine.playPop(3);
      else soundEngine.playTap();

      const payload = (online.room.statePayload || {}) as { p1Sonar?: number; p2Sonar?: number };
      online.submitTurnMove({
        nextTurnUid: sunkAll || isHit ? online.myUid : online.opponentUid,
        p1Score: countHits(nextP1Shots),
        p2Score: countHits(nextP2Shots),
        status: sunkAll ? 'finished' : 'playing',
        winnerUid: sunkAll ? online.myUid : '',
        statePayload: {
          p1Subs: Array.from(p1Subs),
          p2Subs: Array.from(p2Subs),
          p1Shots: shotsToArray(nextP1Shots),
          p2Shots: shotsToArray(nextP2Shots),
          p1Sonar: typeof payload.p1Sonar === 'number' ? payload.p1Sonar : 2,
          p2Sonar: typeof payload.p2Sonar === 'number' ? payload.p2Sonar : 2,
          status: nextStatus,
        },
      }).catch(() => {});
      return;
    }

    if (isHit) {
      soundEngine.playPop(3);
      setStatus(`SUBMARINE SUNK! (${countHits(nextShots)}/${SUB_COUNT})`);
      if (countHits(nextShots) >= SUB_COUNT) {
        finishBattle(turn, SUB_COUNT * 35 + 40);
        return;
      }
    } else {
      soundEngine.playTap();
      setStatus('Water splash! Switching turn...');
      setTurn(turn === 1 ? 2 : 1);
    }
  };

  const triggerSonarPing = () => {
    if (sonarCharges <= 0 || winner) return;
    if (isOnline) {
      if (!online.canPlay || !online.isMyTurn) return;
    } else if (mode === 'ai' && turn === 2) {
      return;
    }
    const activeP: 1 | 2 = isOnline ? (online.isHost ? 1 : 2) : turn;
    const targetSubs = activeP === 1 ? p2Subs : p1Subs;
    const shots = activeP === 1 ? p1Shots : p2Shots;
    const hiddenSub = Array.from(targetSubs).find((idx) => !shots[idx]);
    if (hiddenSub !== undefined) {
      const r = Math.floor(hiddenSub / GRID);
      const rowIndices = Array.from({ length: GRID }, (_, c) => r * GRID + c);
      setRadarHints(rowIndices);
      const nextCharges = sonarCharges - 1;
      setSonarCharges(nextCharges);
      soundEngine.playArrowSlide();
      setStatus(`Sonar Ping: Sub detected on Row ${r + 1}!`);
      window.setTimeout(() => setRadarHints([]), 1600);
      if (isOnline && online.room) {
        const payload = (online.room.statePayload || {}) as { p1Sonar?: number; p2Sonar?: number };
        online.submitTurnMove({
          nextTurnUid: online.myUid,
          p1Score: countHits(p1Shots),
          p2Score: countHits(p2Shots),
          status: 'playing',
          winnerUid: '',
          incrementTurn: false,
          statePayload: {
            p1Subs: Array.from(p1Subs),
            p2Subs: Array.from(p2Subs),
            p1Shots: shotsToArray(p1Shots),
            p2Shots: shotsToArray(p2Shots),
            p1Sonar: online.isHost ? nextCharges : (payload.p1Sonar ?? 2),
            p2Sonar: !online.isHost ? nextCharges : (payload.p2Sonar ?? 2),
            status: `${online.myName} used Sonar Ping!`,
          },
        }).catch(() => {});
      }
    }
  };

  const activeShots = (isOnline ? (online.isHost ? 1 : 2) : turn) === 1 ? p1Shots : p2Shots;

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden bg-gradient-to-b from-[#042F2E] via-[#0F172A] to-[#020617] text-white select-none">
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
            Online Sea Battle · {online.isMyTurn ? 'Your Torpedo' : `${online.opponentName}'s Turn`}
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
              aria-label="Reset"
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

      <main className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 py-3 gap-3 max-w-md mx-auto w-full">
        <div className="w-full flex items-center justify-between text-xs font-black">
          <span className="text-emerald-300">
            P1 Hits: {countHits(p1Shots)}/{SUB_COUNT}
          </span>
          <span className="text-rose-300">
            {mode === 'ai' ? 'AI' : 'P2'} Hits: {countHits(p2Shots)}/{SUB_COUNT}
          </span>
        </div>

        <p className="text-xs font-bold text-teal-200 text-center">{status}</p>

        <div className="w-[min(82vw,320px)] aspect-square grid grid-cols-6 gap-1.5 p-2.5 rounded-3xl bg-[#042F2E] border-4 border-teal-400/50 shadow-2xl">
          {Array.from({ length: GRID * GRID }).map((_, idx) => {
            const shot = activeShots[idx];
            const pinged = radarHints.includes(idx);
            return (
              <button
                key={idx}
                type="button"
                disabled={Boolean(shot) || (isOnline ? !online.canPlay || !online.isMyTurn : mode === 'ai' && turn === 2)}
                onClick={() => fireTorpedo(idx)}
                className={`rounded-xl font-black text-base flex items-center justify-center transition-all active:scale-90 ${
                  shot === 'hit'
                    ? 'bg-rose-500 text-white shadow-[0_0_12px_rgba(244,63,94,0.8)]'
                    : shot === 'miss'
                      ? 'bg-slate-700 text-teal-300'
                      : pinged
                        ? 'bg-emerald-400/45 border-2 border-emerald-300 animate-pulse'
                        : 'bg-teal-900/70 hover:bg-teal-800 border border-teal-500/30'
                }`}
              >
                {shot === 'hit' ? '💥' : shot === 'miss' ? '•' : ''}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={sonarCharges <= 0 || (isOnline ? !online.canPlay || !online.isMyTurn : mode === 'ai' && turn === 2)}
          onClick={triggerSonarPing}
          className="px-5 min-h-[44px] rounded-2xl bg-emerald-400 disabled:bg-white/10 disabled:text-white/40 text-slate-950 font-black text-xs flex items-center gap-2 shadow"
        >
          <Radar className="w-4 h-4" />
          <span>Sonar Ping ({sonarCharges} left)</span>
        </button>
      </main>

      {!isOnline && winner && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#0F172A] border-2 border-teal-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">
              {winner === 1 ? 'Player 1 Wins Sea Battle!' : mode === 'ai' ? 'AI Fleet Wins!' : 'Player 2 Wins!'}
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
