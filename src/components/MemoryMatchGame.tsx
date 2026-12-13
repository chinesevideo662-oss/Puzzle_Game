import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  Compass,
  Crown,
  Flame,
  Gem,
  Grid3X3,
  Heart,
  Lightbulb,
  Lock,
  Moon,
  Pause,
  Play,
  Rocket,
  RotateCcw,
  Star,
  Sun,
  Trophy,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface MemoryMatchGameProps extends OnlineMultiplayerProps {
  unlockedLevel: number;
  completedLevels: Record<number, number>;
  hintsAvailable: number;
  onBack: () => void;
  onUseHint: () => boolean;
  onRequestHintAd: () => void;
  onLevelComplete: (level: number, moves: number, stars: number, score: number, durationSec: number) => void;
}

interface MemoryCard {
  uid: number;
  pairId: number;
  matched: boolean;
}

const SYMBOLS: { name: string; color: string; bg: string; icon: React.ReactNode }[] = [
  { name: 'Crown', color: '#FDE047', bg: '#854D0E', icon: <Crown className="w-7 h-7" /> },
  { name: 'Gem', color: '#38BDF8', bg: '#075985', icon: <Gem className="w-7 h-7" /> },
  { name: 'Flame', color: '#FB923C', bg: '#9A3412', icon: <Flame className="w-7 h-7" /> },
  { name: 'Rocket', color: '#C084FC', bg: '#581C87', icon: <Rocket className="w-7 h-7" /> },
  { name: 'Heart', color: '#FB7185', bg: '#881337', icon: <Heart className="w-7 h-7 fill-current" /> },
  { name: 'Zap', color: '#34D399', bg: '#065F46', icon: <Zap className="w-7 h-7" /> },
  { name: 'Compass', color: '#22D3EE', bg: '#155E75', icon: <Compass className="w-7 h-7" /> },
  { name: 'Trophy', color: '#FBBF24', bg: '#78350F', icon: <Trophy className="w-7 h-7" /> },
  { name: 'Moon', color: '#A5B4FC', bg: '#312E81', icon: <Moon className="w-7 h-7" /> },
  { name: 'Sun', color: '#FACC15', bg: '#713F12', icon: <Sun className="w-7 h-7" /> },
];

function getMemoryGridConfig(level: number): { cols: number; pairs: number } {
  if (level <= 4) return { cols: 4, pairs: 6 }; // 4x3 = 12
  if (level <= 12) return { cols: 4, pairs: 8 }; // 4x4 = 16
  return { cols: 4, pairs: 10 }; // 4x5 = 20
}

function buildShuffledDeck(pairs: number): MemoryCard[] {
  const raw: MemoryCard[] = [];
  let uid = 1;
  for (let p = 0; p < pairs; p++) {
    raw.push({ uid: uid++, pairId: p, matched: false });
    raw.push({ uid: uid++, pairId: p, matched: false });
  }
  for (let i = raw.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [raw[i], raw[j]] = [raw[j], raw[i]];
  }
  return raw;
}

export const MemoryMatchGame: React.FC<MemoryMatchGameProps> = ({
  unlockedLevel,
  completedLevels,
  hintsAvailable,
  onBack,
  onUseHint,
  onRequestHintAd,
  onLevelComplete,
  currentUserUid,
  currentPlayerAvatar,
  activeOnlineRoom,
  onReplaceOnlineRoom,
  onOpenFriends,
  onRecordOnlineResult,
}) => {
  const isOnline = Boolean(activeOnlineRoom?.gameType === 'memory' && currentUserUid);
  const [level, setLevel] = useState(unlockedLevel);
  const [vsMode, setVsMode] = useState<'1p' | '2p'>('1p');
  const cfg = getMemoryGridConfig(isOnline || vsMode === '2p' ? 10 : level);

  const [cards, setCards] = useState<MemoryCard[]>(() => buildShuffledDeck(cfg.pairs));
  const [flippedIndices, setFlippedIndices] = useState<number[]>([]);
  const [hintIndices, setHintIndices] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [combo, setCombo] = useState(0);
  const [score, setScore] = useState(0);
  const [p1Pairs, setP1Pairs] = useState(0);
  const [p2Pairs, setP2Pairs] = useState(0);
  const [turn, setTurn] = useState<1 | 2>(1);
  const [seconds, setSeconds] = useState(0);
  const [locked, setLocked] = useState(false);
  const [paused, setPaused] = useState(false);
  const [won, setWon] = useState(false);
  const [showStages, setShowStages] = useState(false);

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
  const mismatchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (mismatchTimerRef.current !== null) {
        window.clearTimeout(mismatchTimerRef.current);
      }
    };
  }, []);

  // Host initializes shared 16-card deck for online match, both players sync statePayload
  useEffect(() => {
    if (!isOnline || !online.room) return;
    if (mismatchTimerRef.current !== null && online.room.turnNumber === 0) {
      window.clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
      setLocked(false);
    }
    const payload = online.room.statePayload as Record<string, unknown> | undefined;
    if (!payload || !Array.isArray(payload.cards)) {
      if (online.isHost) {
        const fresh = buildShuffledDeck(8);
        setCards(fresh);
        setFlippedIndices([]);
        setP1Pairs(0);
        setP2Pairs(0);
        setTurn(1);
        setWon(false);
        setLocked(false);
        onlineRef.current.pushHostRealtimeState({
          statePayload: {
            cards: fresh,
            flipped: [],
            p1Pairs: 0,
            p2Pairs: 0,
            turn: 1,
            moves: 0,
          },
          p1Score: 0,
          p2Score: 0,
          force: true,
        });
      }
      return;
    }

    const syncedCards = payload.cards as MemoryCard[];
    setCards(syncedCards);
    setFlippedIndices((payload.flipped as number[]) || []);
    setP1Pairs((payload.p1Pairs as number) || 0);
    setP2Pairs((payload.p2Pairs as number) || 0);
    setTurn((payload.turn as 1 | 2) || 1);
    setMoves((payload.moves as number) || 0);
    setWon(syncedCards.every((c) => c.matched));
  }, [isOnline, online.room, online.isHost]);

  const initStage = useCallback((lvl: number, nextVsMode: '1p' | '2p' = vsMode) => {
    const c = getMemoryGridConfig(nextVsMode === '2p' ? 10 : lvl);
    setCards(buildShuffledDeck(c.pairs));
    setFlippedIndices([]);
    setHintIndices([]);
    setMoves(0);
    setCombo(0);
    setScore(0);
    setP1Pairs(0);
    setP2Pairs(0);
    setTurn(1);
    setSeconds(0);
    setLocked(false);
    setPaused(false);
    setWon(false);
  }, [vsMode]);

  useEffect(() => {
    if (isOnline) return;
    initStage(level, vsMode);
  }, [level, vsMode, isOnline, initStage]);

  useEffect(() => {
    if (won || paused) return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [won, paused]);

  const handleCardTap = (idx: number) => {
    if (won || paused || locked) return;
    if (isOnline && (!online.canPlay || !online.isMyTurn)) return;
    if (cards[idx].matched || flippedIndices.includes(idx)) return;

    soundEngine.playTap();
    setHintIndices([]);
    const nextFlipped = [...flippedIndices, idx];
    setFlippedIndices(nextFlipped);

    if (nextFlipped.length < 2) {
      if (isOnline && online.room) {
        online.submitTurnMove({
          nextTurnUid: online.myUid,
          p1Score: p1Pairs,
          p2Score: p2Pairs,
          status: 'playing',
          winnerUid: '',
          incrementTurn: false,
          statePayload: {
            cards,
            flipped: nextFlipped,
            p1Pairs,
            p2Pairs,
            turn,
            moves,
          },
        });
      }
      return;
    }

    const [aIdx, bIdx] = nextFlipped;
    const nextMoves = moves + 1;
    setMoves(nextMoves);

    if (cards[aIdx].pairId === cards[bIdx].pairId) {
      const nextCombo = combo + 1;
      const pts = 100 + (nextCombo - 1) * 40;
      const nextScore = score + pts;
      setCombo(nextCombo);
      setScore(nextScore);
      const actor: 1 | 2 = isOnline ? (online.isHost ? 1 : 2) : turn;
      const nextP1 = actor === 1 ? p1Pairs + 1 : p1Pairs;
      const nextP2 = actor === 2 ? p2Pairs + 1 : p2Pairs;
      if (isOnline || vsMode === '2p') {
        setP1Pairs(nextP1);
        setP2Pairs(nextP2);
      }
      soundEngine.playPop(Math.min(5, nextCombo));

      const updated = cards.map((card, i) =>
        i === aIdx || i === bIdx ? { ...card, matched: true } : card
      );
      setCards(updated);
      setFlippedIndices([]);

      const allDone = updated.every((c) => c.matched);
      if (allDone) {
        soundEngine.playVictory();
        setWon(true);
      }

      if (isOnline && online.room) {
        const winnerUid = !allDone
          ? ''
          : nextP1 === nextP2
            ? 'draw'
            : nextP1 > nextP2
              ? online.room.hostUid
              : online.room.guestUid;
        online.submitTurnMove({
          nextTurnUid: online.myUid,
          p1Score: nextP1,
          p2Score: nextP2,
          status: allDone ? 'finished' : 'playing',
          winnerUid,
          statePayload: {
            cards: updated,
            flipped: [],
            p1Pairs: nextP1,
            p2Pairs: nextP2,
            turn: actor,
            moves: nextMoves,
          },
        });
      } else if (allDone) {
        const targetMoves = cfg.pairs + 4;
        const stars = nextMoves <= targetMoves ? 3 : nextMoves <= targetMoves + 5 ? 2 : 1;
        onLevelComplete(level, nextMoves, stars, vsMode === '2p' ? Math.max(nextP1, nextP2) * 100 : nextScore, seconds);
      }
    } else {
      setCombo(0);
      setLocked(true);
      if (isOnline && online.room) {
        online.submitTurnMove({
          nextTurnUid: online.myUid,
          p1Score: p1Pairs,
          p2Score: p2Pairs,
          status: 'playing',
          winnerUid: '',
          incrementTurn: false,
          statePayload: {
            cards,
            flipped: nextFlipped,
            p1Pairs,
            p2Pairs,
            turn,
            moves: nextMoves,
          },
        });
      }
      if (mismatchTimerRef.current !== null) {
        window.clearTimeout(mismatchTimerRef.current);
      }
      const actorAtMismatch: 1 | 2 = isOnline ? (onlineRef.current.isHost ? 1 : 2) : turn;
      const nextTurn: 1 | 2 = actorAtMismatch === 1 ? 2 : 1;
      const snapCards = cards;
      const snapP1 = p1Pairs;
      const snapP2 = p2Pairs;
      const roomIdAtMismatch = online.room?.roomId;
      mismatchTimerRef.current = window.setTimeout(() => {
        mismatchTimerRef.current = null;
        setFlippedIndices([]);
        setLocked(false);
        const ol = onlineRef.current;
        if (isOnline && ol.room) {
          if (ol.room.roomId !== roomIdAtMismatch || !ol.isMyTurn) return;
          setTurn(nextTurn);
          ol.submitTurnMove({
            nextTurnUid: ol.opponentUid,
            p1Score: snapP1,
            p2Score: snapP2,
            status: 'playing',
            winnerUid: '',
            statePayload: {
              cards: snapCards,
              flipped: [],
              p1Pairs: snapP1,
              p2Pairs: snapP2,
              turn: nextTurn,
              moves: nextMoves,
            },
          });
        } else if (vsMode === '2p') {
          setTurn(nextTurn);
        }
      }, 650);
    }
  };

  const handleHint = () => {
    if (won || paused || locked) return;
    if (hintsAvailable <= 0) {
      onRequestHintAd();
      return;
    }
    const map = new Map<number, number[]>();
    cards.forEach((c, idx) => {
      if (!c.matched) {
        const list = map.get(c.pairId) || [];
        list.push(idx);
        map.set(c.pairId, list);
      }
    });
    for (const pair of map.values()) {
      if (pair.length >= 2 && onUseHint()) {
        soundEngine.playTap();
        setHintIndices(pair.slice(0, 2));
        window.setTimeout(() => setHintIndices([]), 1600);
        return;
      }
    }
  };

  const matchedPairs = cards.filter((c) => c.matched).length / 2;
  const rows = Math.max(1, Math.ceil(cards.length / cfg.cols));
  const aspectW = cfg.cols * 3;
  const aspectH = rows * 4;

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-gradient-to-b from-[#063834] via-[#042322] to-[#021212] text-white select-none">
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
      <header className="shrink-0 z-30 bg-black/45 backdrop-blur-md border-b border-teal-400/25 px-3 sm:px-6 h-12 sm:h-14 flex items-center justify-between gap-2">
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
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
            aria-label="Back to Home"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-sm sm:text-base font-black leading-tight">Memory Match</h1>
            <p className="text-[10px] sm:text-[11px] text-teal-200/75">
              {isOnline ? `Online Match · ${seconds}s` : vsMode === '2p' ? `2P Versus · ${seconds}s` : `Stage ${level} · ${seconds}s`}
            </p>
          </div>
        </div>

        {!isOnline && (
          <div className="flex items-center gap-1.5">
            <div className="flex p-0.5 rounded-xl bg-black/40 border border-white/15">
              {(['1p', '2p'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setVsMode(m)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase ${
                    vsMode === m ? 'bg-teal-400 text-slate-950' : 'text-teal-200/75'
                  }`}
                >
                  {m}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onOpenFriends?.()}
                className="px-2 py-1 rounded-lg text-[10px] font-black uppercase text-emerald-300 flex items-center gap-0.5"
              >
                <Wifi className="w-3 h-3" />
                <span>Online</span>
              </button>
            </div>
            {vsMode === '1p' && (
              <button
                type="button"
                onClick={() => setShowStages(true)}
                className="min-h-[34px] px-2.5 rounded-xl bg-teal-400/20 border border-teal-400/35 text-xs font-bold text-teal-200 flex items-center gap-1"
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                <span>Stages</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl bg-white/10"
              aria-label={paused ? 'Resume' : 'Pause'}
            >
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
          </div>
        )}
      </header>

      <main className="flex-1 min-h-0 w-full px-3 sm:px-6 py-2 flex flex-col items-center justify-between gap-2">
        {isOnline || vsMode === '2p' ? (
          <div className="w-full max-w-3xl shrink-0 grid grid-cols-3 gap-2 text-center">
            <div className={`rounded-2xl bg-black/35 border py-1.5 ${turn === 1 ? 'border-amber-300 ring-1 ring-amber-300' : 'border-teal-400/25'}`}>
              <p className="text-[10px] text-teal-200/70 truncate px-1">{isOnline ? (online.room?.player1Name || 'Player 1') : 'Player 1'}</p>
              <p className="text-base sm:text-lg font-black tabular-nums text-sky-300">{p1Pairs} Pairs</p>
            </div>
            <div className="rounded-2xl bg-black/35 border border-teal-400/25 py-1.5">
              <p className="text-[10px] text-teal-200/70">{isOnline ? (online.isMyTurn ? 'Your Turn' : 'Wait Turn') : 'Turn · Time'}</p>
              <p className="text-base sm:text-lg font-black tabular-nums text-amber-300">P{turn} · {seconds}s</p>
            </div>
            <div className={`rounded-2xl bg-black/35 border py-1.5 ${turn === 2 ? 'border-amber-300 ring-1 ring-amber-300' : 'border-teal-400/25'}`}>
              <p className="text-[10px] text-teal-200/70 truncate px-1">{isOnline ? (online.room?.player2Name || 'Player 2') : 'Player 2'}</p>
              <p className="text-base sm:text-lg font-black tabular-nums text-rose-300">{p2Pairs} Pairs</p>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-3xl shrink-0 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-black/35 border border-teal-400/25 py-1.5">
              <p className="text-[10px] text-teal-200/70">Matched</p>
              <p className="text-base sm:text-lg font-black tabular-nums text-emerald-300">
                {matchedPairs}/{cfg.pairs}
              </p>
            </div>
            <div className="rounded-2xl bg-black/35 border border-teal-400/25 py-1.5">
              <p className="text-[10px] text-teal-200/70">Moves · Time</p>
              <p className="text-base sm:text-lg font-black tabular-nums">{moves} · {seconds}s</p>
            </div>
            <div className="rounded-2xl bg-black/35 border border-teal-400/25 py-1.5">
              <p className="text-[10px] text-teal-200/70">Score</p>
              <p className="text-base sm:text-lg font-black tabular-nums text-amber-300">{score}</p>
            </div>
          </div>
        )}

        {/* Card Grid */}
        <div className="game-stage">
          <div
            className="relative grid gap-2"
            style={{
              width: `min(100cqw, calc(100cqh * ${aspectW / aspectH}))`,
              height: `min(100cqh, calc(100cqw * ${aspectH / aspectW}))`,
              gridTemplateColumns: `repeat(${cfg.cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
            }}
          >
          {cards.map((card, idx) => {
            const isFaceUp = card.matched || flippedIndices.includes(idx) || hintIndices.includes(idx);
            const sym = SYMBOLS[card.pairId % SYMBOLS.length];
            const isHintGlow = hintIndices.includes(idx);

            return (
              <button
                key={card.uid}
                type="button"
                onClick={() => handleCardTap(idx)}
                className={`w-full h-full rounded-2xl border-2 flex items-center justify-center transition-all duration-200 active:scale-95 shadow-lg ${
                  card.matched
                    ? 'border-emerald-400/80 opacity-85 scale-[0.97]'
                    : isFaceUp
                      ? isHintGlow
                        ? 'border-amber-300 ring-2 ring-amber-300 animate-pulse'
                        : 'border-white/75'
                      : 'border-sky-300/60 bg-gradient-to-b from-blue-500 to-indigo-700 hover:brightness-110'
                }`}
                style={isFaceUp ? { backgroundColor: sym.bg, color: sym.color } : undefined}
                aria-label={isFaceUp ? sym.name : `Hidden card ${idx + 1}`}
              >
                {isFaceUp ? (
                  <div className="animate-pop">{sym.icon}</div>
                ) : (
                  <div className="w-9 h-9 rounded-full bg-white/15 border border-white/25 flex items-center justify-center">
                    <Star className="w-5 h-5 text-amber-300 fill-amber-300" />
                  </div>
                )}
              </button>
            );
          })}

          {paused && (
            <div className="absolute inset-0 bg-black/85 backdrop-blur-xs rounded-2xl flex flex-col items-center justify-center gap-3 z-20">
              <p className="text-xl font-black">Paused</p>
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="px-6 min-h-[44px] rounded-xl bg-teal-400 text-slate-950 font-black text-sm"
              >
                Resume
              </button>
            </div>
          )}
          </div>
        </div>

        {!isOnline && (
          <div className="w-full max-w-2xl shrink-0 flex items-center gap-2.5 pb-1">
            <button
              type="button"
              onClick={handleHint}
              disabled={won || paused}
              className="flex-1 min-h-[44px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
            >
              <Lightbulb className="w-4 h-4" />
              <span>Reveal Pair ({hintsAvailable})</span>
            </button>
            <button
              type="button"
              onClick={() => initStage(level)}
              className="flex-1 min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restart</span>
            </button>
          </div>
        )}
      </main>

      {showStages && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#072B28] border border-teal-400/35 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-teal-200">Select Memory Stage (1–20)</h2>
              <button
                type="button"
                onClick={() => setShowStages(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2 max-h-[60vh] overflow-y-auto pr-1">
              {Array.from({ length: 20 }, (_, i) => i + 1).map((lv) => {
                const open = lv <= unlockedLevel;
                const stars = completedLevels[lv] || 0;
                return (
                  <button
                    key={lv}
                    type="button"
                    disabled={!open}
                    onClick={() => {
                      soundEngine.playTap();
                      setLevel(lv);
                      setShowStages(false);
                    }}
                    className={`rounded-xl py-2.5 border flex flex-col items-center gap-1 text-xs font-black ${
                      lv === level
                        ? 'bg-teal-400 text-slate-950 border-teal-200'
                        : open
                          ? 'bg-white/10 border-teal-400/25'
                          : 'bg-black/30 border-white/5 text-white/30'
                    }`}
                  >
                    {open ? (
                      <>
                        <span>{lv}</span>
                        <div className="flex gap-0.5">
                          {[1, 2, 3].map((s) => (
                            <Star
                              key={s}
                              className={`w-2.5 h-2.5 ${s <= stars ? 'text-amber-400 fill-amber-400' : 'opacity-25'}`}
                            />
                          ))}
                        </div>
                      </>
                    ) : (
                      <Lock className="w-3.5 h-3.5 my-1" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {won && !isOnline && (
        <div className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#072B28] border border-teal-400/40 p-6 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-teal-400/20 flex items-center justify-center animate-pop">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">
              {vsMode === '2p'
                ? p1Pairs > p2Pairs
                  ? 'Player 1 Wins!'
                  : p2Pairs > p1Pairs
                    ? 'Player 2 Wins!'
                    : 'Draw Match!'
                : 'All Pairs Matched!'}
            </h2>
            <p className="text-sm text-teal-100/80 tabular-nums">
              {vsMode === '2p'
                ? `P1 ${p1Pairs} – P2 ${p2Pairs} Pairs · ${moves} moves`
                : `Stage ${level} · ${moves} moves · ${score} pts`}
            </p>
            <div className="space-y-2">
              {vsMode === '1p' && level < 20 && (
                <button
                  type="button"
                  onClick={() => setLevel((l) => l + 1)}
                  className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-teal-400 to-emerald-400 text-slate-950 font-black text-sm"
                >
                  Next Stage ({level + 1})
                </button>
              )}
              <button
                type="button"
                onClick={() => initStage(level, vsMode)}
                className="w-full min-h-[44px] rounded-xl bg-white/10 text-white font-bold text-sm"
              >
                Play Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
