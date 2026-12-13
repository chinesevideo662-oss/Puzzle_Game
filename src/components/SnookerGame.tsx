import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, HelpCircle, Pause, Play, RotateCcw, Trophy, Users, Wifi, X } from 'lucide-react';
import { User } from 'firebase/auth';
import {
  FriendshipRecord,
  GameRoomRecord,
} from '../lib/multiplayerService';
import { useOnlineMatch } from '../hooks/useOnlineMatch';
import { OnlineRoomSnapshot } from '../types/game';
import { soundEngine } from '../utils/sound';
import { OnlineRoomOverlays } from './OnlineRoomShell';

export type SnookerColorId = 'cue' | 'red' | 'yellow' | 'green' | 'brown' | 'blue' | 'pink' | 'black';

export interface SnookerBall {
  id: string;
  color: SnookerColorId;
  points: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  pocketed: boolean;
  spotX: number;
  spotY: number;
}

interface SnookerGameProps {
  cloudUser: User | null;
  friendships: FriendshipRecord[];
  activeOnlineRoom?: GameRoomRecord | null;
  currentPlayerAvatar?: string;
  onReplaceOnlineRoom?: (room: OnlineRoomSnapshot | null) => void;
  onBack: () => void;
  onOpenFriends: () => void;
  onInviteFriend: (friendUid: string, friendName: string, initialPayload: Record<string, unknown>) => Promise<GameRoomRecord | null>;
  onMatchFinish: (result: 'win' | 'loss' | 'draw', score: number, durationSec: number) => void;
}

const W = 340;
const H = 520;
const RAIL = 22;
const POCKET_R = 14.5;
const BALL_R = 7.4;
const BAULK_Y = H - RAIL - 102;
const D_RADIUS = 44;

const POCKETS = [
  { x: RAIL + 6, y: RAIL + 6 },
  { x: W - RAIL - 6, y: RAIL + 6 },
  { x: RAIL + 2, y: H / 2 },
  { x: W - RAIL - 2, y: H / 2 },
  { x: RAIL + 6, y: H - RAIL - 6 },
  { x: W - RAIL - 6, y: H - RAIL - 6 },
];

const BALL_FILL: Record<SnookerColorId, string> = {
  cue: '#FFFFFF',
  red: '#DC2626',
  yellow: '#FACC15',
  green: '#16A34A',
  brown: '#92400E',
  blue: '#2563EB',
  pink: '#EC4899',
  black: '#111827',
};

const COLOR_ORDER: SnookerColorId[] = ['yellow', 'green', 'brown', 'blue', 'pink', 'black'];

export function createInitialSnookerBalls(): SnookerBall[] {
  const cx = W / 2;
  const balls: SnookerBall[] = [
    { id: 'cue', color: 'cue', points: 0, x: cx - 14, y: BAULK_Y + 18, vx: 0, vy: 0, r: BALL_R, pocketed: false, spotX: cx, spotY: BAULK_Y + 18 },
    { id: 'yellow', color: 'yellow', points: 2, x: cx + D_RADIUS, y: BAULK_Y, vx: 0, vy: 0, r: BALL_R, pocketed: false, spotX: cx + D_RADIUS, spotY: BAULK_Y },
    { id: 'green', color: 'green', points: 3, x: cx - D_RADIUS, y: BAULK_Y, vx: 0, vy: 0, r: BALL_R, pocketed: false, spotX: cx - D_RADIUS, spotY: BAULK_Y },
    { id: 'brown', color: 'brown', points: 4, x: cx, y: BAULK_Y, vx: 0, vy: 0, r: BALL_R, pocketed: false, spotX: cx, spotY: BAULK_Y },
    { id: 'blue', color: 'blue', points: 5, x: cx, y: H / 2, vx: 0, vy: 0, r: BALL_R, pocketed: false, spotX: cx, spotY: H / 2 },
    { id: 'pink', color: 'pink', points: 6, x: cx, y: 152, vx: 0, vy: 0, r: BALL_R, pocketed: false, spotX: cx, spotY: 152 },
    { id: 'black', color: 'black', points: 7, x: cx, y: 66, vx: 0, vy: 0, r: BALL_R, pocketed: false, spotX: cx, spotY: 66 },
  ];

  // 15 Reds in inverted triangle above pink
  let redIdx = 1;
  const startY = 132;
  const rowDy = BALL_R * 1.82;
  const colDx = BALL_R * 2.08;
  for (let row = 0; row < 5; row++) {
    const y = startY - row * rowDy;
    const rowWidth = row * colDx;
    for (let col = 0; col <= row; col++) {
      const x = cx - rowWidth / 2 + col * colDx;
      balls.push({
        id: `r${redIdx++}`,
        color: 'red',
        points: 1,
        x,
        y,
        vx: 0,
        vy: 0,
        r: BALL_R,
        pocketed: false,
        spotX: x,
        spotY: y,
      });
    }
  }
  return balls;
}

export function buildInitialSnookerRoomPayload(): Record<string, unknown> {
  const balls = createInitialSnookerBalls().map((b) => ({
    id: b.id,
    x: Math.round(b.x * 10) / 10,
    y: Math.round(b.y * 10) / 10,
    p: b.pocketed ? 1 : 0,
  }));
  return {
    expectingRed: true,
    colorStageIdx: 0,
    cueInHand: false,
    note: 'Frame started! Player 1 breaks on Reds.',
    balls,
  };
}

export const SnookerGame: React.FC<SnookerGameProps> = ({
  cloudUser,
  friendships,
  activeOnlineRoom,
  currentPlayerAvatar,
  onReplaceOnlineRoom,
  onBack,
  onOpenFriends,
  onInviteFriend,
  onMatchFinish,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<'solo' | '2p' | 'online'>(activeOnlineRoom ? 'online' : 'solo');
  const [aiDifficulty, setAiDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [phase, setPhase] = useState<'aiming' | 'shooting' | 'paused' | 'ended'>('aiming');
  const [turn, setTurn] = useState<1 | 2>(1);
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [expectingRed, setExpectingRed] = useState(true);
  const [colorStageIdx, setColorStageIdx] = useState(0);
  const [cueInHand, setCueInHand] = useState(false);
  const [turnTimer, setTurnTimer] = useState(30);
  const [statusMsg, setStatusMsg] = useState('Target: Red (1 pt). Drag back from cue ball to shoot.');
  const [winnerLabel, setWinnerLabel] = useState('');
  const [showHelp, setShowHelp] = useState(false);
  const [showFriendPicker, setShowFriendPicker] = useState(false);

  // Online Room Sync
  const [onlineRoom, setOnlineRoom] = useState<GameRoomRecord | null>(activeOnlineRoom || null);
  const onlineRoomRef = useRef<GameRoomRecord | null>(onlineRoom);
  onlineRoomRef.current = onlineRoom;

  const ballsRef = useRef<SnookerBall[]>(createInitialSnookerBalls());
  const aimDragRef = useRef<{ active: boolean; curX: number; curY: number }>({
    active: false,
    curX: W / 2,
    curY: BAULK_Y,
  });
  const shotPocketedRef = useRef<SnookerBall[]>([]);
  const firstHitColorRef = useRef<SnookerColorId | null>(null);
  const lastSoundRef = useRef(0);
  const startMsRef = useRef(Date.now());
  const reportedRef = useRef(false);

  const stateRef = useRef({
    mode,
    aiDifficulty,
    phase,
    turn,
    p1Score,
    p2Score,
    expectingRed,
    colorStageIdx,
    cueInHand,
  });
  stateRef.current = {
    mode,
    aiDifficulty,
    phase,
    turn,
    p1Score,
    p2Score,
    expectingRed,
    colorStageIdx,
    cueInHand,
  };

  const online = useOnlineMatch({
    initialRoom: (onlineRoom as OnlineRoomSnapshot | null) || null,
    currentUserUid: cloudUser?.uid,
    currentUserAvatar: currentPlayerAvatar,
    enabled: mode === 'online' && Boolean(cloudUser?.uid && onlineRoom?.roomId),
    onRoomReplaced: (next) => {
      setOnlineRoom((next as GameRoomRecord | null) || null);
      if (next) {
        ballsRef.current = createInitialSnookerBalls();
        setPhase('aiming');
        setWinnerLabel('');
        reportedRef.current = false;
      }
      onReplaceOnlineRoom?.(next);
    },
    onMatchFinished: (outcome, p1, p2) => {
      if (!reportedRef.current) {
        reportedRef.current = true;
        const dur = Math.max(10, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(outcome, Math.max(p1, p2), dur);
      }
    },
  });

  const onlineRef = useRef(online);
  onlineRef.current = online;
  const remoteAimRef = useRef<{ active: boolean; curX: number; curY: number }>({
    active: false,
    curX: W / 2,
    curY: BAULK_Y,
  });

  // Sync incoming activeOnlineRoom prop
  useEffect(() => {
    if (activeOnlineRoom) {
      setOnlineRoom(activeOnlineRoom);
      setMode('online');
    }
  }, [activeOnlineRoom]);

  // Apply real-time room updates in online mode
  useEffect(() => {
    if (mode !== 'online' || !online.room || !cloudUser) return;
    const room = online.room;
    setOnlineRoom(room);
    const payload = (room.statePayload || {}) as {
      expectingRed?: boolean;
      colorStageIdx?: number;
      cueInHand?: boolean;
      note?: string;
      balls?: { id: string; x: number; y: number; p: number }[];
      liveBalls?: { id: string; x: number; y: number; p: number }[];
      liveAim?: { active: boolean; curX: number; curY: number };
    };
    const guestSt = (room.guestState || {}) as {
      liveBalls?: { id: string; x: number; y: number; p: number }[];
      liveAim?: { active: boolean; curX: number; curY: number };
    };

    const isMyTurnNow = room.currentTurnUid === cloudUser.uid;
    const remoteBalls = !isMyTurnNow
      ? (room.currentTurnUid === room.guestUid && Array.isArray(guestSt.liveBalls)
          ? guestSt.liveBalls
          : Array.isArray(payload.liveBalls)
            ? payload.liveBalls
            : payload.balls)
      : payload.balls;

    if (!isMyTurnNow) {
      const rAim = room.currentTurnUid === room.guestUid ? guestSt.liveAim : payload.liveAim;
      remoteAimRef.current = rAim || { active: false, curX: W / 2, curY: BAULK_Y };
    } else {
      remoteAimRef.current.active = false;
    }

    if (Array.isArray(remoteBalls) && stateRef.current.phase !== 'shooting') {
      const freshTemplate = createInitialSnookerBalls();
      const byId = new Map(remoteBalls.map((b) => [b.id, b]));
      ballsRef.current = freshTemplate.map((tpl) => {
        const remote = byId.get(tpl.id);
        return remote
          ? { ...tpl, x: Number(remote.x), y: Number(remote.y), pocketed: remote.p === 1, vx: 0, vy: 0 }
          : tpl;
      });
    } else if ((!payload || !Array.isArray(payload.balls)) && room.turnNumber === 0 && stateRef.current.phase !== 'shooting') {
      ballsRef.current = createInitialSnookerBalls();
      setPhase('aiming');
    }

    setP1Score(room.p1Score);
    setP2Score(room.p2Score);
    setExpectingRed(payload?.expectingRed ?? true);
    setColorStageIdx(payload?.colorStageIdx ?? 0);
    setCueInHand(payload?.cueInHand ?? false);
    setTurn(room.currentTurnUid === room.hostUid ? 1 : 2);
    setTurnTimer(30);

    if (room.status === 'finished' || room.status === 'abandoned') {
      setPhase('ended');
      const iWon = room.winnerUid === cloudUser.uid;
      setWinnerLabel(
        room.status === 'abandoned'
          ? iWon
            ? 'Opponent Left — You Win!'
            : 'Match Abandoned'
          : room.winnerUid === room.hostUid
            ? `${room.player1Name} Wins!`
            : `${room.player2Name} Wins!`
      );
    } else if (room.status === 'waiting') {
      setStatusMsg(`Waiting for ${room.player2Name} to accept invite...`);
    } else {
      if (stateRef.current.phase !== 'shooting') {
        setPhase('aiming');
      }
      setStatusMsg(payload?.note || `${room.currentTurnUid === room.hostUid ? room.player1Name : room.player2Name}'s Turn`);
    }
  }, [mode, online.room, cloudUser]);

  const resetLocalMatch = useCallback(
    (nextMode: 'solo' | '2p' = mode === 'online' ? 'solo' : mode) => {
      setOnlineRoom(null);
      setMode(nextMode);
      ballsRef.current = createInitialSnookerBalls();
      reportedRef.current = false;
      startMsRef.current = Date.now();
      setPhase('aiming');
      setTurn(1);
      setP1Score(0);
      setP2Score(0);
      setExpectingRed(true);
      setColorStageIdx(0);
      setCueInHand(false);
      setTurnTimer(30);
      setWinnerLabel('');
      setStatusMsg('Target: Red (1 pt). Drag back from cue ball to shoot.');
    },
    [mode]
  );

  const isMyOnlineTurn =
    mode !== 'online' ||
    (online.canPlay && onlineRoom !== null && cloudUser !== null && onlineRoom.currentTurnUid === cloudUser.uid);

  const canHumanAim =
    phase === 'aiming' &&
    isMyOnlineTurn &&
    !(mode === 'solo' && turn === 2);

  // Respot color ball safely
  const respotBall = (ball: SnookerBall) => {
    ball.pocketed = false;
    ball.vx = 0;
    ball.vy = 0;
    let tx = ball.spotX;
    let ty = ball.spotY;
    for (let offset = 0; offset <= 60; offset += 6) {
      const blocked = ballsRef.current.some(
        (other) => other.id !== ball.id && !other.pocketed && Math.hypot(other.x - tx, other.y - ty) < BALL_R * 2.1
      );
      if (!blocked) break;
      ty = Math.min(H - RAIL - BALL_R * 2, ball.spotY + offset);
      tx = ball.spotX;
    }
    ball.x = tx;
    ball.y = ty;
  };

  // Turn timer
  useEffect(() => {
    if (phase !== 'aiming') return;
    if (mode === 'online' && onlineRoom?.status !== 'playing') return;
    const id = window.setInterval(() => {
      setTurnTimer((prev) => {
        if (prev <= 1) {
          if (mode !== 'online') {
            const nextT: 1 | 2 = stateRef.current.turn === 1 ? 2 : 1;
            setTurn(nextT);
            setCueInHand(false);
            setStatusMsg(`Turn timer expired! Player ${nextT}'s turn.`);
            soundEngine.playError();
          }
          return 30;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase, mode, onlineRoom?.status]);

  // AI shot scheduler in Solo mode
  useEffect(() => {
    if (mode !== 'solo' || phase !== 'aiming' || turn !== 2) return;
    const timer = window.setTimeout(() => {
      const cue = ballsRef.current.find((b) => b.color === 'cue');
      if (!cue || cue.pocketed) return;
      if (stateRef.current.cueInHand) {
        cue.x = W / 2 + (Math.random() - 0.5) * 32;
        cue.y = BAULK_Y + 12;
        cue.pocketed = false;
        setCueInHand(false);
      }

      const redsLeft = ballsRef.current.some((b) => b.color === 'red' && !b.pocketed);
      const targetColor: SnookerColorId = redsLeft
        ? stateRef.current.expectingRed
          ? 'red'
          : COLOR_ORDER[Math.floor(Math.random() * COLOR_ORDER.length)]
        : COLOR_ORDER[Math.min(COLOR_ORDER.length - 1, stateRef.current.colorStageIdx)];

      let targets = ballsRef.current.filter((b) => !b.pocketed && (stateRef.current.expectingRed || !redsLeft ? b.color === targetColor : b.color !== 'red' && b.color !== 'cue'));
      if (targets.length === 0) targets = ballsRef.current.filter((b) => !b.pocketed && b.color !== 'cue');
      if (targets.length === 0) return;

      // Pick best pocket-aligned target
      let bestBall = targets[0];
      let bestAlign = Infinity;
      for (const t of targets) {
        for (const pk of POCKETS) {
          const d = Math.hypot(t.x - pk.x, t.y - pk.y) + Math.hypot(t.x - cue.x, t.y - cue.y) * 0.4;
          if (d < bestAlign) {
            bestAlign = d;
            bestBall = t;
          }
        }
      }

      const aimAngle = Math.atan2(bestBall.y - cue.y, bestBall.x - cue.x);
      const spread = aiDifficulty === 'easy' ? 0.16 : aiDifficulty === 'medium' ? 0.07 : 0.02;
      const finalAngle = aimAngle + (Math.random() - 0.5) * spread;
      const power = aiDifficulty === 'hard' ? 11.5 : 9.8;

      cue.vx = Math.cos(finalAngle) * power;
      cue.vy = Math.sin(finalAngle) * power;
      shotPocketedRef.current = [];
      firstHitColorRef.current = null;
      setPhase('shooting');
      soundEngine.playThrow();
    }, 850);
    return () => clearTimeout(timer);
  }, [mode, phase, turn, aiDifficulty]);

  const resolveShotOutcome = useCallback(() => {
    const st = stateRef.current;
    const curTurn = st.turn;
    const pocketed = shotPocketedRef.current;
    const firstHit = firstHitColorRef.current;
    const redsRemaining = ballsRef.current.some((b) => b.color === 'red' && !b.pocketed);

    let nextP1 = st.p1Score;
    let nextP2 = st.p2Score;
    let nextExpectingRed = st.expectingRed;
    let nextColorStage = st.colorStageIdx;
    let nextCueInHand = false;
    let keepTurn = false;
    let foulPts = 0;
    let note = '';

    const cueBall = ballsRef.current.find((b) => b.color === 'cue')!;
    const cuePotted = cueBall.pocketed;
    if (cuePotted) {
      foulPts = Math.max(foulPts, 4);
      cueBall.pocketed = false;
      cueBall.x = W / 2;
      cueBall.y = BAULK_Y + 18;
      cueBall.vx = 0;
      cueBall.vy = 0;
      nextCueInHand = true;
    }

    const expectedLabel = redsRemaining
      ? st.expectingRed
        ? 'Red'
        : 'Color'
      : COLOR_ORDER[Math.min(COLOR_ORDER.length - 1, st.colorStageIdx)];

    if (!firstHit) {
      foulPts = Math.max(foulPts, 4);
    } else if (redsRemaining) {
      if (st.expectingRed && firstHit !== 'red') foulPts = Math.max(foulPts, 4);
      if (!st.expectingRed && firstHit === 'red') foulPts = Math.max(foulPts, 4);
    } else {
      if (firstHit !== expectedLabel) {
        const hitBall = ballsRef.current.find((b) => b.color === firstHit);
        foulPts = Math.max(foulPts, hitBall?.points || 4, 4);
      }
    }

    const scoredBalls = pocketed.filter((b) => b.color !== 'cue');
    for (const pb of scoredBalls) {
      if (redsRemaining && st.expectingRed && pb.color !== 'red') {
        foulPts = Math.max(foulPts, pb.points, 4);
      }
      if (redsRemaining && !st.expectingRed && pb.color === 'red') {
        foulPts = Math.max(foulPts, 4);
      }
      if (!redsRemaining && pb.color !== expectedLabel) {
        foulPts = Math.max(foulPts, pb.points, 4);
      }
    }

    if (foulPts > 0) {
      // Respot all colors if reds remain, or non-target colors during clearing
      scoredBalls.forEach((b) => {
        if (b.color !== 'red') respotBall(b);
      });
      if (curTurn === 1) nextP2 += foulPts;
      else nextP1 += foulPts;
      keepTurn = false;
      nextExpectingRed = ballsRef.current.some((b) => b.color === 'red' && !b.pocketed);
      note = `Foul! +${foulPts} pts awarded to ${curTurn === 1 ? 'P2' : 'P1'}.`;
      soundEngine.playError();
    } else if (scoredBalls.length > 0) {
      let ptsGained = 0;
      if (redsRemaining || scoredBalls.some((b) => b.color === 'red')) {
        if (st.expectingRed) {
          ptsGained = scoredBalls.filter((b) => b.color === 'red').length;
          nextExpectingRed = false;
          note = `Red potted (+${ptsGained})! Shoot any Color next.`;
        } else {
          const col = scoredBalls[0];
          ptsGained = col.points;
          scoredBalls.forEach((b) => {
            if (b.color !== 'red') respotBall(b);
          });
          nextExpectingRed = ballsRef.current.some((b) => b.color === 'red' && !b.pocketed);
          note = `${col.color.toUpperCase()} potted (+${ptsGained})! ${nextExpectingRed ? 'Shoot Red next.' : 'Clear colors in order!'}`;
        }
      } else {
        ptsGained = scoredBalls.reduce((sum, b) => sum + b.points, 0);
        nextColorStage = Math.min(COLOR_ORDER.length, nextColorStage + 1);
        nextExpectingRed = false;
        note = `Cleared ${expectedLabel}! (+${ptsGained} pts)`;
      }
      if (curTurn === 1) nextP1 += ptsGained;
      else nextP2 += ptsGained;
      keepTurn = true;
    } else {
      keepTurn = false;
      nextExpectingRed = ballsRef.current.some((b) => b.color === 'red' && !b.pocketed);
      note = `Turn passes to ${curTurn === 1 ? 'Player 2' : 'Player 1'}`;
    }

    // Check Frame Completion (all reds AND all colors pocketed)
    const anyLeft = ballsRef.current.some((b) => b.color !== 'cue' && !b.pocketed);
    const nextTurn: 1 | 2 = keepTurn ? curTurn : curTurn === 1 ? 2 : 1;

    setP1Score(nextP1);
    setP2Score(nextP2);
    setExpectingRed(nextExpectingRed);
    setColorStageIdx(nextColorStage);
    setCueInHand(nextCueInHand);
    setTurn(nextTurn);
    setTurnTimer(30);
    setStatusMsg(note);

    if (anyLeft) {
      setPhase('aiming');
    } else {
      setPhase('ended');
      const winP: 1 | 2 | 'draw' = nextP1 > nextP2 ? 1 : nextP2 > nextP1 ? 2 : 'draw';
      setWinnerLabel(winP === 'draw' ? 'Frame Tied!' : `Player ${winP} Wins (${nextP1}–${nextP2})!`);
      if (!reportedRef.current && st.mode !== 'online') {
        reportedRef.current = true;
        if (winP === 1) soundEngine.playVictory();
        const dur = Math.max(10, Math.round((Date.now() - startMsRef.current) / 1000));
        onMatchFinish(winP === 'draw' ? 'draw' : winP === 1 ? 'win' : 'loss', nextP1, dur);
      }
    }

    // Push Online Move through unified multiplayer engine if Online mode and it was my shot
    const rm = onlineRef.current.room || onlineRoomRef.current;
    if (st.mode === 'online' && rm && cloudUser && rm.currentTurnUid === cloudUser.uid) {
      const nextTurnUid = nextTurn === 1 ? rm.hostUid : rm.guestUid;
      const winUid = !anyLeft ? (nextP1 > nextP2 ? rm.hostUid : nextP2 > nextP1 ? rm.guestUid : 'draw') : '';
      const compactBalls = ballsRef.current.map((b) => ({
        id: b.id,
        x: Math.round(b.x * 10) / 10,
        y: Math.round(b.y * 10) / 10,
        p: b.pocketed ? 1 : 0,
      }));
      onlineRef.current.submitTurnMove({
        nextTurnUid,
        p1Score: nextP1,
        p2Score: nextP2,
        status: anyLeft ? 'playing' : 'finished',
        winnerUid: winUid,
        statePayload: {
          expectingRed: nextExpectingRed,
          colorStageIdx: nextColorStage,
          cueInHand: nextCueInHand,
          note,
          balls: compactBalls,
          liveBalls: compactBalls,
          liveAim: { active: false, curX: W / 2, curY: BAULK_Y },
        },
      }).catch(() => {});
    }
  }, [cloudUser, onMatchFinish]);

  // Physics + Canvas Render Loop
  useEffect(() => {
    let raf = 0;

    const triggerClack = (spd: number) => {
      const now = performance.now();
      if (now - lastSoundRef.current > 38 && spd > 0.7) {
        lastSoundRef.current = now;
        soundEngine.playClack(Math.min(1.4, spd / 8));
      }
    };

    const stepPhysics = () => {
      const activeBalls = ballsRef.current.filter((b) => !b.pocketed);
      const SUB = 5;
      for (let s = 0; s < SUB; s++) {
        for (const b of activeBalls) {
          if (b.pocketed) continue;
          b.x += b.vx / SUB;
          b.y += b.vy / SUB;

          // Pocket capture
          let potted = false;
          for (const pk of POCKETS) {
            if (Math.hypot(b.x - pk.x, b.y - pk.y) < POCKET_R) {
              b.pocketed = true;
              b.vx = 0;
              b.vy = 0;
              shotPocketedRef.current.push(b);
              if (b.color === 'cue') soundEngine.playError();
              else soundEngine.playPocket();
              potted = true;
              break;
            }
          }
          if (potted) continue;

          // Cushions
          const minX = RAIL + b.r;
          const maxX = W - RAIL - b.r;
          const minY = RAIL + b.r;
          const maxY = H - RAIL - b.r;
          if (b.x < minX) {
            b.x = minX;
            b.vx = Math.abs(b.vx) * 0.82;
            triggerClack(Math.abs(b.vx));
          } else if (b.x > maxX) {
            b.x = maxX;
            b.vx = -Math.abs(b.vx) * 0.82;
            triggerClack(Math.abs(b.vx));
          }
          if (b.y < minY) {
            b.y = minY;
            b.vy = Math.abs(b.vy) * 0.82;
            triggerClack(Math.abs(b.vy));
          } else if (b.y > maxY) {
            b.y = maxY;
            b.vy = -Math.abs(b.vy) * 0.82;
            triggerClack(Math.abs(b.vy));
          }
        }

        // Elastic ball-ball collisions
        for (let i = 0; i < activeBalls.length; i++) {
          for (let j = i + 1; j < activeBalls.length; j++) {
            const a = activeBalls[i];
            const b = activeBalls[j];
            if (a.pocketed || b.pocketed) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const minD = a.r + b.r;
            const dSq = dx * dx + dy * dy;
            if (dSq < minD * minD) {
              const dist = Math.sqrt(dSq) || 0.001;
              const nx = dx / dist;
              const ny = dy / dist;
              const ov = (minD - dist) * 0.5;
              a.x -= nx * ov;
              a.y -= ny * ov;
              b.x += nx * ov;
              b.y += ny * ov;

              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const vn = rvx * nx + rvy * ny;
              if (vn < 0) {
                const jImp = -(1 + 0.93) * vn * 0.5;
                a.vx -= jImp * nx;
                a.vy -= jImp * ny;
                b.vx += jImp * nx;
                b.vy += jImp * ny;
                triggerClack(Math.abs(vn));
                if (!firstHitColorRef.current) {
                  if (a.color === 'cue' && b.color !== 'cue') firstHitColorRef.current = b.color;
                  else if (b.color === 'cue' && a.color !== 'cue') firstHitColorRef.current = a.color;
                }
              }
            }
          }
        }
      }

      let moving = false;
      for (const b of activeBalls) {
        if (b.pocketed) continue;
        b.vx *= 0.986;
        b.vy *= 0.986;
        if (Math.hypot(b.vx, b.vy) < 0.06) {
          b.vx = 0;
          b.vy = 0;
        } else {
          moving = true;
        }
      }

      if (moving) {
        if (stateRef.current.mode === 'online' && onlineRef.current.isMyTurn) {
          const compactLive = ballsRef.current.map((b) => ({
            id: b.id,
            x: Math.round(b.x * 10) / 10,
            y: Math.round(b.y * 10) / 10,
            p: b.pocketed ? 1 : 0,
          }));
          if (onlineRef.current.isHost) {
            const prevP = (onlineRef.current.room?.statePayload || {}) as Record<string, unknown>;
            onlineRef.current.pushHostRealtimeState({
              statePayload: { ...prevP, liveBalls: compactLive, liveAim: { active: false, curX: W / 2, curY: BAULK_Y } },
              p1Score: stateRef.current.p1Score,
              p2Score: stateRef.current.p2Score,
            });
          } else {
            onlineRef.current.pushGuestRealtimeState({ liveBalls: compactLive, liveAim: { active: false, curX: W / 2, curY: BAULK_Y } });
          }
        }
      } else {
        resolveShotOutcome();
      }
    };

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      // Mahogany Wooden Frame
      ctx.fillStyle = '#451A03';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, W - 4, H - 4);

      // Tournament Green Felt
      const felt = ctx.createLinearGradient(0, 0, 0, H);
      felt.addColorStop(0, '#0F6B3E');
      felt.addColorStop(1, '#0B5330');
      ctx.fillStyle = felt;
      ctx.fillRect(RAIL, RAIL, W - RAIL * 2, H - RAIL * 2);

      // Baulk Line + D-Zone
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(RAIL, BAULK_Y);
      ctx.lineTo(W - RAIL, BAULK_Y);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(W / 2, BAULK_Y, D_RADIUS, 0, Math.PI, false);
      ctx.stroke();

      // Spots
      const spots = [
        [W / 2, H / 2],
        [W / 2, 152],
        [W / 2, 66],
      ];
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      spots.forEach(([sx, sy]) => {
        ctx.beginPath();
        ctx.arc(sx, sy, 2, 0, Math.PI * 2);
        ctx.fill();
      });

      // 6 Brass-Rimmed Pockets
      for (const pk of POCKETS) {
        ctx.fillStyle = '#090D16';
        ctx.beginPath();
        ctx.arc(pk.x, pk.y, POCKET_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Aiming Guide Line + Cue Stick (local or remote opponent live aim)
      const cue = ballsRef.current.find((b) => b.color === 'cue');
      const activeAim =
        aimDragRef.current.active && stateRef.current.phase === 'aiming'
          ? aimDragRef.current
          : stateRef.current.mode === 'online' && !onlineRef.current.isMyTurn && remoteAimRef.current.active
            ? remoteAimRef.current
            : null;
      if (cue && !cue.pocketed && activeAim) {
        const dx = cue.x - activeAim.curX;
        const dy = cue.y - activeAim.curY;
        const dist = Math.hypot(dx, dy);
        if (dist > 6) {
          const ux = dx / dist;
          const uy = dy / dist;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(cue.x, cue.y);
          ctx.lineTo(cue.x + ux * 165, cue.y + uy * 165);
          ctx.stroke();
          ctx.setLineDash([]);

          // Cue Stick behind cue ball
          const pull = Math.min(80, dist);
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 4.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cue.x - ux * (14 + pull * 0.4), cue.y - uy * (14 + pull * 0.4));
          ctx.lineTo(cue.x - ux * (105 + pull * 0.6), cue.y - uy * (105 + pull * 0.6));
          ctx.stroke();
        }
      }

      // Draw Balls
      for (const b of ballsRef.current) {
        if (b.pocketed) continue;
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath();
        ctx.arc(b.x + 1.5, b.y + 2, b.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = BALL_FILL[b.color];
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();

        // Specular highlight
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.arc(b.x - 2, b.y - 2, b.r * 0.34, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    const loop = () => {
      if (stateRef.current.phase === 'shooting') {
        stepPhysics();
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [resolveShotOutcome]);

  const toCanvasPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * W,
      y: ((e.clientY - r.top) / r.height) * H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canHumanAim) return;
    const pt = toCanvasPt(e);
    const cue = ballsRef.current.find((b) => b.color === 'cue')!;
    if (cueInHand && pt.y >= BAULK_Y && Math.hypot(pt.x - W / 2, pt.y - BAULK_Y) <= D_RADIUS + 18) {
      cue.x = Math.max(RAIL + BALL_R * 2, Math.min(W - RAIL - BALL_R * 2, pt.x));
      cue.y = Math.max(BAULK_Y, Math.min(H - RAIL - BALL_R * 2, pt.y));
      setCueInHand(false);
      soundEngine.playTap();
      return;
    }
    if (Math.hypot(pt.x - cue.x, pt.y - cue.y) <= 44) {
      e.currentTarget.setPointerCapture(e.pointerId);
      aimDragRef.current = { active: true, curX: pt.x, curY: pt.y };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!aimDragRef.current.active || !canHumanAim) return;
    const pt = toCanvasPt(e);
    aimDragRef.current.curX = pt.x;
    aimDragRef.current.curY = pt.y;
    if (mode === 'online' && onlineRef.current.isMyTurn) {
      const liveAim = { active: true, curX: Math.round(pt.x), curY: Math.round(pt.y) };
      if (onlineRef.current.isHost) {
        const prevP = (onlineRef.current.room?.statePayload || {}) as Record<string, unknown>;
        onlineRef.current.pushHostRealtimeState({
          statePayload: { ...prevP, liveAim },
          p1Score: stateRef.current.p1Score,
          p2Score: stateRef.current.p2Score,
        });
      } else {
        onlineRef.current.pushGuestRealtimeState({ liveAim });
      }
    }
  };

  const handlePointerUp = () => {
    if (!aimDragRef.current.active || !canHumanAim) return;
    const { curX, curY } = aimDragRef.current;
    aimDragRef.current.active = false;
    const cue = ballsRef.current.find((b) => b.color === 'cue')!;
    const dx = cue.x - curX;
    const dy = cue.y - curY;
    const dist = Math.hypot(dx, dy);
    if (dist < 9) return;
    const power = Math.min(95, dist) * 0.165;
    cue.vx = (dx / dist) * power;
    cue.vy = (dy / dist) * power;
    shotPocketedRef.current = [];
    firstHitColorRef.current = null;
    setPhase('shooting');
    soundEngine.playThrow();
  };

  const handleBackExit = () => {
    if (mode === 'online') {
      online.forfeitMatch();
      onReplaceOnlineRoom?.(null);
    }
    onBack();
  };

  const p1Label = mode === 'online' && onlineRoom ? onlineRoom.player1Name : 'Player 1';
  const p2Label =
    mode === 'online' && onlineRoom ? onlineRoom.player2Name : mode === 'solo' ? `AI (${aiDifficulty})` : 'Player 2';

  return (
    <div className="w-full h-dvh overflow-hidden flex flex-col bg-[#061812] text-white select-none">
      {mode === 'online' && (
        <OnlineRoomOverlays
          room={online.room}
          currentUserUid={cloudUser?.uid}
          countdown={online.countdown}
          browserOffline={online.browserOffline}
          reconnecting={online.reconnecting}
          onReconnect={online.handleReconnect}
          onPlayAgain={online.triggerRematch}
          onExitRoom={handleBackExit}
        />
      )}
      <header className="px-3 py-2 bg-[#04110D] border-b border-emerald-500/25 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={handleBackExit}
          className="min-h-[38px] px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Menu</span>
        </button>

        <h1 className="text-sm font-black tracking-wide text-emerald-300 flex items-center gap-1.5">
          <span>SNOOKER PRO</span>
          {mode === 'online' && <Wifi className="w-3.5 h-3.5 text-sky-400 animate-pulse" />}
        </h1>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowHelp(true)}
            className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center"
            aria-label="Snooker Instructions"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          {mode !== 'online' && (
            <>
              <button
                type="button"
                onClick={() => setPhase((p) => (p === 'aiming' ? 'paused' : p === 'paused' ? 'aiming' : p))}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center"
                aria-label="Pause or Resume"
              >
                {phase === 'paused' ? <Play className="w-4 h-4 text-emerald-400" /> : <Pause className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => resetLocalMatch(mode === '2p' ? '2p' : 'solo')}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center"
                aria-label="Restart Match"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Mode Bar */}
      <div className="px-3 pt-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 bg-black/40 border border-white/10 rounded-xl p-0.5">
          <button
            type="button"
            onClick={() => resetLocalMatch('solo')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${
              mode === 'solo' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'
            }`}
          >
            Solo AI
          </button>
          <button
            type="button"
            onClick={() => resetLocalMatch('2p')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${
              mode === '2p' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'
            }`}
          >
            2P Local
          </button>
          <button
            type="button"
            onClick={() => setShowFriendPicker(true)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 ${
              mode === 'online' ? 'bg-sky-400 text-slate-950' : 'text-sky-300'
            }`}
          >
            <Users className="w-3 h-3" />
            <span>Play Friend</span>
          </button>
        </div>

        {mode === 'solo' && (
          <div className="flex items-center gap-1 bg-black/40 border border-white/10 rounded-xl p-0.5">
            {(['easy', 'medium', 'hard'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setAiDifficulty(d)}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase ${
                  aiDifficulty === d ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Scores & Status */}
      <div className="px-3 pt-1 space-y-1 shrink-0">
        <div className="grid grid-cols-3 gap-2 text-center bg-black/45 border border-emerald-500/25 rounded-2xl p-1.5 items-center">
          <div className={`rounded-xl py-1 px-2 ${turn === 1 ? 'bg-emerald-400/20 ring-1 ring-emerald-300' : ''}`}>
            <p className="text-[10px] font-bold text-emerald-200 truncate">{p1Label}</p>
            <p className="text-base font-black tabular-nums">{p1Score} pts</p>
          </div>
          <div>
            <p className="text-[10px] text-amber-300 font-bold">
              {ballsRef.current.some((b) => b.color === 'red' && !b.pocketed)
                ? expectingRed
                  ? 'Target: RED'
                  : 'Target: COLOR'
                : `Clear ${COLOR_ORDER[Math.min(COLOR_ORDER.length - 1, colorStageIdx)].toUpperCase()}`}
            </p>
            <p className="text-base font-black tabular-nums">{turnTimer}s</p>
          </div>
          <div className={`rounded-xl py-1 px-2 ${turn === 2 ? 'bg-emerald-400/20 ring-1 ring-emerald-300' : ''}`}>
            <p className="text-[10px] font-bold text-emerald-200 truncate">{p2Label}</p>
            <p className="text-base font-black tabular-nums">{p2Score} pts</p>
          </div>
        </div>
        <p className="text-center text-[11px] font-semibold text-amber-200 truncate">{statusMsg}</p>
      </div>

      {/* Full Screen Snooker Table */}
      <main className="flex-1 min-h-0 flex items-center justify-center p-1.5 relative">
        <div className="game-stage">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="fit-340-520 rounded-2xl shadow-2xl border-4 border-amber-950 touch-none"
          />
        </div>

        {phase === 'paused' && (
          <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 z-20">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border border-emerald-500/40 p-6 text-center space-y-3">
              <h2 className="text-xl font-black">Snooker Paused</h2>
              <button
                type="button"
                onClick={() => setPhase('aiming')}
                className="w-full min-h-[44px] rounded-xl bg-emerald-500 text-slate-950 font-black text-sm"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={() => resetLocalMatch(mode === '2p' ? '2p' : 'solo')}
                className="w-full min-h-[44px] rounded-xl bg-slate-800 text-white font-bold text-sm"
              >
                Restart
              </button>
              <button
                type="button"
                onClick={handleBackExit}
                className="w-full min-h-[44px] rounded-xl bg-slate-800 text-slate-300 font-bold text-sm"
              >
                Main Menu
              </button>
            </div>
          </div>
        )}

        {phase === 'ended' && mode !== 'online' && (
          <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 z-20">
            <div className="w-full max-w-xs rounded-3xl bg-slate-900 border-2 border-amber-400/60 p-6 text-center space-y-4">
              <Trophy className="w-10 h-10 text-amber-300 mx-auto animate-bounce" />
              <h2 className="text-xl font-black">{winnerLabel}</h2>
              <p className="text-xs text-slate-300 tabular-nums">
                Final Score: {p1Label} {p1Score} — {p2Label} {p2Score}
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => resetLocalMatch('solo')}
                  className="min-h-[44px] rounded-xl bg-emerald-500 text-slate-950 font-black text-sm"
                >
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={handleBackExit}
                  className="min-h-[44px] rounded-xl bg-slate-800 text-white font-bold text-sm"
                >
                  Main Menu
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Play With Friend Online Picker */}
      {showFriendPicker && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-sky-400/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">Invite Friend to Snooker</h3>
              <button
                type="button"
                onClick={() => setShowFriendPicker(false)}
                className="min-h-[34px] min-w-[34px] rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {!cloudUser ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-300">
                  Sign in on Friends / Profile to invite friends by Player UID and play Snooker online in real time.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShowFriendPicker(false);
                    onOpenFriends();
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-sky-500 text-slate-950 font-black text-xs"
                >
                  Go to Friends &amp; Login
                </button>
              </div>
            ) : friendships.length === 0 ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-300">You have no friends added yet. Add a friend using their Player UID!</p>
                <button
                  type="button"
                  onClick={() => {
                    setShowFriendPicker(false);
                    onOpenFriends();
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-sky-500 text-slate-950 font-black text-xs"
                >
                  Add Friend by UID
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {friendships.map((f) => {
                  const isU1 = f.user1Uid === cloudUser.uid;
                  const fUid = isU1 ? f.user2Uid : f.user1Uid;
                  const fName = isU1 ? f.user2Name : f.user1Name;
                  const fPuid = isU1 ? f.user2PlayerUid : f.user1PlayerUid;
                  return (
                    <button
                      key={f.pairId}
                      type="button"
                      onClick={async () => {
                        setShowFriendPicker(false);
                        const room = await onInviteFriend(fUid, fName, buildInitialSnookerRoomPayload());
                        if (room) {
                          setOnlineRoom(room);
                          setMode('online');
                          setStatusMsg(`Invited ${fName}! Waiting for them to accept...`);
                        }
                      }}
                      className="w-full rounded-2xl bg-slate-950 border border-slate-800 hover:border-sky-400 p-3 flex items-center justify-between text-left"
                    >
                      <div>
                        <p className="text-sm font-black">{fName}</p>
                        <p className="text-[11px] font-mono text-sky-300">{fPuid}</p>
                      </div>
                      <span className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-black">
                        Invite
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {showHelp && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-emerald-400/40 p-5 space-y-3 text-xs text-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-emerald-300">How to Play Snooker</h3>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="min-h-[34px] min-w-[34px] rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p>1. Drag back from the white cue ball to aim and control shot power, then release.</p>
            <p>2. Pot a Red ball (1 pt), then pot any Color (Yellow 2, Green 3, Brown 4, Blue 5, Pink 6, Black 7).</p>
            <p>3. Colors return to their spots while Reds remain. Once Reds are gone, pot Colors in order.</p>
            <p>4. Fouls award 4–7 points to your opponent. Highest score wins!</p>
          </div>
        </div>
      )}
    </div>
  );
};
