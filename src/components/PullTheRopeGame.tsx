import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface PullTheRopeGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

export const PullTheRopeGame: React.FC<PullTheRopeGameProps> = ({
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
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [ropePos, setRopePos] = useState(0); // -100 (P2 wins) to +100 (P1 wins)
  const [p1Pulls, setP1Pulls] = useState(0);
  const [p2Pulls, setP2Pulls] = useState(0);
  const [winner, setWinner] = useState<1 | 2 | null>(null);

  const isOnline = Boolean(activeOnlineRoom && currentUserUid);
  const online = useOnlineMatch({
    initialRoom: activeOnlineRoom,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, _p1, _p2) => {
      onRecordOnlineResult?.(outcome, outcome === 'win' ? 120 : 25, 25);
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  const ropeRef = useRef(0);
  const p1PullsRef = useRef(0);
  const p2PullsRef = useRef(0);
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);
  const guestLocalPullsRef = useRef(0);
  const lastHandledGuestPullsRef = useRef(0);
  const roomRef = useRef(online.room);
  roomRef.current = online.room;

  const resetGame = useCallback((nextMode: 'ai' | '2p' = mode) => {
    setMode(nextMode);
    ropeRef.current = 0;
    p1PullsRef.current = 0;
    p2PullsRef.current = 0;
    setRopePos(0);
    setP1Pulls(0);
    setP2Pulls(0);
    setWinner(null);
    reportedRef.current = false;
    startMsRef.current = Date.now();
  }, [mode]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    guestLocalPullsRef.current = 0;
    lastHandledGuestPullsRef.current = 0;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && typeof online.room.statePayload?.rope !== 'number') {
      ropeRef.current = 0;
      p1PullsRef.current = 0;
      p2PullsRef.current = 0;
      setRopePos(0);
      setP1Pulls(0);
      setP2Pulls(0);
      setWinner(null);
    }
  }, [isOnline, online.room?.roomId]);

  // Guest mirrors authoritative rope position from Host
  useEffect(() => {
    if (!isOnline || online.isHost || !online.room) return;
    const r = online.room;
    setP1Pulls(r.p1Score);
    setP2Pulls(r.p2Score);
    const sp = r.statePayload || {};
    if (typeof sp.rope === 'number') {
      ropeRef.current = sp.rope;
      setRopePos(sp.rope);
    }
    if (r.status === 'finished' || r.status === 'abandoned') {
      setWinner(r.winnerUid === r.hostUid ? 1 : 2);
    }
  }, [isOnline, online.isHost, online.room]);

  const finishMatch = useCallback(
    (w: 1 | 2) => {
      setWinner(w);
      if (w === 1 || mode === '2p') soundEngine.playVictory();
      else soundEngine.playError();
      const onl = onlineRef.current;
      if (isOnline && onl.isHost && roomRef.current) {
        onl.pushHostRealtimeState({
          statePayload: { rope: ropeRef.current },
          p1Score: p1PullsRef.current,
          p2Score: p2PullsRef.current,
          status: 'finished',
          winnerUid: w === 1 ? roomRef.current.hostUid : roomRef.current.guestUid,
          force: true,
        });
      } else if (!isOnline && !reportedRef.current) {
        reportedRef.current = true;
        const dur = Math.max(4, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(w === 1 ? 'win' : mode === '2p' ? 'win' : 'loss', w === 1 ? 120 : 25, dur);
      }
    },
    [mode, onMatchFinish, isOnline]
  );

  // Host applies Guest pull batches in real time
  useEffect(() => {
    if (!isOnline || !online.isHost || !online.room || winner) return;
    const gPulls = online.room.guestState?.pulls;
    if (typeof gPulls === 'number' && gPulls > lastHandledGuestPullsRef.current) {
      const deltaPulls = gPulls - lastHandledGuestPullsRef.current;
      lastHandledGuestPullsRef.current = gPulls;
      const next = Math.max(-100, ropeRef.current - deltaPulls * 6.5);
      ropeRef.current = next;
      p2PullsRef.current += deltaPulls;
      setRopePos(next);
      setP2Pulls(p2PullsRef.current);
      soundEngine.playTap();
      if (next <= -100) {
        finishMatch(2);
      } else {
        onlineRef.current.pushHostRealtimeState({
          statePayload: { rope: Math.round(next * 10) / 10 },
          p1Score: p1PullsRef.current,
          p2Score: p2PullsRef.current,
        });
      }
    }
  }, [isOnline, online.isHost, online.room, winner, finishMatch]);

  // AI Pull Interval (offline only)
  useEffect(() => {
    if (isOnline || mode !== 'ai' || winner) return;
    const ms = difficulty === 'easy' ? 280 : difficulty === 'medium' ? 195 : 140;
    const t = window.setInterval(() => {
      const next = Math.max(-100, ropeRef.current - 5.5);
      ropeRef.current = next;
      p2PullsRef.current += 1;
      setRopePos(next);
      setP2Pulls(p2PullsRef.current);
      if (next <= -100) finishMatch(2);
    }, ms);
    return () => clearInterval(t);
  }, [difficulty, finishMatch, mode, winner, isOnline]);

  const pullP1 = () => {
    if (winner) return;
    if (isOnline && !online.canPlay) return;
    if (isOnline && !online.isHost) return;

    const next = Math.min(100, ropeRef.current + 6.5);
    ropeRef.current = next;
    p1PullsRef.current += 1;
    setRopePos(next);
    setP1Pulls(p1PullsRef.current);
    soundEngine.playTap();
    if (next >= 100) {
      finishMatch(1);
    } else if (isOnline && online.isHost) {
      online.pushHostRealtimeState({
        statePayload: { rope: Math.round(next * 10) / 10 },
        p1Score: p1PullsRef.current,
        p2Score: p2PullsRef.current,
      });
    }
  };

  const pullP2 = () => {
    if (winner) return;
    if (isOnline) {
      if (!online.canPlay || online.isHost) return;
      guestLocalPullsRef.current += 1;
      setP2Pulls((c) => c + 1);
      soundEngine.playTap();
      online.pushGuestRealtimeState({ pulls: guestLocalPullsRef.current }, true);
      return;
    }
    if (mode !== '2p') return;
    const next = Math.max(-100, ropeRef.current - 6.5);
    ropeRef.current = next;
    p2PullsRef.current += 1;
    setRopePos(next);
    setP2Pulls(p2PullsRef.current);
    soundEngine.playTap();
    if (next <= -100) finishMatch(2);
  };

  const handleExit = () => {
    if (isOnline) online.forfeitMatch().catch(() => {});
    onBack();
  };

  const ribbonTopPct = 50 + (ropePos / 100) * 38;
  const myIsGuest = isOnline && !online.isHost;

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden bg-gradient-to-b from-[#14532D] via-[#064E3B] to-[#0F172A] text-white select-none">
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
          <div className="text-xs font-black text-amber-300">
            Tap fast to pull rope to {myIsGuest ? 'RED TOP' : 'BLUE BOTTOM'}!
          </div>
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

      <main className="flex-1 min-h-0 flex flex-col items-center justify-between pt-2 pb-4 px-4 max-w-md mx-auto w-full gap-3">
        {/* Top Player Status / Local 2P Button */}
        {!isOnline && mode === '2p' ? (
          <button
            type="button"
            onPointerDown={pullP2}
            className="w-full min-h-[96px] rounded-3xl bg-gradient-to-b from-rose-500 to-rose-700 border-4 border-rose-200 shadow-xl flex flex-col items-center justify-center active:scale-95 transition-transform rotate-180"
          >
            <span className="text-xl font-black">TAP TO PULL! (P2)</span>
            <span className="text-xs font-bold text-rose-100">Pulls: {p2Pulls}</span>
          </button>
        ) : (
          <div className="w-full rounded-2xl bg-black/35 border border-rose-400/40 p-3 flex items-center justify-between">
            <div>
              <p className="text-xs font-black text-rose-300">
                {isOnline ? `${online.room?.player2Name || 'P2'} (RED)` : 'AI OPPONENT'}
              </p>
              <p className="text-[11px] text-white/70">Pulls: {p2Pulls}</p>
            </div>
            {!isOnline ? (
              <div className="flex gap-1">
                {(['easy', 'medium', 'hard'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDifficulty(d)}
                    className={`px-2 py-1 rounded text-[10px] font-black uppercase ${
                      difficulty === d ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white/70'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-xs font-black text-sky-300">
                {online.room?.player1Name || 'P1'} (BLUE): {p1Pulls}
              </span>
            )}
          </div>
        )}

        {/* Tug of War Arena */}
        <div className="relative flex-1 w-48 rounded-3xl bg-[#0F172A]/75 border-2 border-white/15 flex flex-col items-center justify-between py-4 overflow-hidden">
          <div className="w-full border-t-2 border-dashed border-rose-400/70 text-center pt-1 text-[10px] font-black text-rose-300">
            P2 GOAL LINE
          </div>

          <div className="absolute top-1/2 left-0 right-0 border-t-2 border-white/30" />
          <div className="absolute inset-y-4 w-3 rounded-full bg-gradient-to-r from-amber-600 via-amber-400 to-amber-700 shadow-lg" />

          <div
            className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 transition-[top] duration-75 flex items-center gap-1"
            style={{ top: `${ribbonTopPct}%` }}
          >
            <span className="px-3 py-1 rounded-full bg-amber-300 text-slate-950 font-black text-xs shadow-lg border-2 border-white">
              FLAG
            </span>
          </div>

          <div className="w-full border-b-2 border-dashed border-sky-400/70 text-center pb-1 text-[10px] font-black text-sky-300">
            P1 GOAL LINE
          </div>
        </div>

        {/* Bottom Pull Button */}
        <button
          type="button"
          onPointerDown={myIsGuest ? pullP2 : pullP1}
          className={`w-full min-h-[96px] rounded-3xl border-4 shadow-xl flex flex-col items-center justify-center active:scale-95 transition-transform ${
            myIsGuest
              ? 'bg-gradient-to-b from-rose-500 to-rose-700 border-rose-200'
              : 'bg-gradient-to-b from-sky-400 to-blue-600 border-sky-100'
          }`}
        >
          <span className="text-xl font-black text-white">
            TAP TO PULL! ({myIsGuest ? 'P2' : 'P1'})
          </span>
          <span className="text-xs font-bold text-white/85">
            Pulls: {myIsGuest ? p2Pulls : p1Pulls}
          </span>
        </button>
      </main>

      {!isOnline && winner && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#0F172A] border-2 border-amber-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">
              {winner === 1 ? 'Player 1 Wins Tug of War!' : mode === 'ai' ? 'AI Wins!' : 'Player 2 Wins!'}
            </h2>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => resetGame(mode)}
                className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-sm"
              >
                Pull Again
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
