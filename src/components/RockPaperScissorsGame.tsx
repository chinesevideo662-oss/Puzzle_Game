import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, ChevronLeft, RotateCcw, Trophy, Users, Wifi } from 'lucide-react';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineMultiplayerProps } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

interface RockPaperScissorsGameProps extends OnlineMultiplayerProps {
  onBack: () => void;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

type Choice = 'rock' | 'paper' | 'scissors';

const CHOICES: { id: Choice; emoji: string; label: string; beats: Choice }[] = [
  { id: 'rock', emoji: '✊', label: 'Rock', beats: 'scissors' },
  { id: 'paper', emoji: '✋', label: 'Paper', beats: 'rock' },
  { id: 'scissors', emoji: '✌️', label: 'Scissors', beats: 'paper' },
];

export const RockPaperScissorsGame: React.FC<RockPaperScissorsGameProps> = ({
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
  const [bestOf, setBestOf] = useState<3 | 5>(3);
  const [p1Pick, setP1Pick] = useState<Choice | null>(null);
  const [p2Pick, setP2Pick] = useState<Choice | null>(null);
  const [phase, setPhase] = useState<'pick1' | 'pick2' | 'countdown' | 'reveal'>('pick1');
  const [countdownVal, setCountdownVal] = useState(3);
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [roundMsg, setRoundMsg] = useState('Choose your move!');
  const [matchWinner, setMatchWinner] = useState<1 | 2 | null>(null);
  const [onlineRound, setOnlineRound] = useState(1);
  const [oppLocked, setOppLocked] = useState(false);

  const isOnline = Boolean(activeOnlineRoom && currentUserUid);
  const isHostPlayer = activeOnlineRoom?.hostUid === currentUserUid;
  const online = useOnlineMatch({
    initialRoom: activeOnlineRoom,
    currentUserUid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: isOnline,
    onRoomReplaced: onReplaceOnlineRoom,
    onMatchFinished: (outcome, p1, p2) => {
      onRecordOnlineResult?.(outcome, (isHostPlayer ? p1 : p2) * 50 + (outcome === 'win' ? 60 : 15), 25);
    },
  });
  const onlineRef = useRef(online);
  onlineRef.current = online;

  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);
  const neededWins = Math.ceil(bestOf / 2);

  const p1PickRef = useRef<Choice | null>(null);
  const p2PickRef = useRef<Choice | null>(null);
  const scoresRef = useRef({ p1: 0, p2: 0 });
  const roundRef = useRef(1);
  const onlineTriggeredCdForRoundRef = useRef(0);

  p1PickRef.current = p1Pick;
  p2PickRef.current = p2Pick;
  scoresRef.current = { p1: p1Score, p2: p2Score };
  roundRef.current = onlineRound;

  const resetMatch = useCallback((nextMode: 'ai' | '2p' = mode, nextBest: 3 | 5 = bestOf) => {
    setMode(nextMode);
    setBestOf(nextBest);
    setP1Pick(null);
    setP2Pick(null);
    setPhase('pick1');
    setP1Score(0);
    setP2Score(0);
    setRoundMsg('Choose your move!');
    setMatchWinner(null);
    startMsRef.current = Date.now();
    reportedRef.current = false;
  }, [bestOf, mode]);

  useEffect(() => {
    if (!isOnline || !online.room) return;
    if (online.room.turnNumber === 0 && online.room.p1Score === 0 && online.room.p2Score === 0 && !online.room.statePayload?.round) {
      setOnlineRound(1);
      onlineTriggeredCdForRoundRef.current = 0;
      setP1Pick(null);
      setP2Pick(null);
      setOppLocked(false);
      setPhase('pick1');
      setP1Score(0);
      setP2Score(0);
      setRoundMsg('Pick your secret move simultaneously!');
      setMatchWinner(null);
    }
  }, [isOnline, online.room?.roomId]);

  const resolveRound = useCallback(
    (c1: Choice, c2: Choice) => {
      const onl = onlineRef.current;
      let next1 = scoresRef.current.p1;
      let next2 = scoresRef.current.p2;
      const spec1 = CHOICES.find((c) => c.id === c1)!;
      let msg = 'Draw Round!';
      if (c1 === c2) {
        setRoundMsg(msg);
        soundEngine.playTap();
      } else if (spec1.beats === c2) {
        next1 += 1;
        setP1Score(next1);
        msg = `${isOnline ? onl.room?.player1Name || 'Player 1' : 'Player 1'} Wins Round!`;
        setRoundMsg(msg);
        soundEngine.playPop(2);
      } else {
        next2 += 1;
        setP2Score(next2);
        msg = `${isOnline ? onl.room?.player2Name || 'Player 2' : mode === 'ai' ? 'AI Bot' : 'Player 2'} Wins Round!`;
        setRoundMsg(msg);
        if (mode === '2p' || isOnline) soundEngine.playPop(2);
        else soundEngine.playError();
      }

      let w: 1 | 2 | null = null;
      if (next1 >= neededWins || next2 >= neededWins) {
        w = next1 >= neededWins ? 1 : 2;
        setMatchWinner(w);
        if (w === 1 || mode === '2p') soundEngine.playVictory();
        if (!isOnline && !reportedRef.current) {
          reportedRef.current = true;
          const dur = Math.max(5, Math.round((Date.now() - startMsRef.current) / 1000));
          onMatchFinish(w === 1 ? 'win' : mode === '2p' ? 'win' : 'loss', next1 * 50 + (w === 1 ? 60 : 15), dur);
        }
      }

      if (isOnline && onl.isHost && onl.room) {
        onl.pushHostRealtimeState({
          statePayload: {
            round: roundRef.current,
            phase: 'reveal',
            p1Reveal: c1,
            p2Reveal: c2,
            p1Ready: true,
            p2Ready: true,
            msg,
          },
          p1Score: next1,
          p2Score: next2,
          status: w ? 'finished' : 'playing',
          winnerUid: w ? (w === 1 ? onl.room.hostUid : onl.room.guestUid) : '',
          force: true,
        });
      }
    },
    [mode, neededWins, onMatchFinish, isOnline]
  );

  // Guest mirrors Host state
  useEffect(() => {
    if (!isOnline || online.isHost || !online.room) return;
    const r = online.room;
    setP1Score(r.p1Score);
    setP2Score(r.p2Score);
    const sp = r.statePayload || {};
    if (typeof sp.round === 'number' && sp.round !== onlineRound) {
      setOnlineRound(sp.round);
      setP2Pick(null);
      setP1Pick(null);
    }
    setOppLocked(Boolean(sp.p1Ready));
    if (typeof sp.msg === 'string') setRoundMsg(sp.msg);

    if (sp.phase === 'countdown') {
      setPhase('countdown');
      setCountdownVal(typeof sp.cd === 'number' ? sp.cd : 1);
    } else if (sp.phase === 'reveal') {
      if (sp.p1Reveal) setP1Pick(sp.p1Reveal as Choice);
      if (sp.p2Reveal) setP2Pick(sp.p2Reveal as Choice);
      setPhase('reveal');
    } else if (sp.phase === 'pick') {
      setPhase('pick1');
    }

    if (r.status === 'finished' || r.status === 'abandoned') {
      setMatchWinner(r.winnerUid === r.hostUid ? 1 : 2);
    }
  }, [isOnline, online.isHost, online.room, onlineRound]);

  // Host receives Guest's pick for the current onlineRound
  useEffect(() => {
    if (!isOnline || !online.isHost || !online.room) return;
    const gs = online.room.guestState;
    if (gs && gs.round === onlineRound && (gs.pick === 'rock' || gs.pick === 'paper' || gs.pick === 'scissors')) {
      const gPick = gs.pick as Choice;
      if (p2Pick !== gPick) {
        setP2Pick(gPick);
        setOppLocked(true);
      }
      if (p1PickRef.current && onlineTriggeredCdForRoundRef.current !== onlineRound) {
        onlineTriggeredCdForRoundRef.current = onlineRound;
        setCountdownVal(2);
        setPhase('countdown');
        online.pushHostRealtimeState({
          statePayload: {
            round: onlineRound,
            phase: 'countdown',
            cd: 2,
            p1Ready: true,
            p2Ready: true,
            msg: 'Both locked in! Revealing...',
          },
          p1Score: scoresRef.current.p1,
          p2Score: scoresRef.current.p2,
          force: true,
        });
      }
    }
  }, [isOnline, online, onlineRound, p2Pick]);

  // Countdown transition
  useEffect(() => {
    if (phase !== 'countdown' || !p1Pick || !p2Pick) return;
    if (isOnline && !online.isHost) return; // Host drives countdown online
    if (countdownVal > 0) {
      soundEngine.playCountdownTick(false);
      const t = window.setTimeout(() => setCountdownVal((c) => c - 1), 320);
      return () => clearTimeout(t);
    }
    soundEngine.playCountdownTick(true);
    setPhase('reveal');
    resolveRound(p1Pick, p2Pick);
  }, [countdownVal, p1Pick, p2Pick, phase, resolveRound, isOnline, online.isHost]);

  const handleOnlinePick = (c: Choice) => {
    if (!online.canPlay || matchWinner || phase !== 'pick1') return;
    soundEngine.playTap();
    if (online.isHost) {
      if (p1Pick) return;
      setP1Pick(c);
      if (p2Pick && onlineTriggeredCdForRoundRef.current !== onlineRound) {
        onlineTriggeredCdForRoundRef.current = onlineRound;
        setCountdownVal(2);
        setPhase('countdown');
      } else {
        setRoundMsg('Locked! Waiting for opponent...');
        online.pushHostRealtimeState({
          statePayload: {
            round: onlineRound,
            phase: 'pick',
            p1Ready: true,
            p2Ready: Boolean(p2Pick),
            msg: 'Host locked in! Choose your move!',
          },
          p1Score,
          p2Score,
          force: true,
        });
      }
    } else {
      if (p2Pick) return;
      setP2Pick(c);
      setRoundMsg('Locked! Waiting for Host...');
      online.pushGuestRealtimeState({ round: onlineRound, pick: c }, true);
    }
  };

  const handleP1Select = (c: Choice) => {
    if (isOnline) {
      handleOnlinePick(c);
      return;
    }
    if (phase !== 'pick1' || matchWinner) return;
    soundEngine.playTap();
    setP1Pick(c);
    if (mode === 'ai') {
      const bot = CHOICES[Math.floor(Math.random() * 3)].id;
      setP2Pick(bot);
      setCountdownVal(2);
      setPhase('countdown');
    } else {
      setPhase('pick2');
      setRoundMsg('Pass device — Player 2 secret pick!');
    }
  };

  const handleP2Select = (c: Choice) => {
    if (phase !== 'pick2' || matchWinner) return;
    soundEngine.playTap();
    setP2Pick(c);
    setCountdownVal(2);
    setPhase('countdown');
  };

  const nextRound = () => {
    if (isOnline) {
      if (!online.isHost) return;
      const nxt = onlineRound + 1;
      setOnlineRound(nxt);
      setP1Pick(null);
      setP2Pick(null);
      setOppLocked(false);
      setPhase('pick1');
      setRoundMsg('Pick your secret move simultaneously!');
      online.pushHostRealtimeState({
        statePayload: { round: nxt, phase: 'pick', p1Ready: false, p2Ready: false, msg: 'Pick your secret move!' },
        p1Score,
        p2Score,
        force: true,
      });
      return;
    }
    setP1Pick(null);
    setP2Pick(null);
    setPhase('pick1');
    setRoundMsg('Choose your move!');
  };

  const handleExit = () => {
    if (isOnline) online.forfeitMatch().catch(() => {});
    onBack();
  };

  const p1Spec = CHOICES.find((c) => c.id === p1Pick);
  const p2Spec = CHOICES.find((c) => c.id === p2Pick);
  const myOnlinePick = isOnline ? (online.isHost ? p1Pick : p2Pick) : null;

  return (
    <div className="w-full h-dvh flex flex-col overflow-hidden bg-gradient-to-b from-[#1E1B4B] via-[#312E81] to-[#0F172A] text-white select-none">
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
              onClick={() => resetMatch('ai', bestOf)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black flex items-center gap-1 ${
                mode === 'ai' ? 'bg-amber-400 text-slate-950' : 'text-white/70'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>1P AI</span>
            </button>
            <button
              type="button"
              onClick={() => resetMatch('2p', bestOf)}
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
          <div className="text-xs font-black text-amber-300">Round {onlineRound} · Best of {bestOf}</div>
        )}

        {!isOnline ? (
          <button
            type="button"
            onClick={() => resetMatch(mode, bestOf)}
            className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
            aria-label="Reset"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        ) : (
          <div className="w-9" />
        )}
      </header>

      <div className="shrink-0 px-4 py-2 flex items-center justify-between max-w-md mx-auto w-full">
        <div className="px-3 py-1.5 rounded-2xl bg-sky-500/20 border border-sky-400/40 text-center">
          <p className="text-[10px] font-bold text-sky-200 truncate max-w-[90px]">{isOnline ? online.room?.player1Name || 'P1' : 'PLAYER 1'}</p>
          <p className="text-lg font-black tabular-nums">{p1Score}</p>
        </div>

        {!isOnline ? (
          <div className="flex items-center gap-1 bg-black/35 p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => resetMatch(mode, 3)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black ${
                bestOf === 3 ? 'bg-amber-400 text-slate-950' : 'text-white/70'
              }`}
            >
              Bo3
            </button>
            <button
              type="button"
              onClick={() => resetMatch(mode, 5)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-black ${
                bestOf === 5 ? 'bg-amber-400 text-slate-950' : 'text-white/70'
              }`}
            >
              Bo5
            </button>
          </div>
        ) : (
          <div className="text-xs font-black text-white/70">First to {neededWins}</div>
        )}

        <div className="px-3 py-1.5 rounded-2xl bg-rose-500/20 border border-rose-400/40 text-center">
          <p className="text-[10px] font-bold text-rose-200 truncate max-w-[90px]">
            {isOnline ? online.room?.player2Name || 'P2' : mode === 'ai' ? 'AI BOT' : 'PLAYER 2'}
          </p>
          <p className="text-lg font-black tabular-nums">{p2Score}</p>
        </div>
      </div>

      <main className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 pb-4 gap-5 max-w-md mx-auto w-full">
        <div className="w-full rounded-3xl bg-black/35 border border-white/15 p-6 flex flex-col items-center gap-4">
          <p className="text-xs font-black uppercase tracking-wider text-amber-300 text-center">{roundMsg}</p>

          <div className="w-full flex items-center justify-around py-2">
            <div className="flex flex-col items-center gap-2">
              <div className="w-24 h-24 rounded-3xl bg-sky-500/20 border-2 border-sky-400/50 flex items-center justify-center text-5xl shadow-lg">
                {phase === 'reveal' && p1Spec
                  ? p1Spec.emoji
                  : phase === 'countdown'
                    ? '✊'
                    : isOnline
                      ? (online.isHost ? (p1Pick ? '🔒' : '❓') : oppLocked ? '🔒' : '❓')
                      : p1Pick
                        ? '🔒'
                        : '❓'}
              </div>
              <span className="text-xs font-bold text-sky-200">
                {phase === 'reveal' && p1Spec ? p1Spec.label : isOnline ? online.room?.player1Name || 'Player 1' : 'Player 1'}
              </span>
            </div>

            <div className="text-2xl font-black text-amber-300">
              {phase === 'countdown' ? countdownVal || 'GO!' : 'VS'}
            </div>

            <div className="flex flex-col items-center gap-2">
              <div className="w-24 h-24 rounded-3xl bg-rose-500/20 border-2 border-rose-400/50 flex items-center justify-center text-5xl shadow-lg">
                {phase === 'reveal' && p2Spec
                  ? p2Spec.emoji
                  : phase === 'countdown'
                    ? '✊'
                    : isOnline
                      ? (!online.isHost ? (p2Pick ? '🔒' : '❓') : oppLocked ? '🔒' : '❓')
                      : p2Pick
                        ? '🔒'
                        : '❓'}
              </div>
              <span className="text-xs font-bold text-rose-200">
                {phase === 'reveal' && p2Spec ? p2Spec.label : isOnline ? online.room?.player2Name || 'Player 2' : mode === 'ai' ? 'AI Bot' : 'Player 2'}
              </span>
            </div>
          </div>

          {phase === 'reveal' && !matchWinner && (!isOnline || online.isHost) && (
            <button
              type="button"
              onClick={nextRound}
              className="px-6 min-h-[42px] rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-sm shadow"
            >
              Next Round
            </button>
          )}
          {phase === 'reveal' && !matchWinner && isOnline && !online.isHost && (
            <p className="text-xs font-bold text-sky-300">Waiting for Host to start next round...</p>
          )}
        </div>

        {(phase === 'pick1' || phase === 'pick2') && !myOnlinePick && (
          <div className="w-full space-y-2">
            <p className="text-center text-xs font-extrabold text-white/80">
              {isOnline
                ? 'Choose Your Secret Move'
                : phase === 'pick1'
                  ? 'Player 1 — Choose Secret Move'
                  : 'Player 2 — Choose Secret Move'}
            </p>
            <div className="grid grid-cols-3 gap-3 pb-2">
              {CHOICES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => (phase === 'pick1' ? handleP1Select(c.id) : handleP2Select(c.id))}
                  className="rounded-3xl bg-white/10 hover:bg-white/20 active:scale-95 border-2 border-white/25 py-5 min-h-[104px] flex flex-col items-center justify-center gap-2 transition-all shadow-lg"
                >
                  <span className="text-4xl">{c.emoji}</span>
                  <span className="text-sm font-black">{c.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </main>

      {!isOnline && matchWinner && (
        <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-[#1E1B4B] border-2 border-amber-400/50 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-400/20 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-black">
              {matchWinner === 1 ? 'Player 1 Wins!' : mode === 'ai' ? 'AI Wins!' : 'Player 2 Wins!'}
            </h2>
            <p className="text-xs text-indigo-200">
              Final Score: {p1Score} – {p2Score} (Best of {bestOf})
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => resetMatch(mode, bestOf)}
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
