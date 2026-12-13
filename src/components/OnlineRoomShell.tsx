import React, { useMemo, useState } from 'react';
import {
  Check,
  Crown,
  Gamepad2,
  LogOut,
  RefreshCw,
  Search,
  Send,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { FriendshipRecord, GameInvitationRecord, GameRoomRecord, PlayerDirectoryEntry } from '../lib/multiplayerService';
import { GameKey } from '../types/game';
import { BASE_GAMES_CATALOG, getGameTitle } from '../utils/gamesCatalog';

const FALLBACK_AVATAR = 'https://api.dicebear.com/9.x/bottts-neutral/svg?seed=Player';

interface OnlineRoomOverlaysProps {
  room: GameRoomRecord | null;
  currentUserUid?: string;
  countdown: number | null;
  browserOffline: boolean;
  reconnecting: boolean;
  onReconnect: () => void;
  onPlayAgain: () => void;
  onExitRoom: () => void;
  showHeaderStrip?: boolean;
}

export const OnlineRoomOverlays: React.FC<OnlineRoomOverlaysProps> = ({
  room,
  currentUserUid,
  countdown,
  browserOffline,
  reconnecting,
  onReconnect,
  onPlayAgain,
  onExitRoom,
  showHeaderStrip = true,
}) => {
  if (!room) return null;

  const isHost = currentUserUid === room.hostUid;
  const myReady = isHost ? Boolean(room.rematchHostReady) : Boolean(room.rematchGuestReady);
  const oppReady = isHost ? Boolean(room.rematchGuestReady) : Boolean(room.rematchHostReady);
  const oppConnected = isHost ? room.guestConnected : room.hostConnected;
  const isFinished = room.status === 'finished' || room.status === 'abandoned';
  const iWon = Boolean(room.winnerUid && room.winnerUid === currentUserUid);
  const isDraw = isFinished && (!room.winnerUid || room.winnerUid === 'draw');

  return (
    <>
      {/* Compact Top Online Room Strip */}
      {showHeaderStrip && (
        <div className="w-full px-3 py-1.5 bg-slate-950/90 border-b border-sky-400/25 flex items-center justify-between gap-2 text-white z-30 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={room.player1Avatar || FALLBACK_AVATAR}
              alt={room.player1Name}
              className="w-7 h-7 rounded-lg bg-slate-800 object-cover border-2 border-rose-500 shrink-0"
            />
            <div className="min-w-0 leading-tight">
              <p className="text-[11px] font-black text-rose-300 truncate max-w-[78px]">{room.player1Name}</p>
              <p className="text-[9px] font-mono text-slate-400 tabular-nums">{room.p1Score} pts</p>
            </div>
          </div>

          <div className="flex flex-col items-center shrink-0">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-900 border border-white/15">
              <span
                className={`w-2 h-2 rounded-full ${
                  browserOffline || !oppConnected ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'
                }`}
              />
              <span className="text-sky-300">{getGameTitle(room.gameType)}</span>
              <span className="text-slate-500 font-mono">#{room.roomId.slice(-4)}</span>
            </div>
            <p className="text-[10px] font-bold text-slate-300 mt-0.5">
              {room.status === 'waiting'
                ? 'Waiting for opponent...'
                : isFinished
                  ? 'Match Ended'
                  : room.currentTurnUid === currentUserUid
                    ? 'Your Turn / Active'
                    : 'Opponent Active'}
            </p>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <div className="min-w-0 text-right leading-tight">
              <p className="text-[11px] font-black text-sky-300 truncate max-w-[78px]">{room.player2Name}</p>
              <p className="text-[9px] font-mono text-slate-400 tabular-nums">{room.p2Score} pts</p>
            </div>
            <img
              src={room.player2Avatar || FALLBACK_AVATAR}
              alt={room.player2Name}
              className="w-7 h-7 rounded-lg bg-slate-800 object-cover border-2 border-sky-400 shrink-0"
            />
          </div>
        </div>
      )}

      {/* Disconnection Banner & Reconnect Action */}
      {!isFinished && (browserOffline || !oppConnected) && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-40 w-[92%] max-w-sm rounded-2xl bg-amber-500/95 text-slate-950 px-3.5 py-2 shadow-xl border-2 border-amber-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black">
            {browserOffline ? <WifiOff className="w-4 h-4 shrink-0" /> : <Wifi className="w-4 h-4 shrink-0 animate-pulse" />}
            <span>
              {browserOffline
                ? 'Connection lost — Reconnecting...'
                : room.status === 'waiting'
                  ? `Waiting for ${isHost ? room.player2Name : room.player1Name} to join...`
                  : `${isHost ? room.player2Name : room.player1Name} disconnected`}
            </span>
          </div>
          <button
            type="button"
            onClick={onReconnect}
            disabled={reconnecting}
            className="px-2.5 py-1 rounded-lg bg-slate-950 text-white text-[11px] font-black flex items-center gap-1 shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${reconnecting ? 'animate-spin' : ''}`} />
            <span>Reconnect</span>
          </button>
        </div>
      )}

      {/* 3 - 2 - 1 - GO! Synchronized Start Countdown */}
      {countdown !== null && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 pointer-events-auto">
          <div className="rounded-3xl bg-slate-900/95 border-2 border-amber-400/70 px-10 py-8 text-center shadow-2xl space-y-2 animate-pop">
            <p className="text-xs font-black uppercase tracking-widest text-sky-300">
              {room.player1Name} vs {room.player2Name}
            </p>
            <p className="text-6xl font-black text-amber-400 drop-shadow-lg tabular-nums">
              {countdown > 0 ? countdown : 'GO!'}
            </p>
            <p className="text-xs font-bold text-slate-300">Both players connected · Get ready!</p>
          </div>
        </div>
      )}

      {/* Synchronized Post-Match Result + Play Again / Exit Overlay */}
      {isFinished && (
        <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-slate-900 border-2 border-amber-400/60 p-6 text-center text-white shadow-2xl space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center">
              <Crown className={`w-9 h-9 ${iWon ? 'text-amber-400' : isDraw ? 'text-sky-400' : 'text-rose-400'}`} />
            </div>

            <div>
              <p className="text-[11px] font-black uppercase tracking-widest text-sky-300">
                {getGameTitle(room.gameType)} · Online Result
              </p>
              <h2 className="text-2xl font-black mt-1">
                {room.status === 'abandoned' && iWon
                  ? 'Victory (Opponent Left)'
                  : isDraw
                    ? 'Match Draw!'
                    : iWon
                      ? 'You Won!'
                      : 'You Lost!'}
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-2.5 bg-slate-950/80 rounded-2xl p-3 border border-white/10">
              <div className="flex flex-col items-center">
                <img
                  src={room.player1Avatar || FALLBACK_AVATAR}
                  alt={room.player1Name}
                  className="w-10 h-10 rounded-xl border-2 border-rose-500 object-cover"
                />
                <p className="text-xs font-black mt-1 truncate max-w-[110px]">{room.player1Name}</p>
                <p className="text-lg font-black text-rose-400 tabular-nums">{room.p1Score}</p>
              </div>
              <div className="flex flex-col items-center">
                <img
                  src={room.player2Avatar || FALLBACK_AVATAR}
                  alt={room.player2Name}
                  className="w-10 h-10 rounded-xl border-2 border-sky-400 object-cover"
                />
                <p className="text-xs font-black mt-1 truncate max-w-[110px]">{room.player2Name}</p>
                <p className="text-lg font-black text-sky-400 tabular-nums">{room.p2Score}</p>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={onPlayAgain}
                disabled={myReady}
                className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 disabled:opacity-60 text-slate-950 font-black text-sm flex items-center justify-center gap-2"
              >
                <RefreshCw className={`w-4 h-4 ${myReady ? 'animate-spin' : ''}`} />
                <span>
                  {myReady
                    ? oppReady
                      ? 'Starting Rematch...'
                      : 'Waiting for Friend...'
                    : oppReady
                      ? 'Accept Rematch!'
                      : 'Play Again'}
                </span>
              </button>

              <button
                type="button"
                onClick={onExitRoom}
                className="w-full min-h-[44px] rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>Exit Game</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

interface GlobalGameInvitePopupProps {
  invites: GameInvitationRecord[];
  onAccept: (inv: GameInvitationRecord) => Promise<void>;
  onReject: (inv: GameInvitationRecord) => Promise<void>;
}

export const GlobalGameInvitePopup: React.FC<GlobalGameInvitePopupProps> = ({
  invites,
  onAccept,
  onReject,
}) => {
  const [busyId, setBusyId] = useState<string>('');
  if (invites.length === 0) return null;
  const inv = invites[0];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#0E2666] to-[#07143A] border-2 border-amber-400 p-5 text-white shadow-2xl space-y-4 animate-pop">
        <div className="flex items-center gap-3">
          <img
            src={inv.fromAvatar || FALLBACK_AVATAR}
            alt={inv.fromName}
            className="w-14 h-14 rounded-2xl border-2 border-amber-300 bg-slate-800 object-cover shrink-0"
          />
          <div className="min-w-0">
            <p className="text-[11px] font-black uppercase tracking-wider text-amber-300">
              Live Game Invitation
            </p>
            <h3 className="text-base font-black leading-snug">
              Your friend wants to play a game with you!
            </h3>
            <p className="text-xs text-sky-200 mt-0.5 truncate">
              {inv.fromName} ({inv.fromPlayerUid}) · <span className="font-black text-white">{getGameTitle(inv.gameType)}</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={busyId === inv.invId}
            onClick={async () => {
              setBusyId(inv.invId);
              try {
                await onAccept(inv);
              } finally {
                setBusyId('');
              }
            }}
            className="min-h-[46px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm flex items-center justify-center gap-1.5 shadow-lg"
          >
            <Check className="w-4 h-4 stroke-[3]" />
            <span>ACCEPT</span>
          </button>
          <button
            type="button"
            disabled={busyId === inv.invId}
            onClick={async () => {
              setBusyId(inv.invId);
              try {
                await onReject(inv);
              } finally {
                setBusyId('');
              }
            }}
            className="min-h-[46px] rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-black text-sm flex items-center justify-center gap-1.5 shadow-lg"
          >
            <X className="w-4 h-4 stroke-[3]" />
            <span>REJECT</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface PlayWithFriendsModalProps {
  isOpen: boolean;
  preselectedGame?: GameKey | null;
  cloudUserUid?: string;
  friendships: FriendshipRecord[];
  friendStatuses: Record<string, PlayerDirectoryEntry>;
  onClose: () => void;
  onOpenFriendsPage: () => void;
  onInviteFriendToGame: (params: {
    friendUid: string;
    friendName: string;
    friendPlayerUid: string;
    friendAvatar?: string;
    gameType: GameKey;
  }) => Promise<void>;
}

export const PlayWithFriendsModal: React.FC<PlayWithFriendsModalProps> = ({
  isOpen,
  preselectedGame = null,
  cloudUserUid,
  friendships,
  friendStatuses,
  onClose,
  onOpenFriendsPage,
  onInviteFriendToGame,
}) => {
  const [selectedGame, setSelectedGame] = useState<GameKey | null>(preselectedGame);
  const [gameQuery, setGameQuery] = useState('');
  const [sendingTo, setSendingTo] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState('');

  React.useEffect(() => {
    if (isOpen) {
      setSelectedGame(preselectedGame || null);
      setErrorMsg('');
    }
  }, [isOpen, preselectedGame]);

  const multiplayerGames = useMemo(
    () =>
      BASE_GAMES_CATALOG.filter(
        (g) => g.supportsFriends && (!gameQuery.trim() || g.title.toLowerCase().includes(gameQuery.trim().toLowerCase()))
      ),
    [gameQuery]
  );

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md max-h-[88dvh] flex flex-col rounded-3xl bg-slate-900 border border-sky-400/40 text-white shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-400" />
            <h3 className="text-base font-black">Play With Friends</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] rounded-xl bg-white/10 flex items-center justify-center"
            aria-label="Close Play With Friends"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {!cloudUserUid ? (
            <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 text-center space-y-3">
              <p className="text-xs text-slate-300">Sign in to view your online friends and send game invites.</p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFriendsPage();
                }}
                className="min-h-[42px] px-4 rounded-xl bg-sky-500 text-slate-950 font-black text-xs"
              >
                Open Friends &amp; Sign In
              </button>
            </div>
          ) : !selectedGame ? (
            <>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={gameQuery}
                  onChange={(e) => setGameQuery(e.target.value)}
                  placeholder="Search 28 multiplayer games..."
                  className="w-full h-10 rounded-xl bg-slate-950 border border-slate-700 pl-9 pr-3 text-xs text-white outline-none focus:border-sky-400"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                {multiplayerGames.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGame(g.id)}
                    className={`p-3 rounded-2xl bg-gradient-to-b ${g.cardGradient} border ${g.border} text-left active:scale-95 transition-transform`}
                  >
                    <p className="text-xs font-black text-white drop-shadow">{g.title}</p>
                    <p className="text-[10px] text-white/85 mt-0.5">
                      {g.syncMode === 'turn' ? 'Turn Sync' : 'Live Sync'}
                    </p>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between bg-slate-950 rounded-2xl p-3 border border-sky-400/30">
                <div className="flex items-center gap-2">
                  <Gamepad2 className="w-4 h-4 text-amber-400" />
                  <span className="text-xs font-black">{getGameTitle(selectedGame)}</span>
                </div>
                {!preselectedGame && (
                  <button
                    type="button"
                    onClick={() => setSelectedGame(null)}
                    className="text-[11px] font-bold text-sky-400 hover:underline"
                  >
                    Change Game
                  </button>
                )}
              </div>

              {errorMsg && (
                <p className="text-xs font-bold text-rose-300 bg-rose-500/15 border border-rose-500/35 rounded-xl px-3 py-2">
                  {errorMsg}
                </p>
              )}

              {friendships.length === 0 ? (
                <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 text-center space-y-2.5">
                  <p className="text-xs text-slate-300">No friends added yet. Search by username or UID to add friends!</p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenFriendsPage();
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-amber-400 text-slate-950 font-black text-xs"
                  >
                    Add Friends
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {friendships.map((f) => {
                    const isU1Me = f.user1Uid === cloudUserUid;
                    const friendUid = isU1Me ? f.user2Uid : f.user1Uid;
                    const friendPuid = isU1Me ? f.user2PlayerUid : f.user1PlayerUid;
                    const friendName = isU1Me ? f.user2Name : f.user1Name;
                    const dir = friendStatuses[friendPuid];
                    const isOnline = dir?.onlineStatus === 'online';

                    return (
                      <div
                        key={f.pairId}
                        className="rounded-2xl bg-slate-950 border border-slate-800 p-3 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="relative shrink-0">
                            <img
                              src={dir?.avatarUrl || FALLBACK_AVATAR}
                              alt={friendName}
                              className="w-10 h-10 rounded-xl object-cover bg-slate-800"
                            />
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-slate-950 ${
                                isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-black truncate">{dir?.displayName || friendName}</p>
                            <p className="text-[10px] font-mono">
                              <span className="text-slate-400">{friendPuid} · </span>
                              <span className={isOnline ? 'text-emerald-400 font-bold' : 'text-slate-500'}>
                                {isOnline ? 'ONLINE' : 'OFFLINE'}
                              </span>
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={sendingTo === friendUid}
                          onClick={async () => {
                            if (!isOnline) {
                              setErrorMsg(`${dir?.displayName || friendName} is currently offline.`);
                              return;
                            }
                            setErrorMsg('');
                            setSendingTo(friendUid);
                            try {
                              await onInviteFriendToGame({
                                friendUid,
                                friendName: dir?.displayName || friendName,
                                friendPlayerUid: friendPuid,
                                friendAvatar: dir?.avatarUrl,
                                gameType: selectedGame,
                              });
                              onClose();
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : 'Unable to send invite.');
                            } finally {
                              setSendingTo('');
                            }
                          }}
                          className={`min-h-[36px] px-3 rounded-xl font-black text-xs flex items-center gap-1 shrink-0 ${
                            isOnline
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          <Send className="w-3 h-3" />
                          <span>{sendingTo === friendUid ? 'Sending...' : 'Invite'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
