import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, Hand, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface HandSlapGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const TARGET_SCORE = 5;

export const HandSlapGame: React.FC<HandSlapGameProps> = ({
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
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [attacker, setAttacker] = useState<1 | 2>(1);
  const [p1Action, setP1Action] = useState<'idle' | 'slap' | 'pull'>('idle');
  const [p2Action, setP2Action] = useState<'idle' | 'slap' | 'pull'>('idle');
  const [statusText, setStatusText] = useState('P1 Attacks! Tap SLAP fast!');
  const [winner, setWinner] = useState<1 | 2 | null>(null);

  const isOnline = Boolean(activeOnlineRoom && currentUserUid);
  const isHostPlayer = activeOnlineRoom?.hostUid === currentUserUid;
  const online = useOnlineMatch({
    initialRoom: activeOnlineRoom,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1, p2) => {
      onRecordOnlineResult?.(outcome, (isHostPlayer ? p1 : p2) * 40 + 30, 30);
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  const busyRef = useRef(false);
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const guestTapSeqRef = useRef(0);
  const lastHandledGuestTapRef = useRef(0);

  const scoresRef = useRef({ p1: 0, p2: 0 });
  const attackerRef = useRef<1 | 2>(1);
  const p1ActionRef = useRef<'idle' | 'slap' | 'pull'>('idle');
  const p2ActionRef = useRef<'idle' | 'slap' | 'pull'>('idle');
  const statusTextRef = useRef(statusText);

  scoresRef.current = { p1: p1Score, p2: p2Score };
  attackerRef.current = attacker;
  p1ActionRef.current = p1Action;
  p2ActionRef.current = p2Action;
  statusTextRef.current = statusText;

  const resetMatch = useCallback((nextMode: 'ai' | '2p' = mode) => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setMode(nextMode);
    setP1Score(0);
    setP2Score(0);
    setAttacker(1);
    setP1Action('idle');
    setP2Action('idle');
    setWinner(null);
    busyRef.current = false;
    startMsRef.current = Date.now();
    reportedRef.current = false;
    setStatusText('Player 1 Attacks First! Tap SLAP fast!');
  }, [mode]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    lastHandledGuestTapRef.current = 0;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && !online.room.statePayload?.att) {
      setP1Score(0);
      setP2Score(0);
      setAttacker(1);
      setP1Action('idle');
      setP2Action('idle');
      setWinner(null);
      busyRef.current = false;
      setStatusText('P1 Attacks First! Tap SLAP fast!');
    }
  }, [isOnline, online.room?.roomId]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  // Guest mirrors authoritative state from Host
  useEffect(() => {
    if (!isOnline || online.isHost || !online.room) return;
    const r = online.room;
    setP1Score(r.p1Score);
    setP2Score(r.p2Score);
    const sp = r.statePayload || {};
    if (sp.att === 1 || sp.att === 2) setAttacker(sp.att);
    if (sp.a1 === 'idle' || sp.a1 === 'slap' || sp.a1 === 'pull') setP1Action(sp.a1);
    if (sp.a2 === 'idle' || sp.a2 === 'slap' || sp.a2 === 'pull') setP2Action(sp.a2);
    if (typeof sp.msg === 'string') setStatusText(sp.msg);
    if (r.status === 'finished' || r.status === 'abandoned') {
      setWinner(r.winnerUid === r.hostUid ? 1 : 2);
    }
  }, [isOnline, online.isHost, online.room]);

  const syncOnlineHost = useCallback(
    (att: 1 | 2, a1: 'idle' | 'slap' | 'pull', a2: 'idle' | 'slap' | 'pull', msg: string, s1: number, s2: number, winSide: 1 | 2 | null) => {
      const onl = onlineRef.current;
      if (!isOnline || !onl.isHost || !onl.room) return;
      onl.pushHostRealtimeState({
        statePayload: { att, a1, a2, msg },
        p1Score: s1,
        p2Score: s2,
        status: winSide ? 'finished' : 'playing',
        winnerUid: winSide ? (winSide === 1 ? onl.room.hostUid : onl.room.guestUid) : '',
        force: true,
      });
    },
    [isOnline]
  );

  const checkWin = useCallback(
    (s1: number, s2: number): 1 | 2 | null => {
      if (s1 >= TARGET_SCORE || s2 >= TARGET_SCORE) {
        const w: 1 | 2 = s1 >= TARGET_SCORE ? 1 : 2;
        setWinner(w);
        if (w === 1 || mode === '2p') soundEngine.playVictory();
        else soundEngine.playError();
        if (!isOnline && !reportedRef.current) {
          reportedRef.current = true;
          const dur = Math.max(5, Math.round((Date.now() - startMsRef.current) / 1000));
          onMatchFinish(w === 1 ? 'win' : mode === '2p' ? 'win' : 'loss', s1 * 40 + 30, dur);
        }
        return w;
      }
      return null;
    },
    [mode, onMatchFinish, isOnline]
  );

  // AI Behavior when offline 1P
  useEffect(() => {
    if (isOnline || mode !== 'ai' || winner) return;
    if (attacker === 2) {
      const delay = 650 + Math.random() * 1400;
      timerRef.current = window.setTimeout(() => {
        if (busyRef.current || winner) return;
        busyRef.current = true;
        setP2Action('slap');

        window.setTimeout(() => {
          setP1Action((currP1) => {
            if (currP1 === 'pull') {
              soundEngine.playArrowSlide();
              setStatusText('Nice Dodge! Your turn to ATTACK!');
              window.setTimeout(() => {
                setP1Action('idle');
                setP2Action('idle');
                setAttacker(1);
                busyRef.current = false;
              }, 600);
            } else {
              soundEngine.playClack(1);
              setStatusText('AI Slapped Your Hand! +1 AI');
              setP2Score((prev) => {
                const next = prev + 1;
                checkWin(scoresRef.current.p1, next);
                return next;
              });
              window.setTimeout(() => {
                setP1Action('idle');
                setP2Action('idle');
                busyRef.current = false;
              }, 650);
            }
            return currP1;
          });
        }, 180);
      }, delay);
      return () => {
        if (timerRef.current) window.clearTimeout(timerRef.current);
      };
    }
  }, [attacker, checkWin, mode, winner, isOnline]);

  const handlePlayerTap = useCallback(
    (player: 1 | 2) => {
      if (winner || busyRef.current) return;
      const onl = onlineRef.current;
      if (isOnline && !onl.canPlay) return;

      // Guest sends tap to Host
      if (isOnline && !onl.isHost) {
        if (player !== 2) return;
        guestTapSeqRef.current += 1;
        onl.pushGuestRealtimeState({ tapSeq: guestTapSeqRef.current }, true);
        return;
      }

      const curAtt = attackerRef.current;
      const s1 = scoresRef.current.p1;
      const s2 = scoresRef.current.p2;

      if (player === 1) {
        if (curAtt === 1) {
          busyRef.current = true;
          setP1Action('slap');
          const aiDodges = !isOnline && mode === 'ai' && Math.random() < 0.38;
          if (aiDodges) {
            setP2Action('pull');
            soundEngine.playArrowSlide();
            setStatusText('AI Dodged! AI becomes Attacker!');
            window.setTimeout(() => {
              setP1Action('idle');
              setP2Action('idle');
              setAttacker(2);
              busyRef.current = false;
            }, 600);
          } else if (p2ActionRef.current === 'pull') {
            soundEngine.playArrowSlide();
            const msg = 'P2 Dodged! Roles Swap!';
            setStatusText(msg);
            syncOnlineHost(1, 'slap', 'pull', msg, s1, s2, null);
            window.setTimeout(() => {
              setP1Action('idle');
              setP2Action('idle');
              setAttacker(2);
              busyRef.current = false;
              syncOnlineHost(2, 'idle', 'idle', 'P2 Attacks Now!', s1, s2, null);
            }, 600);
          } else {
            soundEngine.playClack(1);
            const next = s1 + 1;
            setP1Score(next);
            const msg = 'SLAP HIT! +1 Player 1!';
            setStatusText(msg);
            const done = checkWin(next, s2);
            syncOnlineHost(1, 'slap', 'idle', msg, next, s2, done);
            window.setTimeout(() => {
              setP1Action('idle');
              setP2Action('idle');
              if (!done) setStatusText('Keep Attacking! Tap SLAP!');
              busyRef.current = false;
              if (!done) syncOnlineHost(1, 'idle', 'idle', 'P1 Attacks Again!', next, s2, null);
            }, 550);
          }
        } else {
          setP1Action('pull');
          soundEngine.playArrowSlide();
          syncOnlineHost(curAtt, 'pull', p2ActionRef.current, statusTextRef.current, s1, s2, null);
          window.setTimeout(() => {
            setP1Action((cur) => {
              const nxt = cur === 'pull' && !busyRef.current ? 'idle' : cur;
              if (nxt === 'idle' && isOnline && onlineRef.current.isHost) {
                syncOnlineHost(attackerRef.current, 'idle', p2ActionRef.current, statusTextRef.current, scoresRef.current.p1, scoresRef.current.p2, null);
              }
              return nxt;
            });
          }, 420);
        }
      } else if (mode === '2p' || isOnline) {
        if (curAtt === 2) {
          busyRef.current = true;
          setP2Action('slap');
          if (p1ActionRef.current === 'pull') {
            soundEngine.playArrowSlide();
            const msg = 'P1 Dodged! P1 Attacks Next!';
            setStatusText(msg);
            syncOnlineHost(2, 'pull', 'slap', msg, s1, s2, null);
            window.setTimeout(() => {
              setP1Action('idle');
              setP2Action('idle');
              setAttacker(1);
              busyRef.current = false;
              syncOnlineHost(1, 'idle', 'idle', 'P1 Attacks Now!', s1, s2, null);
            }, 600);
          } else {
            soundEngine.playClack(1);
            const next = s2 + 1;
            setP2Score(next);
            const msg = 'SLAP HIT! +1 Player 2!';
            setStatusText(msg);
            const done = checkWin(s1, next);
            syncOnlineHost(2, 'idle', 'slap', msg, s1, next, done);
            window.setTimeout(() => {
              setP1Action('idle');
              setP2Action('idle');
              if (!done) setStatusText('P2 Attacks Again!');
              busyRef.current = false;
              if (!done) syncOnlineHost(2, 'idle', 'idle', 'P2 Attacks Again!', s1, next, null);
            }, 550);
          }
        } else {
          setP2Action('pull');
          soundEngine.playArrowSlide();
          syncOnlineHost(curAtt, p1ActionRef.current, 'pull', statusTextRef.current, s1, s2, null);
          window.setTimeout(() => {
            setP2Action((cur) => {
              const nxt = cur === 'pull' && !busyRef.current ? 'idle' : cur;
              if (nxt === 'idle' && isOnline && onlineRef.current.isHost) {
                syncOnlineHost(attackerRef.current, p1ActionRef.current, 'idle', statusTextRef.current, scoresRef.current.p1, scoresRef.current.p2, null);
              }
              return nxt;
            });
          }, 420);
        }
      }
    },
    [winner, isOnline, mode, checkWin, syncOnlineHost]
  );

  // Host handles incoming Guest taps
  useEffect(() => {
    if (!isOnline || !online.isHost || !online.room) return;
    const seq = online.room.guestState?.tapSeq;
    if (typeof seq === 'number' && seq > lastHandledGuestTapRef.current) {
      lastHandledGuestTapRef.current = seq;
      handlePlayerTap(2);
    }
  }, [isOnline, online.isHost, online.room, handlePlayerTap]);

  const handleExit = () => {
    if (isOnline) online.forfeitMatch().catch(() => {});
    onBack();
  };

  const myPlayerNum: 1 | 2 = isOnline && !online.isHost ? 2 : 1;

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden bg-[#4C375E] text-white select-none relative">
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

      {/* Side Half-Pill Score Badge & EXIT Pill matching IMG-20261212-WA0082.jpg */}
      <div className="absolute left-0 top-1/2 -translate-y-1/2 z-10 bg-white rounded-r-full px-2.5 py-3 shadow-lg flex flex-col items-center gap-0.5 text-sm font-black border-2 border-l-0 border-black">
        <span className="text-sky-500">{p2Score}</span>
        <span className="text-slate-400 text-[10px]">•</span>
        <span className="text-rose-500">{p1Score}</span>
      </div>
      <button
        type="button"
        onClick={handleExit}
        className="absolute right-0 top-1/2 -translate-y-1/2 z-10 bg-white text-slate-900 rounded-l-full px-2 py-4 shadow-lg text-[10px] font-black tracking-widest border-2 border-r-0 border-black"
        style={{ writingMode: 'vertical-rl' }}
      >
        EXIT
      </button>

      {!isOnline && (
        <header className="shrink-0 px-3 pt-2.5 pb-2 flex items-center justify-between gap-2 border-b border-black/25 bg-black/30">
          <button
            type="button"
            onClick={handleExit}
            className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-1.5 text-xs font-bold"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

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

          <button
            type="button"
            onClick={() => resetMatch(mode)}
            className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
            aria-label="Restart Match"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </header>
      )}

      <main className="flex-1 min-h-0 flex flex-col items-center justify-between pt-2 pb-4 px-6 max-w-md mx-auto w-full">
        {/* Top Player (Player 2 / AI) */}
        {!isOnline ? (
          <button
            type="button"
            disabled={mode === 'ai'}
            onPointerDown={() => handlePlayerTap(2)}
            className={`w-full rounded-3xl p-4 border-4 border-black flex flex-col items-center justify-center gap-1 transition-all active:scale-95 ${
              attacker === 2 ? 'bg-sky-400 text-slate-950 shadow-lg' : 'bg-white/15 text-white'
            } ${mode === '2p' ? 'rotate-180' : ''}`}
          >
            <div className="flex items-center justify-between w-full text-xs font-black">
              <span>{mode === 'ai' ? 'AI OPPONENT (BLUE)' : 'PLAYER 2 (BLUE)'}</span>
              <span className="px-2 py-0.5 rounded bg-black/25 tabular-nums">{p2Score} / {TARGET_SCORE}</span>
            </div>
            <span className="text-[11px] font-black uppercase tracking-wider">
              {mode === 'ai'
                ? attacker === 2 ? 'AI Ready to Slap!' : 'AI Defending'
                : attacker === 2 ? 'TAP TO SLAP!' : 'TAP TO DODGE!'}
            </span>
          </button>
        ) : (
          <div className="w-full rounded-2xl px-4 py-2 bg-black/35 border-2 border-black flex items-center justify-between text-xs font-black">
            <span className="text-sky-300">{online.room?.player2Name || 'P2'} (Blue): {p2Score}/{TARGET_SCORE}</span>
            <span className="text-rose-300">{online.room?.player1Name || 'P1'} (Red): {p1Score}/{TARGET_SCORE}</span>
          </div>
        )}

        {/* Center Flat-Vector Hands Clash Arena matching IMG-20261212-WA0082.jpg */}
        <div className="flex-1 w-full flex flex-col items-center justify-center gap-3 relative">
          <div className="px-4 py-1.5 rounded-full bg-black/50 border-2 border-black text-xs font-black text-amber-300 text-center">
            {statusText}
          </div>

          <div className="relative w-64 h-64 rounded-3xl bg-[#3B294B] border-4 border-black flex flex-col items-center justify-between overflow-hidden shadow-2xl">
            {/* Blue Top Arm */}
            <div
              className={`flex flex-col items-center transition-transform duration-150 ${
                p2Action === 'slap' ? 'translate-y-10 scale-110' : p2Action === 'pull' ? '-translate-y-12 opacity-60' : ''
              }`}
            >
              <div className="w-9 h-14 bg-[#0EA5E9] border-x-4 border-black" />
              <div className="w-20 h-16 rounded-2xl bg-white border-4 border-black flex items-center justify-center shadow-lg rotate-180">
                <Hand className="w-10 h-10 text-black" />
              </div>
            </div>

            {/* Center Burst */}
            <div className="w-24 h-1 rounded-full bg-white/25" />

            {/* Red Bottom Arm */}
            <div
              className={`flex flex-col items-center transition-transform duration-150 ${
                p1Action === 'slap' ? '-translate-y-10 scale-110' : p1Action === 'pull' ? 'translate-y-12 opacity-60' : ''
              }`}
            >
              <div className="w-20 h-16 rounded-2xl bg-white border-4 border-black flex items-center justify-center shadow-lg">
                <Hand className="w-10 h-10 text-black" />
              </div>
              <div className="w-9 h-14 bg-[#EF4444] border-x-4 border-black" />
            </div>
          </div>
        </div>

        {/* Bottom Interactive Player Button */}
        <button
          type="button"
          onPointerDown={() => handlePlayerTap(myPlayerNum)}
          className={`w-full rounded-3xl p-4 border-4 border-black flex flex-col items-center justify-center gap-1 transition-all active:scale-95 ${
            myPlayerNum === 2
              ? attacker === 2 ? 'bg-sky-400 text-slate-950' : 'bg-amber-400 text-slate-950'
              : attacker === 1 ? 'bg-rose-500 text-white' : 'bg-amber-400 text-slate-950'
          }`}
        >
          <div className="flex items-center justify-between w-full text-xs font-black">
            <span>{isOnline ? `YOU (PLAYER ${myPlayerNum})` : 'PLAYER 1 (RED)'}</span>
            <span className="px-2 py-0.5 rounded bg-black/25 tabular-nums">
              {myPlayerNum === 2 ? p2Score : p1Score} / {TARGET_SCORE}
            </span>
          </div>
          <span className="text-sm font-black uppercase tracking-wider">
            {attacker === myPlayerNum ? 'TAP TO SLAP!' : 'TAP TO DODGE!'}
          </span>
        </button>
      </main>

      {!isOnline && winner && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#1E1B4B] border-2 border-amber-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">
              {winner === 1 ? 'Player 1 Wins!' : mode === 'ai' ? 'AI Wins!' : 'Player 2 Wins!'}
            </h2>
            <p className="text-xs text-purple-200/80">
              Final Score: {p1Score} – {p2Score}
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
