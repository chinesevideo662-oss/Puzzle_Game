import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface LastSashimiGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

interface PlateItem {
  id: number;
  kind: 'salmon' | 'tuna' | 'shrimp' | 'tamago' | 'wasabi';
  emoji: string;
  label: string;
  pts: number;
  claimedBy: 0 | 1 | 2;
}

const SUSHI_MENU: Omit<PlateItem, 'id' | 'claimedBy'>[] = [
  { kind: 'salmon', emoji: '🍣', label: 'Salmon', pts: 20 },
  { kind: 'tuna', emoji: '🍙', label: 'Onigiri', pts: 15 },
  { kind: 'shrimp', emoji: '🍤', label: 'Tempura', pts: 25 },
  { kind: 'tamago', emoji: '🍥', label: 'Narutomaki', pts: 15 },
];

const KIND_CODES: PlateItem['kind'][] = ['salmon', 'tuna', 'shrimp', 'tamago', 'wasabi'];
const KIND_META: Record<PlateItem['kind'], { emoji: string; label: string; pts: number }> = {
  salmon: { emoji: '🍣', label: 'Salmon', pts: 20 },
  tuna: { emoji: '🍙', label: 'Onigiri', pts: 15 },
  shrimp: { emoji: '🍤', label: 'Tempura', pts: 25 },
  tamago: { emoji: '🍥', label: 'Narutomaki', pts: 15 },
  wasabi: { emoji: '🤢', label: 'Wasabi Trap', pts: -25 },
};

export const LastSashimiGame: React.FC<LastSashimiGameProps> = ({
  onBack,
  onMatchFinish,
  activeOnlineRoom,
  currentUserUid,
  currentPlayerAvatar,
  onReplaceOnlineRoom,
  onOpenFriends,
  onRecordOnlineResult,
}) => {
  const [mode, setMode] = useState<'ai' | '2p'>('ai');
  const [plates, setPlates] = useState<PlateItem[]>([]);
  const [targetKind, setTargetKind] = useState<PlateItem['kind']>('salmon');
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [timeLeft, setTimeLeft] = useState(40);
  const [winner, setWinner] = useState<'P1' | 'P2' | 'DRAW' | null>(null);

  const isOnline = Boolean(activeOnlineRoom && currentUserUid);
  const isHostPlayer = activeOnlineRoom?.hostUid === currentUserUid;
  const online = useOnlineMatch({
    initialRoom: activeOnlineRoom,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1, p2) => {
      onRecordOnlineResult?.(outcome, isHostPlayer ? p1 : p2, 40);
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  const nextIdRef = useRef(1);
  const p1Ref = useRef(0);
  const p2Ref = useRef(0);
  const timeLeftRef = useRef(40);
  const targetKindRef = useRef<PlateItem['kind']>('salmon');
  const reportedRef = useRef(false);
  const guestSeqRef = useRef(0);
  const lastHandledGuestSeqRef = useRef(0);
  const roomRef = useRef(online.room);
  const platesRef = useRef(plates);

  roomRef.current = online.room;
  targetKindRef.current = targetKind;
  platesRef.current = plates;

  const pushOnlineSnapshot = useCallback(
    (items: PlateItem[], tKind: PlateItem['kind'], tLeft: number, winState: 'P1' | 'P2' | 'DRAW' | null = null) => {
      const onl = onlineRef.current;
      if (!isOnline || !onl.isHost || !onl.room) return;
      onl.pushHostRealtimeState({
        statePayload: {
          target: tKind,
          t: tLeft,
          plates: items.flatMap((p) => [p.id, KIND_CODES.indexOf(p.kind), p.claimedBy]),
        },
        p1Score: p1Ref.current,
        p2Score: p2Ref.current,
        status: winState ? 'finished' : 'playing',
        winnerUid: winState
          ? winState === 'DRAW'
            ? 'draw'
            : winState === 'P1'
              ? onl.room.hostUid
              : onl.room.guestUid
          : '',
        force: true,
      });
    },
    [isOnline]
  );

  const spawnRound = useCallback(() => {
    const pickedTarget = SUSHI_MENU[Math.floor(Math.random() * SUSHI_MENU.length)];
    setTargetKind(pickedTarget.kind);
    targetKindRef.current = pickedTarget.kind;

    const items: PlateItem[] = [];
    for (let i = 0; i < 3; i++) {
      items.push({ id: nextIdRef.current++, ...pickedTarget, claimedBy: 0 });
    }
    while (items.length < 9) {
      if (Math.random() < 0.22) {
        items.push({ id: nextIdRef.current++, kind: 'wasabi', emoji: '🤢', label: 'Wasabi Trap', pts: -25, claimedBy: 0 });
      } else {
        const alt = SUSHI_MENU[Math.floor(Math.random() * SUSHI_MENU.length)];
        items.push({ id: nextIdRef.current++, ...alt, claimedBy: 0 });
      }
    }
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    setPlates(items);
    if (isOnline && online.isHost) {
      pushOnlineSnapshot(items, pickedTarget.kind, timeLeftRef.current, null);
    }
  }, [isOnline, online.isHost, pushOnlineSnapshot]);

  const resetGame = useCallback(
    (nextMode: 'ai' | '2p' = mode) => {
      setMode(nextMode);
      p1Ref.current = 0;
      p2Ref.current = 0;
      timeLeftRef.current = 40;
      setP1Score(0);
      setP2Score(0);
      setTimeLeft(40);
      setWinner(null);
      reportedRef.current = false;
      spawnRound();
    },
    [mode, spawnRound]
  );

  useEffect(() => {
    if (!isOnline || online.isHost) {
      spawnRound();
    }
  }, [spawnRound, isOnline, online.isHost]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    lastHandledGuestSeqRef.current = 0;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && !online.room.statePayload?.plates) {
      p1Ref.current = 0;
      p2Ref.current = 0;
      timeLeftRef.current = 40;
      setP1Score(0);
      setP2Score(0);
      setTimeLeft(40);
      setWinner(null);
      if (online.isHost) spawnRound();
    }
  }, [isOnline, online.room?.roomId, online.isHost, spawnRound]);

  // Guest mirrors Host board
  useEffect(() => {
    if (!isOnline || online.isHost || !online.room) return;
    const r = online.room;
    setP1Score(r.p1Score);
    setP2Score(r.p2Score);
    const sp = r.statePayload || {};
    if (typeof sp.target === 'string' && KIND_META[sp.target as PlateItem['kind']]) {
      setTargetKind(sp.target as PlateItem['kind']);
    }
    if (typeof sp.t === 'number') setTimeLeft(sp.t);
    if (Array.isArray(sp.plates)) {
      const rebuilt: PlateItem[] = [];
      for (let i = 0; i + 2 < sp.plates.length; i += 3) {
        const kind = KIND_CODES[Number(sp.plates[i + 1])] || 'salmon';
        const meta = KIND_META[kind];
        const claimed = Number(sp.plates[i + 2]);
        rebuilt.push({
          id: Number(sp.plates[i]),
          kind,
          emoji: meta.emoji,
          label: meta.label,
          pts: meta.pts,
          claimedBy: claimed === 1 ? 1 : claimed === 2 ? 2 : 0,
        });
      }
      setPlates(rebuilt);
    }
    if (r.status === 'finished' || r.status === 'abandoned') {
      setWinner(!r.winnerUid || r.winnerUid === 'draw' ? 'DRAW' : r.winnerUid === r.hostUid ? 'P1' : 'P2');
    }
  }, [isOnline, online.isHost, online.room]);

  // Countdown timer (Host only when online)
  useEffect(() => {
    if (winner) return;
    if (isOnline && (!online.isHost || !online.canPlay)) return;

    if (timeLeft <= 0) {
      const w = p1Ref.current > p2Ref.current ? 'P1' : p2Ref.current > p1Ref.current ? 'P2' : 'DRAW';
      setWinner(w);
      if (w === 'P1' || (mode === '2p' && w !== 'DRAW')) soundEngine.playVictory();
      else if (w === 'P2') soundEngine.playError();
      else soundEngine.playTap();

      if (isOnline && online.isHost) {
        pushOnlineSnapshot(platesRef.current, targetKindRef.current, 0, w);
      } else if (!isOnline && !reportedRef.current) {
        reportedRef.current = true;
        onMatchFinish(w === 'P1' ? 'win' : w === 'DRAW' ? 'draw' : mode === '2p' ? 'win' : 'loss', p1Ref.current, 40);
      }
      return;
    }

    const t = window.setTimeout(() => {
      setTimeLeft((s) => {
        const nxt = s - 1;
        timeLeftRef.current = Math.max(0, nxt);
        return nxt;
      });
    }, 1000);
    return () => clearTimeout(t);
  }, [mode, onMatchFinish, timeLeft, winner, isOnline, online.isHost, online.canPlay, pushOnlineSnapshot]);

  const grabPlate = useCallback(
    (plateId: number, player: 1 | 2) => {
      if (winner) return;
      const onl = onlineRef.current;
      if (isOnline && !onl.canPlay) return;

      if (isOnline && !onl.isHost) {
        guestSeqRef.current += 1;
        onl.pushGuestRealtimeState({ grab: { plateId, seq: guestSeqRef.current } }, true);
        return;
      }

      setPlates((prev) => {
        const idx = prev.findIndex((p) => p.id === plateId);
        if (idx === -1 || prev[idx].claimedBy !== 0) return prev;
        const item = prev[idx];
        const isOrder = item.kind === targetKindRef.current;
        const delta = item.kind === 'wasabi' ? -25 : isOrder ? item.pts + 10 : 5;

        if (player === 1) {
          p1Ref.current = Math.max(0, p1Ref.current + delta);
          setP1Score(p1Ref.current);
        } else {
          p2Ref.current = Math.max(0, p2Ref.current + delta);
          setP2Score(p2Ref.current);
        }

        if (item.kind === 'wasabi') soundEngine.playError();
        else soundEngine.playPop(isOrder ? 3 : 1);

        const next = prev.map((p) => (p.id === plateId ? { ...p, claimedBy: player } : p));
        if (isOnline && onl.isHost) {
          pushOnlineSnapshot(next, targetKindRef.current, timeLeftRef.current, null);
        }
        const remainingValid = next.filter((p) => p.claimedBy === 0 && p.kind === targetKindRef.current).length;
        if (remainingValid === 0) {
          window.setTimeout(spawnRound, 320);
        }
        return next;
      });
    },
    [spawnRound, winner, isOnline, pushOnlineSnapshot]
  );

  // Host handles incoming Guest grabs
  useEffect(() => {
    if (!isOnline || !online.isHost || !online.room) return;
    const gGrab = online.room.guestState?.grab as { plateId?: number; seq?: number } | undefined;
    if (gGrab && typeof gGrab.seq === 'number' && gGrab.seq > lastHandledGuestSeqRef.current && typeof gGrab.plateId === 'number') {
      lastHandledGuestSeqRef.current = gGrab.seq;
      grabPlate(gGrab.plateId, 2);
    }
  }, [isOnline, online.isHost, online.room, grabPlate]);

  // AI opponent grabs sushi periodically (offline 1P only)
  useEffect(() => {
    if (isOnline || mode !== 'ai' || winner) return;
    const t = window.setInterval(() => {
      const open = plates.filter((p) => p.claimedBy === 0 && p.kind !== 'wasabi');
      if (open.length === 0) return;
      const preferred = open.filter((p) => p.kind === targetKind);
      const pick = preferred.length > 0 && Math.random() < 0.7 ? preferred[0] : open[Math.floor(Math.random() * open.length)];
      grabPlate(pick.id, 2);
    }, 950);
    return () => clearInterval(t);
  }, [grabPlate, mode, plates, targetKind, winner, isOnline]);

  const handleExit = () => {
    if (isOnline) online.forfeitMatch().catch(() => {});
    onBack();
  };

  const orderMeta = SUSHI_MENU.find((m) => m.kind === targetKind) || SUSHI_MENU[0];
  const myPlayerNum: 1 | 2 = isOnline && !online.isHost ? 2 : 1;

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden bg-gradient-to-b from-[#450A0A] via-[#7F1D1D] to-[#0F172A] text-white select-none">
      {isOnline && (
        <OnlineRoomOverlays
          room={online.room}
          currentUserUid={currentUserUid}
          countdown={online.countdown}
          browserOffline={online.browserOffline}
          reconnecting={online.reconnecting}
          onReconnect={online.handleReconnect}
          onPlayAgain={online.triggerRematch}
          onExitRoom={handleExit}
        />
      )}

      <header className="shrink-0 px-3 pt-2.5 pb-2 flex items-center justify-between gap-2 border-b border-white/10 bg-black/30">
        <button
          type="button"
          onClick={handleExit}
          className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-1.5 text-xs font-bold"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>{isOnline ? 'Exit' : 'Back'}</span>
        </button>

        {!isOnline ? (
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
            {onOpenFriends && (
              <button
                type="button"
                onClick={onOpenFriends}
                className="px-2.5 py-1 rounded-lg text-[11px] font-black text-emerald-300 flex items-center gap-1"
              >
                <Wifi className="w-3.5 h-3.5" />
                <span>Online</span>
              </button>
            )}
          </div>
        ) : (
          <div className="text-xs font-black text-amber-300">Tap plates fast!</div>
        )}

        {!isOnline ? (
          <button
            type="button"
            onClick={() => resetGame(mode)}
            className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
            aria-label="Restart"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        ) : (
          <div className="w-9" />
        )}
      </header>

      <div className="shrink-0 px-4 py-2 flex items-center justify-between max-w-md mx-auto w-full text-xs font-black">
        <div className="px-3 py-1.5 rounded-xl bg-sky-500/20 border border-sky-400/40 truncate max-w-[115px]">
          {isOnline ? online.room?.player1Name || 'P1' : 'P1'}: <span className="tabular-nums text-white">{p1Score}</span>
        </div>
        <div className="px-3 py-1 rounded-full bg-black/45 border border-amber-400/50 text-amber-300 tabular-nums">
          ⏱ {timeLeft}s
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-rose-500/20 border border-rose-400/40 truncate max-w-[115px]">
          {isOnline ? online.room?.player2Name || 'P2' : mode === 'ai' ? 'Chef Bot' : 'P2'}: <span className="tabular-nums text-white">{p2Score}</span>
        </div>
      </div>

      <div className="shrink-0 mx-auto px-5 py-2 rounded-2xl bg-amber-400/20 border-2 border-amber-300/60 flex items-center gap-2">
        <span className="text-2xl">{orderMeta.emoji}</span>
        <div className="leading-tight">
          <p className="text-[10px] font-bold uppercase text-amber-200">Chef&apos;s Bonus Order (+30)</p>
          <p className="text-sm font-black text-white">Grab {orderMeta.label}! Avoid 🤢</p>
        </div>
      </div>

      <main className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 py-2 max-w-md mx-auto w-full gap-3">
        <div className="w-full grid grid-cols-3 gap-2.5 p-3 rounded-3xl bg-[#27130B] border-4 border-amber-700 shadow-2xl">
          {plates.map((plate) => (
            <div
              key={plate.id}
              className={`aspect-square rounded-2xl border-2 flex flex-col items-center justify-center p-1 transition-all ${
                plate.claimedBy === 1
                  ? 'bg-sky-500/30 border-sky-300 scale-95 opacity-60'
                  : plate.claimedBy === 2
                    ? 'bg-rose-500/30 border-rose-300 scale-95 opacity-60'
                    : plate.kind === targetKind
                      ? 'bg-amber-400/20 border-amber-300 shadow-md'
                      : 'bg-white/10 border-white/20'
              }`}
            >
              <span className="text-3xl leading-none">{plate.emoji}</span>
              <span className="text-[10px] font-bold mt-1 truncate max-w-full">{plate.label}</span>

              {plate.claimedBy === 0 && (
                <div className="flex gap-1.5 mt-1.5 w-full">
                  <button
                    type="button"
                    onPointerDown={() => grabPlate(plate.id, myPlayerNum)}
                    className={`flex-1 py-2 rounded-xl text-white text-xs font-black active:scale-90 ${
                      myPlayerNum === 2 ? 'bg-rose-500' : 'bg-sky-500'
                    }`}
                  >
                    {!isOnline && mode === '2p' ? 'P1' : 'GRAB'}
                  </button>
                  {!isOnline && mode === '2p' && (
                    <button
                      type="button"
                      onPointerDown={() => grabPlate(plate.id, 2)}
                      className="flex-1 py-2 rounded-xl bg-rose-500 text-white text-xs font-black active:scale-90"
                    >
                      P2
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </main>

      {!isOnline && winner && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#450A0A] border-2 border-amber-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">
              {winner === 'DRAW'
                ? 'Draw Feast!'
                : winner === 'P1'
                  ? 'Player 1 Wins!'
                  : mode === 'ai'
                    ? 'Chef Bot Wins!'
                    : 'Player 2 Wins!'}
            </h2>
            <p className="text-xs text-rose-100/80">
              P1: {p1Score} pts · {mode === 'ai' ? 'Bot' : 'P2'}: {p2Score} pts
            </p>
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
