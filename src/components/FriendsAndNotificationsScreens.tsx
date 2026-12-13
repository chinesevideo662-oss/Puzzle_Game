import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  ChevronLeft,
  Copy,
  Edit3,
  Gamepad2,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  FriendRequestRecord,
  FriendshipRecord,
  GameInvitationRecord,
  GameRoomRecord,
  loginPlayerAccount,
  lookupPlayerByUid,
  markNotificationRead,
  PlayerDirectoryEntry,
  PlayerNotificationRecord,
  registerPlayerAccount,
  removeFriendship,
  resetPlayerPassword,
  respondToFriendRequest,
  respondToGameInvite,
  searchPlayersByUidOrName,
  sendFriendRequestByPlayerUid,
  updateMyProfileDetails,
} from '../lib/multiplayerService';
import { GameKey } from '../types/game';
import { BASE_GAMES_CATALOG, getGameTitle } from '../utils/gamesCatalog';

const AVATAR_PRESETS = [
  'https://api.dicebear.com/9.x/bottts-neutral/svg?seed=Ace',
  'https://api.dicebear.com/9.x/bottts-neutral/svg?seed=Nova',
  'https://api.dicebear.com/9.x/bottts-neutral/svg?seed=Blaze',
  'https://api.dicebear.com/9.x/bottts-neutral/svg?seed=Titan',
  'https://api.dicebear.com/9.x/bottts-neutral/svg?seed=Crown',
  'https://api.dicebear.com/9.x/bottts-neutral/svg?seed=Vortex',
];

export const PlayerAuthCard: React.FC<{
  onGoogleSignIn: () => void;
  googleLoading?: boolean;
  googleError?: string;
  title?: string;
}> = ({ onGoogleSignIn, googleLoading = false, googleError = '', title = 'Player Account & Online Friends' }) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(AVATAR_PRESETS[0]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const formatFirebaseAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is disabled in Firebase Console. Please use Google Sign-In or enable Email/Password in Firebase Auth.';
    }
    if (msg.includes('auth/email-already-in-use')) return 'An account with this email already exists.';
    if (msg.includes('auth/weak-password')) return 'Password must be at least 6 characters.';
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) {
      return 'Invalid email or password.';
    }
    if (msg.includes('auth/invalid-email')) return 'Please enter a valid email address.';
    return msg;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      if (mode === 'signup') {
        if (!name.trim()) {
          setErrorMsg('Please enter your player name.');
          setLoading(false);
          return;
        }
        await registerPlayerAccount({ name, email, password, avatarUrl });
        setInfoMsg('Account created! Your unique Player UID has been generated.');
      } else if (mode === 'login') {
        await loginPlayerAccount(email, password);
      } else {
        await resetPlayerPassword(email);
        setInfoMsg('Password reset link sent to your email.');
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-3xl bg-slate-900 border border-sky-500/35 p-5 space-y-4 text-white shadow-2xl">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-black flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-sky-400" />
            <span>{title}</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Sign in with Google to get your permanent Player UID (PGxxxxxx), add friends, and play multiplayer games online.
          </p>
        </div>
      </div>

      <button
        type="button"
        disabled={googleLoading}
        onClick={onGoogleSignIn}
        className="w-full min-h-[48px] rounded-2xl bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-950 font-black text-sm flex items-center justify-center gap-2.5 shadow-lg active:scale-[0.99] transition-transform"
      >
        <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
          <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
          <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
        </svg>
        <span>{googleLoading ? 'Signing in with Google...' : 'Continue with Google'}</span>
      </button>

      {googleError && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 font-semibold">
          {googleError}
        </div>
      )}

      <div className="relative flex items-center py-0.5">
        <div className="flex-1 border-t border-slate-800" />
        <span className="px-3 text-[11px] font-bold text-slate-500 uppercase">Or Email Account</span>
        <div className="flex-1 border-t border-slate-800" />
      </div>

      <div className="grid grid-cols-3 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
        {(['login', 'signup', 'forgot'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              setErrorMsg('');
              setInfoMsg('');
            }}
            className={`py-2 rounded-lg text-xs font-extrabold capitalize transition-colors ${
              mode === m ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            {m === 'signup' ? 'Sign Up' : m === 'forgot' ? 'Forgot Pass' : 'Login'}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 font-semibold">
          {errorMsg}
        </div>
      )}
      {infoMsg && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200 font-semibold">
          {infoMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        {mode === 'signup' && (
          <>
            <div>
              <label className="text-[11px] font-bold text-slate-300">Player Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. AceStriker"
                maxLength={32}
                className="mt-1 w-full h-11 rounded-xl bg-slate-950 border border-slate-700 px-3 text-sm text-white focus:border-sky-400 outline-none"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1.5">Choose Avatar</label>
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {AVATAR_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAvatarUrl(preset)}
                    className={`w-11 h-11 rounded-xl overflow-hidden border-2 shrink-0 bg-slate-800 ${
                      avatarUrl === preset ? 'border-amber-400 scale-105' : 'border-slate-700 opacity-70'
                    }`}
                  >
                    <img src={preset} alt="Avatar preset" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        <div>
          <label className="text-[11px] font-bold text-slate-300">Email Address</label>
          <div className="relative mt-1">
            <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-3.5" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="player@example.com"
              className="w-full h-11 rounded-xl bg-slate-950 border border-slate-700 pl-9 pr-3 text-sm text-white focus:border-sky-400 outline-none"
            />
          </div>
        </div>

        {mode !== 'forgot' && (
          <div>
            <label className="text-[11px] font-bold text-slate-300">Password</label>
            <div className="relative mt-1">
              <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-3.5" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full h-11 rounded-xl bg-slate-950 border border-slate-700 pl-9 pr-3 text-sm text-white focus:border-sky-400 outline-none"
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-sky-400 to-blue-600 hover:brightness-110 disabled:opacity-50 text-slate-950 font-black text-sm flex items-center justify-center gap-2"
        >
          <LogIn className="w-4 h-4" />
          <span>
            {loading
              ? 'Please wait...'
              : mode === 'signup'
                ? 'Create Account & Generate UID'
                : mode === 'forgot'
                  ? 'Send Reset Link'
                  : 'Sign In'}
          </span>
        </button>
      </form>
    </div>
  );
};

interface FriendsScreenProps {
  cloudUser: User | null;
  playerIdentity: PlayerDirectoryEntry | null;
  friendships: FriendshipRecord[];
  incomingRequests: FriendRequestRecord[];
  outgoingRequests: FriendRequestRecord[];
  activeRooms: GameRoomRecord[];
  googleLoading?: boolean;
  googleError?: string;
  identityLoading?: boolean;
  onRetryIdentity?: () => void;
  onBack: () => void;
  onGoogleSignIn: () => void;
  onInviteFriendToGame: (
    friendUid: string,
    friendName: string,
    gameType: GameKey,
    friendPlayerUid?: string,
    friendAvatar?: string
  ) => Promise<void>;
  onRejoinRoom: (room: GameRoomRecord) => void;
}

export const FriendsScreen: React.FC<FriendsScreenProps> = ({
  cloudUser,
  playerIdentity,
  friendships,
  incomingRequests,
  outgoingRequests,
  activeRooms,
  googleLoading = false,
  googleError = '',
  identityLoading = false,
  onRetryIdentity,
  onBack,
  onGoogleSignIn,
  onInviteFriendToGame,
  onRejoinRoom,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlayerDirectoryEntry[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [invitePickerFriend, setInvitePickerFriend] = useState<{
    uid: string;
    name: string;
    playerUid: string;
    avatar?: string;
    isOnline: boolean;
  } | null>(null);
  const [inviteGameFilter, setInviteGameFilter] = useState('');
  const [friendStatuses, setFriendStatuses] = useState<Record<string, PlayerDirectoryEntry>>({});

  useEffect(() => {
    let active = true;
    if (!cloudUser || friendships.length === 0) return;
    const loadFriendProfiles = async () => {
      const updates: Record<string, PlayerDirectoryEntry> = {};
      await Promise.all(
        friendships.map(async (f) => {
          const isU1Me = f.user1Uid === cloudUser.uid;
          const fPuid = isU1Me ? f.user2PlayerUid : f.user1PlayerUid;
          const entry = await lookupPlayerByUid(fPuid);
          if (entry) updates[fPuid] = entry;
        })
      );
      if (active) setFriendStatuses(updates);
    };
    loadFriendProfiles();
    return () => {
      active = false;
    };
  }, [cloudUser, friendships]);

  const handleCopyUid = () => {
    if (!playerIdentity) return;
    navigator.clipboard?.writeText(playerIdentity.playerUid).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleSearchPlayers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerIdentity) return;
    setBusy(true);
    setFeedback(null);
    setSearchResults([]);
    try {
      const found = await searchPlayersByUidOrName(searchQuery, playerIdentity.uid);
      if (found.length === 0) {
        setFeedback({ type: 'err', text: 'No matching players found. Search by Username or Player UID (e.g. PG482951).' });
      } else {
        setSearchResults(found);
      }
    } catch {
      setFeedback({ type: 'err', text: 'Unable to search players right now.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSendRequestTo = async (target: PlayerDirectoryEntry) => {
    if (!playerIdentity) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await sendFriendRequestByPlayerUid(playerIdentity, target.playerUid);
      if (res.ok) {
        setFeedback({ type: 'ok', text: `Friend request sent to ${res.target.displayName} (${res.target.playerUid})!` });
        setSearchQuery('');
        setSearchResults([]);
      } else {
        setFeedback({ type: 'err', text: res.error });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-full flex flex-col bg-gradient-to-b from-[#0C1D4D] via-[#07143A] to-[#040B22] text-white">
      <header className="sticky top-0 z-30 bg-[#081642]/95 backdrop-blur-md border-b border-sky-400/25 px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] min-w-[40px] -ml-1 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
            aria-label="Back"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h1 className="text-base font-black flex items-center gap-2">
            <Users className="w-5 h-5 text-sky-400" />
            <span>Friends &amp; Online Match</span>
          </h1>
        </div>
        {playerIdentity && (
          <button
            type="button"
            onClick={handleCopyUid}
            className="px-3 py-1.5 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-mono font-black flex items-center gap-1.5"
          >
            <span>{playerIdentity.playerUid}</span>
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        )}
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-5 space-y-5">
        {!cloudUser ? (
          <PlayerAuthCard
            onGoogleSignIn={onGoogleSignIn}
            googleLoading={googleLoading}
            googleError={googleError}
          />
        ) : !playerIdentity ? (
          <div className="rounded-3xl bg-slate-900 border border-sky-500/35 p-6 text-center space-y-3 shadow-2xl">
            <p className="text-base font-black text-white">
              {identityLoading ? 'Connecting your Google Account...' : 'Could not load your Player UID'}
            </p>
            <p className="text-xs text-slate-300">
              {cloudUser.email || cloudUser.displayName || 'Google Account'} signed in. Setting up your Friends &amp; PG Player ID.
            </p>
            {!identityLoading && onRetryIdentity && (
              <button
                type="button"
                onClick={onRetryIdentity}
                className="min-h-[42px] px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs"
              >
                Retry Profile Sync
              </button>
            )}
          </div>
        ) : (
          <>
            {/* My UID Share Banner */}
            <section className="rounded-3xl bg-gradient-to-r from-blue-600/30 to-indigo-700/30 border border-sky-400/35 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-sky-300">Your Permanent Player UID</p>
                <p className="text-2xl font-black font-mono tracking-wider text-amber-300 mt-0.5">
                  {playerIdentity.playerUid}
                </p>
                <p className="text-xs text-sky-100/75">Share this UID with friends so they can add and invite you.</p>
              </div>
              <button
                type="button"
                onClick={handleCopyUid}
                className="min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-1.5"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied UID!' : 'Copy My UID'}</span>
              </button>
            </section>

            {/* Rejoin Active Online Rooms */}
            {activeRooms.length > 0 && (
              <section className="rounded-3xl bg-emerald-500/15 border border-emerald-400/40 p-4 space-y-2.5">
                <h2 className="text-sm font-black text-emerald-300 flex items-center gap-2">
                  <Gamepad2 className="w-4 h-4" />
                  <span>Active Online Matches ({activeRooms.length})</span>
                </h2>
                {activeRooms.map((rm) => (
                  <div
                    key={rm.roomId}
                    className="rounded-2xl bg-slate-950/75 border border-emerald-400/30 p-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-black uppercase text-white">
                        {rm.gameType} · {rm.player1Name} vs {rm.player2Name}
                      </p>
                      <p className="text-[11px] text-emerald-200/80">
                        {rm.status === 'waiting' ? 'Waiting for friend to join...' : `Turn #${rm.turnNumber} · Live Match`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRejoinRoom(rm)}
                      className="min-h-[38px] px-4 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs shrink-0"
                    >
                      Join Room
                    </button>
                  </div>
                ))}
              </section>
            )}

            {/* Add Friend by Username OR Player UID */}
            <section className="rounded-3xl bg-slate-900/90 border border-white/15 p-4 space-y-3">
              <h2 className="text-sm font-black flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-sky-400" />
                <span>Find &amp; Add Friend (Username or UID)</span>
              </h2>
              <form onSubmit={handleSearchPlayers} className="flex gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Username or Player UID (e.g. PG482951)"
                  maxLength={32}
                  className="flex-1 h-11 rounded-xl bg-slate-950 border border-slate-700 px-3 text-sm text-white focus:border-sky-400 outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !searchQuery.trim()}
                  className="min-h-[44px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-slate-950 font-black text-xs shrink-0"
                >
                  Search
                </button>
              </form>

              {feedback && (
                <p
                  className={`text-xs font-bold px-3 py-2 rounded-xl border ${
                    feedback.type === 'ok'
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                      : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                  }`}
                >
                  {feedback.text}
                </p>
              )}

              {searchResults.length > 0 && (
                <div className="space-y-2">
                  {searchResults.map((entry) => (
                    <div
                      key={entry.playerUid}
                      className="rounded-2xl bg-slate-950 border border-sky-400/35 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={entry.avatarUrl || AVATAR_PRESETS[0]}
                          alt={entry.displayName}
                          className="w-10 h-10 rounded-xl bg-slate-800 object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-black truncate">{entry.displayName}</p>
                          <p className="text-[11px] font-mono flex items-center gap-1.5">
                            <span className="text-amber-300">{entry.playerUid}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                                entry.onlineStatus === 'online'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {entry.onlineStatus === 'online' ? 'ONLINE' : 'OFFLINE'}
                            </span>
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSendRequestTo(entry)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Add Friend</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Incoming Friend Requests */}
            <section className="rounded-3xl bg-slate-900/90 border border-white/15 p-4 space-y-3">
              <h2 className="text-sm font-black flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-amber-300" />
                  <span>Incoming Friend Requests</span>
                </span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 font-black">
                  {incomingRequests.length}
                </span>
              </h2>
              {incomingRequests.length === 0 ? (
                <p className="text-xs text-slate-400">No pending incoming friend requests.</p>
              ) : (
                <div className="space-y-2">
                  {incomingRequests.map((req) => (
                    <div
                      key={req.reqId}
                      className="rounded-2xl bg-slate-950 border border-slate-800 p-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-black">{req.fromName}</p>
                        <p className="text-[11px] font-mono text-sky-300">{req.fromPlayerUid}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => respondToFriendRequest(req, true, playerIdentity)}
                          className="min-h-[36px] px-3 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => respondToFriendRequest(req, false, playerIdentity)}
                          className="min-h-[36px] px-3 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/35 font-bold text-xs"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {outgoingRequests.length > 0 && (
                <p className="text-[11px] text-slate-400 pt-1">
                  Sent pending requests: {outgoingRequests.map((r) => `${r.toName} (${r.toPlayerUid})`).join(', ')}
                </p>
              )}
            </section>

            {/* Friends List */}
            <section className="rounded-3xl bg-slate-900/90 border border-white/15 p-4 space-y-3">
              <h2 className="text-sm font-black flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-400" />
                  <span>My Friends ({friendships.length})</span>
                </span>
              </h2>
              {friendships.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Add friends by Player UID above to invite them to Snooker or Carrom online matches!
                </p>
              ) : (
                <div className="space-y-2.5">
                  {friendships.map((f) => {
                    const isU1Me = f.user1Uid === cloudUser.uid;
                    const friendUid = isU1Me ? f.user2Uid : f.user1Uid;
                    const friendPuid = isU1Me ? f.user2PlayerUid : f.user1PlayerUid;
                    const friendName = isU1Me ? f.user2Name : f.user1Name;
                    const dir = friendStatuses[friendPuid];
                    const isOnline = dir?.onlineStatus === 'online';

                    return (
                      <div
                        key={f.pairId}
                        className="rounded-2xl bg-slate-950 border border-slate-800 p-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative shrink-0">
                            <img
                              src={dir?.avatarUrl || AVATAR_PRESETS[1]}
                              alt={friendName}
                              className="w-10 h-10 rounded-xl bg-slate-800 object-cover"
                            />
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-slate-950 ${
                                isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-black truncate">{dir?.displayName || friendName}</p>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                                  isOnline ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
                                }`}
                              >
                                {isOnline ? 'ONLINE' : 'OFFLINE'}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono text-slate-400">{friendPuid}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (!isOnline) {
                                setFeedback({
                                  type: 'err',
                                  text: `${dir?.displayName || friendName} is currently offline. Only online friends can join a live match.`,
                                });
                                return;
                              }
                              setInviteGameFilter('');
                              setInvitePickerFriend({
                                uid: friendUid,
                                name: dir?.displayName || friendName,
                                playerUid: friendPuid,
                                avatar: dir?.avatarUrl,
                                isOnline,
                              });
                            }}
                            className={`min-h-[36px] px-3 rounded-xl font-black text-xs ${
                              isOnline
                                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            Invite
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFriendship(f.pairId)}
                            className="min-h-[36px] min-w-[36px] rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 flex items-center justify-center"
                            aria-label={`Remove ${friendName}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Invite Friend Game Selector Modal (All 28 Multiplayer Games) */}
      {invitePickerFriend && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[85dvh] flex flex-col rounded-3xl bg-slate-900 border border-sky-400/40 p-5 space-y-3">
            <div className="flex items-center justify-between shrink-0">
              <h3 className="text-base font-black">Invite {invitePickerFriend.name}</h3>
              <button
                type="button"
                onClick={() => setInvitePickerFriend(null)}
                className="min-h-[34px] min-w-[34px] rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={inviteGameFilter}
              onChange={(e) => setInviteGameFilter(e.target.value)}
              placeholder="Filter 28 multiplayer games..."
              className="w-full h-10 rounded-xl bg-slate-950 border border-slate-700 px-3 text-xs text-white outline-none focus:border-sky-400 shrink-0"
            />
            <div className="grid grid-cols-2 gap-2.5 overflow-y-auto pr-1">
              {BASE_GAMES_CATALOG.filter(
                (g) =>
                  g.supportsFriends &&
                  (!inviteGameFilter.trim() ||
                    g.title.toLowerCase().includes(inviteGameFilter.trim().toLowerCase()))
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={async () => {
                    const target = invitePickerFriend;
                    setInvitePickerFriend(null);
                    try {
                      await onInviteFriendToGame(target.uid, target.name, g.id, target.playerUid, target.avatar);
                    } catch (err) {
                      setFeedback({
                        type: 'err',
                        text: err instanceof Error ? err.message : 'Unable to send invite.',
                      });
                    }
                  }}
                  className={`p-3 rounded-2xl bg-gradient-to-b ${g.cardGradient} border ${g.border} text-left active:scale-95`}
                >
                  <p className="text-xs font-black text-white drop-shadow">{g.title}</p>
                  <p className="text-[10px] text-white/85">{g.syncMode === 'turn' ? 'Turn Sync' : 'Live Sync'}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface NotificationsScreenProps {
  cloudUser: User | null;
  playerIdentity: PlayerDirectoryEntry | null;
  notifications: PlayerNotificationRecord[];
  incomingRequests: FriendRequestRecord[];
  incomingGameInvites: GameInvitationRecord[];
  googleLoading?: boolean;
  googleError?: string;
  onBack: () => void;
  onGoogleSignIn: () => void;
  onAcceptGameInvite: (inv: GameInvitationRecord) => Promise<void>;
}

export const NotificationsScreen: React.FC<NotificationsScreenProps> = ({
  cloudUser,
  playerIdentity,
  notifications,
  incomingRequests,
  incomingGameInvites,
  googleLoading = false,
  googleError = '',
  onBack,
  onGoogleSignIn,
  onAcceptGameInvite,
}) => {
  return (
    <div className="min-h-full flex flex-col bg-gradient-to-b from-[#0C1D4D] via-[#07143A] to-[#040B22] text-white">
      <header className="sticky top-0 z-30 bg-[#081642]/95 backdrop-blur-md border-b border-sky-400/25 px-4 h-14 flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] min-w-[40px] -ml-1 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
          aria-label="Back"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h1 className="text-base font-black flex items-center gap-2">
          <Bell className="w-5 h-5 text-amber-300" />
          <span>Notifications &amp; Invites</span>
        </h1>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-5 space-y-5">
        {!cloudUser || !playerIdentity ? (
          <PlayerAuthCard
            onGoogleSignIn={onGoogleSignIn}
            googleLoading={googleLoading}
            googleError={googleError}
            title="Sign In for Live Notifications"
          />
        ) : (
          <>
            {/* Live Game Invitations */}
            <section className="rounded-3xl bg-slate-900/90 border border-amber-400/35 p-4 space-y-3">
              <h2 className="text-sm font-black text-amber-300 flex items-center gap-2">
                <Gamepad2 className="w-4 h-4" />
                <span>Game Invitations ({incomingGameInvites.length})</span>
              </h2>
              {incomingGameInvites.length === 0 ? (
                <p className="text-xs text-slate-400">No active match invitations right now.</p>
              ) : (
                <div className="space-y-2.5">
                  {incomingGameInvites.map((inv) => (
                    <div
                      key={inv.invId}
                      className="rounded-2xl bg-slate-950 border border-amber-400/40 p-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-black">
                          {inv.fromName} invited you to {getGameTitle(inv.gameType)}
                        </p>
                        <p className="text-[11px] font-mono text-sky-300">UID: {inv.fromPlayerUid}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onAcceptGameInvite(inv)}
                          className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs"
                        >
                          Accept &amp; Play
                        </button>
                        <button
                          type="button"
                          onClick={() => respondToGameInvite(inv, false)}
                          className="min-h-[38px] px-3 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/35 font-bold text-xs"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Pending Friend Requests */}
            {incomingRequests.length > 0 && (
              <section className="rounded-3xl bg-slate-900/90 border border-sky-400/35 p-4 space-y-3">
                <h2 className="text-sm font-black text-sky-300">Friend Requests ({incomingRequests.length})</h2>
                {incomingRequests.map((req) => (
                  <div
                    key={req.reqId}
                    className="rounded-2xl bg-slate-950 border border-slate-800 p-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-black">{req.fromName}</p>
                      <p className="text-[11px] font-mono text-amber-300">{req.fromPlayerUid}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => respondToFriendRequest(req, true, playerIdentity)}
                        className="min-h-[36px] px-3 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => respondToFriendRequest(req, false, playerIdentity)}
                        className="min-h-[36px] px-3 rounded-xl bg-rose-500/20 text-rose-300 font-bold text-xs"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}

            {/* Activity Feed */}
            <section className="rounded-3xl bg-slate-900/90 border border-white/15 p-4 space-y-2.5">
              <h2 className="text-sm font-black">Recent Alerts</h2>
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-400">You are all caught up!</p>
              ) : (
                <div className="space-y-2">
                  {notifications.map((n) => (
                    <button
                      key={n.notifId}
                      type="button"
                      onClick={() => !n.read && markNotificationRead(n.notifId)}
                      className={`w-full text-left rounded-2xl p-3 border transition-colors flex items-start justify-between gap-3 ${
                        n.read
                          ? 'bg-slate-950/60 border-slate-800 text-slate-300'
                          : 'bg-sky-500/15 border-sky-400/40 text-white'
                      }`}
                    >
                      <div>
                        <p className="text-xs font-black">{n.title}</p>
                        <p className="text-xs opacity-80 mt-0.5">{n.body}</p>
                      </div>
                      {!n.read && <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0 mt-1" />}
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
};

export const EditProfileModal: React.FC<{
  cloudUser: User;
  playerIdentity: PlayerDirectoryEntry;
  onClose: () => void;
  onSaved: (name: string, avatarUrl: string) => void;
}> = ({ cloudUser, playerIdentity, onClose, onSaved }) => {
  const [name, setName] = useState(playerIdentity.displayName);
  const [avatarUrl, setAvatarUrl] = useState(playerIdentity.avatarUrl || AVATAR_PRESETS[0]);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateMyProfileDetails(cloudUser, playerIdentity.playerUid, { displayName: name, avatarUrl });
      onSaved(name.trim() || 'Player', avatarUrl);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-sm rounded-3xl bg-slate-900 border border-sky-400/40 p-5 space-y-4 text-white"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-black flex items-center gap-2">
            <Edit3 className="w-4 h-4 text-sky-400" />
            <span>Edit Player Profile</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] rounded-xl bg-white/10 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div>
          <label className="text-[11px] font-bold text-slate-300">Username</label>
          <input
            type="text"
            required
            maxLength={32}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full h-11 rounded-xl bg-slate-950 border border-slate-700 px-3 text-sm text-white outline-none focus:border-sky-400"
          />
        </div>

        <div>
          <label className="text-[11px] font-bold text-slate-300 block mb-1.5">Avatar</label>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {AVATAR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAvatarUrl(preset)}
                className={`w-11 h-11 rounded-xl overflow-hidden border-2 shrink-0 bg-slate-800 ${
                  avatarUrl === preset ? 'border-amber-400 scale-105' : 'border-slate-700 opacity-70'
                }`}
              >
                <img src={preset} alt="Avatar choice" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
          <input
            type="url"
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            placeholder="Or paste custom avatar image URL"
            className="mt-2 w-full h-10 rounded-xl bg-slate-950 border border-slate-700 px-3 text-xs text-slate-200 outline-none focus:border-sky-400"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Changes'}</span>
        </button>
      </form>
    </div>
  );
};

export { Settings, LogOut };
