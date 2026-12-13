import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coins,
  FileText,
  Gamepad2,
  Gift,
  Home,
  Play,
  Plus,
  Settings,
  Shield,
  Sparkles,
  Star,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AppScreen, GameKey, PlayerProgress } from '../types/game';
import { computeCompletedLevelsCount, computeTotalScore, computeTotalStars } from '../utils/storage';
import { BASE_GAMES_CATALOG } from '../utils/gamesCatalog';
import { NativeAdCard } from './NativeAdCard';

interface HomeScreenProps {
  progress: PlayerProgress;
  pendingFriendRequestsCount?: number;
  unreadNotificationsCount?: number;
  playerUidBadge?: string;
  serverNowMs?: number;
  detectedCountry?: string;
  onNavigate: (screen: AppScreen) => void;
  onOpenPlayWithFriends?: () => void;
  onToggleSound: () => void;
  onClaimDailyLogin: () => void;
  onClaimChallenge: (challengeId: string) => void;
}

type DockTab = 'home' | 'games' | 'stats' | 'achievements';
type CategoryFilter = 'all' | '1p' | '2p' | 'online';

interface GameTileSpec {
  id: GameKey;
  title: string;
  tag: string;
  screen: AppScreen;
  cardGradient: string;
  border: string;
  supports1P: boolean;
  supports2P: boolean;
  supportsOnline: boolean;
  supportsFriends: boolean;
}

const ACHIEVEMENT_BADGES = [
  { id: 'first_win', title: 'First Victory', desc: 'Complete your first puzzle match' },
  { id: 'arrow_10', title: 'Arrow Master', desc: 'Clear 10 Arrow Puzzle levels' },
  { id: 'blocky_500', title: 'Block Blaster', desc: 'Score 500+ in Block Puzzle' },
  { id: 'chess_win', title: 'Grand Tactician', desc: 'Win a Chess Pro match' },
  { id: 'panda_stage5', title: 'Bubble Pop Hero', desc: 'Reach Stage 5 in Bubble Shooter' },
  { id: 'match3_5', title: 'Gem Collector', desc: 'Clear Stage 5 in Match 3' },
  { id: 'memory_5', title: 'Sharp Mind', desc: 'Clear Stage 5 in Memory Match' },
];

const PAGE_SIZE = 10;

// Custom glossy arcade tile SVG artwork for all 40 mini-games
const TileArtwork: React.FC<{ id: GameKey }> = ({ id }) => {
  switch (id) {
    case 'tictactoe':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="10" y="10" width="28" height="28" rx="7" fill="#FFFFFF" />
          <circle cx="24" cy="24" r="8" fill="none" stroke="#EF4444" strokeWidth="4.5" />
          <rect x="42" y="10" width="28" height="28" rx="7" fill="#FFFFFF" />
          <path d="M50 18 L62 30 M62 18 L50 30" stroke="#2563EB" strokeWidth="4.5" strokeLinecap="round" />
          <rect x="10" y="42" width="28" height="28" rx="7" fill="#FFFFFF" />
          <path d="M18 50 L30 62 M30 50 L18 62" stroke="#2563EB" strokeWidth="4.5" strokeLinecap="round" />
          <rect x="42" y="42" width="28" height="28" rx="7" fill="#FFFFFF" />
          <circle cx="56" cy="56" r="8" fill="none" stroke="#EF4444" strokeWidth="4.5" />
        </svg>
      );
    case 'arrow':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <path d="M12 31 H44 V17 L70 40 L44 63 V49 H12 Z" fill="#FFFFFF" stroke="#166534" strokeWidth="3" strokeLinejoin="round" />
        </svg>
      );
    case 'panda':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <circle cx="22" cy="30" r="14" fill="#EF4444" />
          <circle cx="43" cy="24" r="15" fill="#38BDF8" />
          <circle cx="58" cy="44" r="14" fill="#FACC15" />
          <circle cx="23" cy="53" r="14" fill="#FB923C" />
          <circle cx="44" cy="57" r="13" fill="#22C55E" />
        </svg>
      );
    case 'match3':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <polygon points="24,10 38,34 10,34" fill="#EF4444" stroke="#FCA5A5" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M56 10 C67 21 71 29 66 36 C61 41 49 41 44 35 C41 28 46 19 56 10 Z" fill="#3B82F6" stroke="#93C5FD" strokeWidth="2.5" />
          <rect x="10" y="43" width="27" height="27" rx="8" fill="#22C55E" stroke="#86EFAC" strokeWidth="2.5" />
          <polygon points="56,42 70,56 56,70 42,56" fill="#A855F7" stroke="#E9D5FF" strokeWidth="2.5" strokeLinejoin="round" />
        </svg>
      );
    case 'sliding':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="8" y="8" width="64" height="64" rx="10" fill="#1E293B" stroke="#FFFFFF" strokeWidth="3" />
          <rect x="11" y="11" width="58" height="58" rx="7" fill="#38BDF8" />
          <polygon points="11,56 32,27 52,56" fill="#1D4ED8" />
          <polygon points="34,56 53,24 69,56" fill="#1E40AF" />
          <rect x="50" y="50" width="19" height="19" fill="#0F172A" />
        </svg>
      );
    case 'jigsaw':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <path d="M12 24 H24 C24 17 33 17 33 24 H43 V35 C50 35 50 45 43 45 V57 H12 Z" fill="#2563EB" stroke="#93C5FD" strokeWidth="2.5" />
          <path d="M42 26 H68 V58 H55 C55 65 46 65 46 58 H42 V46 C49 46 49 35 42 35 Z" fill="#22C55E" stroke="#86EFAC" strokeWidth="2.5" />
        </svg>
      );
    case 'memory':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <g transform="rotate(-9 27 40)">
            <rect x="10" y="14" width="32" height="46" rx="7" fill="#3B82F6" stroke="#FFFFFF" strokeWidth="3.5" />
            <polygon points="26,25 29,33 37,33 31,38 33,46 26,41 19,46 21,38 15,33 23,33" fill="#FACC15" />
          </g>
          <g transform="rotate(9 53 40)">
            <rect x="38" y="16" width="32" height="46" rx="7" fill="#2563EB" stroke="#FFFFFF" strokeWidth="3.5" />
            <polygon points="54,27 57,35 65,35 59,40 61,48 54,43 47,48 49,40 43,35 51,35" fill="#FACC15" />
          </g>
        </svg>
      );
    case 'blocky':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="31" y="10" width="16" height="16" rx="3" fill="#FACC15" stroke="#FEF08A" strokeWidth="2" />
          <rect x="31" y="27" width="16" height="16" rx="3" fill="#F59E0B" stroke="#FDE68A" strokeWidth="2" />
          <rect x="14" y="44" width="16" height="16" rx="3" fill="#38BDF8" stroke="#BAE6FD" strokeWidth="2" />
          <rect x="31" y="44" width="16" height="16" rx="3" fill="#22C55E" stroke="#86EFAC" strokeWidth="2" />
          <rect x="48" y="44" width="16" height="16" rx="3" fill="#4ADE80" stroke="#BBF7D0" strokeWidth="2" />
        </svg>
      );
    case 'watersort':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="17" y="16" width="16" height="48" rx="8" fill="#0F172A" stroke="#E2E8F0" strokeWidth="2.5" />
          <rect x="19" y="46" width="12" height="16" rx="5" fill="#EF4444" />
          <rect x="19" y="30" width="12" height="15" fill="#38BDF8" />
          <rect x="47" y="16" width="16" height="48" rx="8" fill="#0F172A" stroke="#E2E8F0" strokeWidth="2.5" />
          <rect x="49" y="46" width="12" height="16" rx="5" fill="#22C55E" />
          <rect x="49" y="30" width="12" height="15" fill="#FACC15" />
        </svg>
      );
    case 'freekey':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="12" y="16" width="56" height="48" rx="10" fill="#451A03" stroke="#FDE68A" strokeWidth="2.5" />
          <rect x="18" y="23" width="14" height="32" rx="4" fill="#F97316" />
          <circle cx="34" cy="46" r="8" fill="#FACC15" stroke="#FEF08A" strokeWidth="2" />
          <rect x="41" y="43" width="19" height="6" rx="2" fill="#FACC15" />
        </svg>
      );
    case 'chess':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="10" y="10" width="60" height="60" rx="10" fill="#1E293B" stroke="#FDE68A" strokeWidth="2.5" />
          <path d="M26 58 H54 L50 48 H30 Z" fill="#FBBF24" stroke="#FFFFFF" strokeWidth="2" />
          <path d="M31 48 L34 30 L27 24 L34 19 L40 25 L46 19 L53 24 L46 30 L49 48 Z" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
        </svg>
      );
    case 'snooker':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="12" y="10" width="56" height="60" rx="9" fill="#065F46" stroke="#D97706" strokeWidth="4" />
          <circle cx="40" cy="24" r="6" fill="#EF4444" />
          <circle cx="33" cy="34" r="6" fill="#EF4444" />
          <circle cx="47" cy="34" r="6" fill="#EF4444" />
          <circle cx="40" cy="54" r="6.5" fill="#FFFFFF" />
          <line x1="25" y1="68" x2="36" y2="57" stroke="#FDE68A" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );
    case 'carrom':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="10" y="10" width="60" height="60" rx="10" fill="#78350F" stroke="#FDE68A" strokeWidth="2.5" />
          <rect x="15" y="15" width="50" height="50" rx="5" fill="#FEF3C7" />
          <circle cx="40" cy="40" r="12" fill="none" stroke="#DC2626" strokeWidth="1.8" />
          <circle cx="40" cy="40" r="5" fill="#E11D48" />
          <circle cx="40" cy="55" r="5.5" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.5" />
        </svg>
      );
    case 'slingpuck':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="10" y="10" width="60" height="60" rx="10" fill="#B45309" stroke="#FDE68A" strokeWidth="3" />
          <rect x="15" y="15" width="50" height="50" rx="6" fill="#FCD34D" />
          <circle cx="28" cy="26" r="7" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="52" cy="54" r="7" fill="#2563EB" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );
    case 'cornhole':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="20" y="10" width="40" height="58" rx="8" fill="#D97706" stroke="#FEF3C7" strokeWidth="3" />
          <circle cx="40" cy="27" r="9" fill="#1E293B" stroke="#FDE68A" strokeWidth="2" />
          <rect x="27" y="45" width="14" height="14" rx="4" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );
    case 'dotsboxes':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="18" y="18" width="22" height="22" fill="#3B82F6" opacity="0.6" />
          <rect x="40" y="40" width="22" height="22" fill="#EF4444" opacity="0.6" />
          <line x1="18" y1="18" x2="62" y2="18" stroke="#60A5FA" strokeWidth="4" />
          <line x1="18" y1="18" x2="18" y2="62" stroke="#60A5FA" strokeWidth="4" />
          {[18, 40, 62].map((x) => [18, 40, 62].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="4" fill="#FFFFFF" />))}
        </svg>
      );
    case 'tennis':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="12" y="12" width="56" height="56" rx="10" fill="#15803D" stroke="#FFFFFF" strokeWidth="3" />
          <line x1="12" y1="40" x2="68" y2="40" stroke="#FFFFFF" strokeWidth="3" strokeDasharray="4 3" />
          <circle cx="52" cy="27" r="7" fill="#D9F99D" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );
    case 'airhockey':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="14" y="10" width="52" height="60" rx="10" fill="#F8FAFC" stroke="#38BDF8" strokeWidth="3" />
          <line x1="14" y1="40" x2="66" y2="40" stroke="#F43F5E" strokeWidth="2.5" />
          <circle cx="40" cy="24" r="8" fill="#2563EB" />
          <circle cx="40" cy="56" r="8" fill="#EF4444" />
        </svg>
      );
    case 'fruitmerge':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <circle cx="46" cy="47" r="19" fill="#16A34A" stroke="#BBF7D0" strokeWidth="2.5" />
          <circle cx="46" cy="47" r="12" fill="#EF4444" />
          <circle cx="24" cy="34" r="11" fill="#FB923C" stroke="#FED7AA" strokeWidth="2" />
        </svg>
      );
    case 'slotcars':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="10" y="14" width="60" height="52" rx="14" fill="#334155" stroke="#CBD5E1" strokeWidth="3" />
          <rect x="20" y="25" width="18" height="10" rx="4" fill="#EF4444" stroke="#FFFFFF" strokeWidth="1.8" />
          <rect x="42" y="45" width="18" height="10" rx="4" fill="#3B82F6" stroke="#FFFFFF" strokeWidth="1.8" />
        </svg>
      );
    case 'basketball':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="18" y="12" width="44" height="24" rx="5" fill="#F8FAFC" stroke="#0F172A" strokeWidth="2.5" />
          <circle cx="40" cy="48" r="16" fill="#F97316" stroke="#7C2D12" strokeWidth="2.5" />
          <path d="M24 48 H56 M40 32 V64" stroke="#431407" strokeWidth="2" />
        </svg>
      );
    case 'snakes':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <path d="M16 54 H44 V34 H62" fill="none" stroke="#22C55E" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="62" cy="34" r="7" fill="#4ADE80" />
          <circle cx="26" cy="24" r="6" fill="#EF4444" />
        </svg>
      );
    case 'pinball':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="14" y="10" width="52" height="60" rx="12" fill="#1E1B4B" stroke="#38BDF8" strokeWidth="3" />
          <circle cx="30" cy="30" r="8" fill="#F43F5E" />
          <circle cx="50" cy="30" r="8" fill="#FACC15" />
          <circle cx="40" cy="46" r="5" fill="#FFFFFF" />
          <line x1="22" y1="60" x2="36" y2="65" stroke="#38BDF8" strokeWidth="5" strokeLinecap="round" />
          <line x1="58" y1="60" x2="44" y2="65" stroke="#38BDF8" strokeWidth="5" strokeLinecap="round" />
        </svg>
      );
    case 'racingcars':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="26" y="14" width="28" height="52" rx="9" fill="#EF4444" stroke="#FFFFFF" strokeWidth="3" />
          <rect x="32" y="26" width="16" height="14" rx="4" fill="#0F172A" />
        </svg>
      );
    case 'tanks':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="18" y="28" width="44" height="32" rx="6" fill="#22C55E" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="40" cy="44" r="10" fill="#14532D" />
          <rect x="37" y="14" width="6" height="20" rx="3" fill="#BBF7D0" />
        </svg>
      );
    case 'fourinarow':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="12" y="16" width="56" height="48" rx="8" fill="#2563EB" stroke="#93C5FD" strokeWidth="2.5" />
          <circle cx="26" cy="32" r="7" fill="#EF4444" />
          <circle cx="40" cy="32" r="7" fill="#FACC15" />
          <circle cx="54" cy="32" r="7" fill="#EF4444" />
          <circle cx="26" cy="50" r="7" fill="#FACC15" />
          <circle cx="40" cy="50" r="7" fill="#EF4444" />
          <circle cx="54" cy="50" r="7" fill="#FACC15" />
        </svg>
      );
    case 'trafficjam':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="12" y="12" width="56" height="56" rx="10" fill="#1E293B" stroke="#94A3B8" strokeWidth="2.5" />
          <rect x="16" y="34" width="28" height="14" rx="5" fill="#EF4444" stroke="#FDE68A" strokeWidth="2" />
          <rect x="48" y="18" width="14" height="34" rx="5" fill="#38BDF8" />
        </svg>
      );
    case 'handslap':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <circle cx="40" cy="40" r="24" fill="#F43F5E" stroke="#FFFFFF" strokeWidth="3" />
          <path d="M30 48 V28 M37 46 V22 M44 46 V24 M51 48 V30" stroke="#FFFFFF" strokeWidth="4.5" strokeLinecap="round" />
        </svg>
      );
    case 'pool':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <circle cx="40" cy="40" r="24" fill="#0F172A" stroke="#FFFFFF" strokeWidth="3" />
          <circle cx="40" cy="40" r="11" fill="#FFFFFF" />
          <text x="40" y="45" textAnchor="middle" fill="#0F172A" fontSize="15" fontWeight="900">8</text>
        </svg>
      );
    case 'rps':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <circle cx="26" cy="30" r="14" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="54" cy="30" r="14" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="40" cy="52" r="14" fill="#FB7185" stroke="#FFFFFF" strokeWidth="2.5" />
        </svg>
      );
    case 'minigolf':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="14" y="14" width="52" height="52" rx="10" fill="#16A34A" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="48" cy="28" r="7" fill="#0F172A" />
          <line x1="48" y1="28" x2="48" y2="10" stroke="#FFFFFF" strokeWidth="2.5" />
          <polygon points="48,10 62,15 48,20" fill="#EF4444" />
          <circle cx="28" cy="52" r="6" fill="#FFFFFF" />
        </svg>
      );
    case 'shipbattle':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="12" y="14" width="56" height="52" rx="10" fill="#0369A1" stroke="#7DD3FC" strokeWidth="2.5" />
          <polygon points="20,44 60,44 52,58 28,58" fill="#E2E8F0" />
          <rect x="34" y="28" width="12" height="16" fill="#94A3B8" />
        </svg>
      );
    case 'lastsashimi':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <rect x="16" y="34" width="48" height="22" rx="10" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
          <rect x="16" y="24" width="48" height="16" rx="8" fill="#FB7185" stroke="#FECDD3" strokeWidth="2" />
          <line x1="28" y1="24" x2="24" y2="40" stroke="#FFE4E6" strokeWidth="3" />
          <line x1="42" y1="24" x2="38" y2="40" stroke="#FFE4E6" strokeWidth="3" />
        </svg>
      );
    case 'starcatcher':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <polygon points="40,12 48,30 68,32 53,45 57,64 40,54 23,64 27,45 12,32 32,30" fill="#FACC15" stroke="#FEF9C3" strokeWidth="2.5" />
        </svg>
      );
    case 'seabattle':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <circle cx="40" cy="40" r="24" fill="#042F2E" stroke="#34D399" strokeWidth="3" />
          <circle cx="40" cy="40" r="14" fill="none" stroke="#34D399" strokeWidth="1.5" />
          <line x1="40" y1="40" x2="57" y2="23" stroke="#6EE7B7" strokeWidth="3" strokeLinecap="round" />
          <circle cx="50" cy="30" r="4" fill="#F43F5E" />
        </svg>
      );
    case 'pingpong':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <circle cx="36" cy="34" r="18" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2.5" />
          <rect x="31" y="50" width="10" height="18" rx="4" fill="#F59E0B" />
          <circle cx="58" cy="26" r="7" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );
    case 'spinwar':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <circle cx="40" cy="40" r="23" fill="#3B82F6" stroke="#FFFFFF" strokeWidth="3" />
          <circle cx="40" cy="40" r="12" fill="#FACC15" />
          <circle cx="40" cy="40" r="4" fill="#0F172A" />
        </svg>
      );
    case 'knifethrower':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <circle cx="40" cy="40" r="22" fill="#92400E" stroke="#FDE68A" strokeWidth="3" />
          <circle cx="40" cy="40" r="10" fill="#B45309" />
          <line x1="40" y1="62" x2="40" y2="74" stroke="#38BDF8" strokeWidth="5" strokeLinecap="round" />
        </svg>
      );
    case 'pulltherope':
      return (
        <svg viewBox="0 0 80 80" className="w-12 h-12 drop-shadow-md">
          <line x1="12" y1="40" x2="68" y2="40" stroke="#F59E0B" strokeWidth="8" strokeLinecap="round" />
          <rect x="34" y="28" width="12" height="24" rx="4" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );
  }
};

const DAY_MS = 86_400_000;

function formatCooldown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.ceil(msRemaining / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  progress,
  pendingFriendRequestsCount = 0,
  unreadNotificationsCount = 0,
  playerUidBadge,
  serverNowMs = Date.now(),
  detectedCountry = 'Global',
  onNavigate,
  onOpenPlayWithFriends,
  onToggleSound,
  onClaimDailyLogin,
  onClaimChallenge,
}) => {
  const [activeTab, setActiveTab] = useState<DockTab>('home');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [gamesPage, setGamesPage] = useState<number>(1);
  const [dailyModalOpen, setDailyModalOpen] = useState(false);
  const [selectedTileScreen, setSelectedTileScreen] = useState<AppScreen>('tictactoe');
  const [clockTick, setClockTick] = useState(0);

  React.useEffect(() => {
    if (!dailyModalOpen) return;
    const id = window.setInterval(() => setClockTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [dailyModalOpen]);

  const totalScore = computeTotalScore(progress);
  const totalStars = computeTotalStars(progress);
  const completedLevels = computeCompletedLevelsCount(progress);
  const effectiveNowMs = serverNowMs + clockTick * 1000;
  const lastClaimMs = progress.lastDailyCoinClaimServerMs || 0;
  const remainingCooldownMs = lastClaimMs > 0 ? Math.max(0, lastClaimMs + DAY_MS - effectiveNowMs) : 0;
  const canClaimDaily = lastClaimMs === 0 || remainingCooldownMs <= 0;
  const hasClaimableChallenge = progress.dailyChallenges.some((c) => c.progress >= c.target && !c.claimed);
  const hasDailyAlert = canClaimDaily || hasClaimableChallenge;

  const allGames: GameTileSpec[] = useMemo(
    () =>
      BASE_GAMES_CATALOG.map((entry) => {
        let tag = entry.supportsOnline ? (entry.supports1P ? '1P / 2P / Online' : '2P / Online') : '1P';
        if (entry.id === 'arrow') tag = `Lv ${progress.puzzleUnlockedLevel}`;
        else if (entry.id === 'panda') tag = `Lv ${progress.pandaUnlockedLevel}`;
        else if (entry.id === 'match3') tag = `Lv ${progress.match3UnlockedLevel}`;
        else if (entry.id === 'sliding') tag = '3×3–5×5';
        else if (entry.id === 'jigsaw') tag = `Lv ${progress.jigsawUnlockedLevel}`;
        else if (entry.id === 'watersort') tag = `Lv ${progress.waterSortUnlockedLevel}`;
        else if (entry.id === 'freekey') tag = `Lv ${progress.freeKeyUnlockedLevel}`;
        return {
          ...entry,
          tag,
        };
      }),
    [
      progress.freeKeyUnlockedLevel,
      progress.jigsawUnlockedLevel,
      progress.match3UnlockedLevel,
      progress.pandaUnlockedLevel,
      progress.puzzleUnlockedLevel,
      progress.waterSortUnlockedLevel,
    ]
  );

  const filteredGames = useMemo(() => {
    if (category === '2p') return allGames.filter((g) => g.supports2P);
    if (category === '1p') return allGames.filter((g) => g.supports1P);
    if (category === 'online') return allGames.filter((g) => g.supportsOnline);
    return allGames;
  }, [allGames, category]);

  const totalPages = Math.max(1, Math.ceil(filteredGames.length / PAGE_SIZE));
  const safePage = Math.min(gamesPage, totalPages);
  const pagedGames = filteredGames.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleSelectCategory = (nextCat: CategoryFilter) => {
    setCategory(nextCat);
    setGamesPage(1);
  };

  const handleOpenGame = (screen: AppScreen) => {
    setSelectedTileScreen(screen);
    onNavigate(screen);
  };

  return (
    <div className="min-h-full flex flex-col bg-gradient-to-b from-[#1768E8] via-[#0B47B8] to-[#06246E] text-white relative overflow-x-hidden select-none">
      {/* Decorative Floating Puzzle Piece Backdrop */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden opacity-30">
        <div className="absolute -top-6 left-6 w-16 h-16 rotate-12 rounded-2xl bg-sky-400/35" />
        <div className="absolute top-36 -left-5 w-20 h-20 -rotate-12 rounded-2xl bg-amber-400/45" />
        <div className="absolute top-44 -right-4 w-16 h-16 rotate-12 rounded-2xl bg-purple-400/45" />
      </div>

      {/* Top Resource & Action HUD */}
      <header className="relative z-20 px-3 sm:px-5 pt-2.5 pb-1.5 flex items-center justify-between gap-2 w-full">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="w-10 h-10 rounded-2xl bg-gradient-to-b from-[#3EA6FF] to-[#1159D1] border-2 border-[#8AD1FF] shadow-lg flex items-center justify-center active:scale-95 transition-transform"
            aria-label="Settings"
          >
            <Settings className="w-5 h-5 text-white drop-shadow" />
          </button>

          {/* Coins Counter */}
          <div className="h-9 rounded-full bg-[#061C54]/85 border-2 border-[#2C62CE] pl-1 pr-1 flex items-center gap-1.5 shadow-md">
            <div className="w-7 h-7 rounded-full bg-gradient-to-b from-yellow-300 to-amber-500 border border-yellow-100 flex items-center justify-center">
              <Coins className="w-3.5 h-3.5 text-amber-950" />
            </div>
            <span className="text-xs sm:text-sm font-black tabular-nums pr-0.5">{progress.coins}</span>
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="w-6 h-6 rounded-lg bg-gradient-to-b from-[#5BE622] to-[#139E13] border border-[#A4F87B] flex items-center justify-center active:scale-95"
              aria-label="Get More Coins"
            >
              <Plus className="w-3.5 h-3.5 text-white stroke-[3]" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Stars Counter */}
          <div className="h-9 rounded-full bg-[#061C54]/85 border-2 border-[#2C62CE] pl-1.5 pr-1 flex items-center gap-1 shadow-md">
            <Star className="w-5 h-5 text-amber-400 fill-amber-400" />
            <span className="text-xs sm:text-sm font-black tabular-nums px-0.5">{totalStars}</span>
            <button
              type="button"
              onClick={() => setDailyModalOpen(true)}
              className="w-6 h-6 rounded-lg bg-gradient-to-b from-[#5BE622] to-[#139E13] border border-[#A4F87B] flex items-center justify-center active:scale-95"
              aria-label="Daily Reward"
            >
              <Plus className="w-3.5 h-3.5 text-white stroke-[3]" />
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleSound}
            className="w-10 h-10 rounded-2xl bg-[#061C54]/85 border-2 border-[#2C62CE] flex items-center justify-center active:scale-95"
            aria-label={progress.settings.soundEnabled ? 'Mute Sound' : 'Unmute Sound'}
          >
            {progress.settings.soundEnabled ? (
              <Volume2 className="w-5 h-5 text-cyan-300" />
            ) : (
              <VolumeX className="w-5 h-5 text-slate-400" />
            )}
          </button>
        </div>
      </header>

      {/* Primary Top Navigation Bar: Home | Games | Friends | Notifications | Profile */}
      <nav
        aria-label="Top Navigation"
        className="relative z-20 mx-3 sm:mx-5 mb-2 rounded-2xl bg-[#061C54]/90 border border-[#3C7DF2]/60 p-1 grid grid-cols-5 gap-1 shadow-lg"
      >
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className={`py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-black transition-all ${
            activeTab === 'home' ? 'bg-amber-400 text-slate-950 shadow' : 'text-sky-100/80 hover:bg-white/10'
          }`}
        >
          <Home className="w-4 h-4" />
          <span>Home</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('games')}
          className={`py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-black transition-all ${
            activeTab === 'games' ? 'bg-amber-400 text-slate-950 shadow' : 'text-sky-100/80 hover:bg-white/10'
          }`}
        >
          <Gamepad2 className="w-4 h-4" />
          <span>Games</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('friends')}
          className="relative py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-black text-sky-100/85 hover:bg-white/10"
        >
          <div className="relative">
            <Users className="w-4 h-4 text-emerald-300" />
            {pendingFriendRequestsCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">
                {pendingFriendRequestsCount}
              </span>
            )}
          </div>
          <span>Friends</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('notifications')}
          className="relative py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-black text-sky-100/85 hover:bg-white/10"
        >
          <div className="relative">
            <Bell className="w-4 h-4 text-amber-300" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">
                {unreadNotificationsCount}
              </span>
            )}
          </div>
          <span>Alerts</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('profile')}
          className="py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-black text-sky-100/85 hover:bg-white/10"
        >
          <User className="w-4 h-4 text-sky-300" />
          <span>{playerUidBadge ? playerUidBadge : 'Profile'}</span>
        </button>
      </nav>

      {/* Main Content View */}
      <main className="relative z-10 flex-1 w-full px-3 sm:px-5 pb-4 flex flex-col items-center">
        {(activeTab === 'home' || activeTab === 'games') && (
          <div className="w-full max-w-xl flex flex-col items-center space-y-3">
            {activeTab === 'home' && (
              <div className="relative flex flex-col items-center text-center pt-0.5">
                <div className="relative z-10 px-6 py-2 rounded-2xl bg-gradient-to-b from-[#C7722C] via-[#9E4F16] to-[#6E320B] border-[3px] border-[#E79E54] shadow-[0_8px_20px_rgba(0,0,0,0.45)]">
                  <p className="text-base sm:text-xl font-black tracking-wide text-white leading-none">
                    MULTIPLE <span className="text-[#FFE135]">PUZZLE GAME</span>
                  </p>
                </div>
              </div>
            )}

            {/* Game Categories: Single Player | Two Player | Online Multiplayer | Play With Friends */}
            <div className="w-full space-y-1.5">
              <div className="w-full grid grid-cols-4 gap-1.5 bg-[#061C54]/90 p-1.5 rounded-2xl border border-[#3C7DF2]/50">
                {(
                  [
                    { id: 'all', label: `ALL (${allGames.length})` },
                    { id: '1p', label: `1 PLAYER (${allGames.filter((g) => g.supports1P).length})` },
                    { id: '2p', label: `2 PLAYERS (${allGames.filter((g) => g.supports2P).length})` },
                    { id: 'online', label: `ONLINE (${allGames.filter((g) => g.supportsOnline).length})` },
                  ] as { id: CategoryFilter; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectCategory(tab.id)}
                    className={`py-2 px-1 rounded-xl text-[10px] sm:text-[11px] font-black transition-all ${
                      category === tab.id
                        ? 'bg-gradient-to-b from-amber-300 to-orange-400 text-slate-950 shadow'
                        : 'text-sky-100/80 hover:bg-white/10'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => (onOpenPlayWithFriends ? onOpenPlayWithFriends() : onNavigate('friends'))}
                className="w-full min-h-[40px] rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-sky-500 border border-emerald-200/70 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-md active:scale-[0.99] transition-transform"
              >
                <Users className="w-4 h-4 stroke-[2.5]" />
                <span>Play With Friends ({allGames.filter((g) => g.supportsFriends).length} Multiplayer Games)</span>
              </button>
            </div>

            {/* Paginated Straight 2-Column Games Grid (Strictly Half Left / Half Right) */}
            <section className="w-full space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                    Page {safePage} of {totalPages}
                  </span>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: totalPages }).map((_, idx) => {
                      const pNum = idx + 1;
                      return (
                        <button
                          key={pNum}
                          type="button"
                          onClick={() => setGamesPage(pNum)}
                          className={`h-2 rounded-full transition-all ${
                            safePage === pNum ? 'w-5 bg-amber-400' : 'w-2 bg-white/35'
                          }`}
                          aria-label={`Page ${pNum}`}
                        />
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGamesPage((p) => Math.max(1, p - 1))}
                    disabled={safePage === 1}
                    className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-35 border border-white/25 flex items-center justify-center active:scale-90"
                    aria-label="Previous Page"
                  >
                    <ChevronLeft className="w-4 h-4 text-white" />
                  </button>
                  <span className="text-[11px] font-black tabular-nums text-sky-100">
                    {safePage}/{totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setGamesPage((p) => Math.min(totalPages, p + 1))}
                    disabled={safePage === totalPages}
                    className="w-7 h-7 rounded-full bg-amber-400 hover:bg-amber-300 disabled:opacity-35 text-slate-950 flex items-center justify-center shadow active:scale-90"
                    aria-label="Next Page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="relative flex items-center gap-2">
                {safePage > 1 && (
                  <button
                    type="button"
                    onClick={() => setGamesPage((p) => Math.max(1, p - 1))}
                    className="shrink-0 w-7 h-16 rounded-2xl bg-gradient-to-b from-sky-400 to-blue-600 border-2 border-sky-200 shadow-lg flex items-center justify-center active:scale-90"
                    aria-label="Previous Page Arrow"
                  >
                    <ChevronLeft className="w-4 h-4 text-white stroke-[3]" />
                  </button>
                )}

                {/* STRICT 2-COLUMN STRAIGHT-LINE GRID (Half Left / Half Right) */}
                <div className="flex-1 grid grid-cols-2 gap-3">
                  {pagedGames.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleOpenGame(g.screen)}
                      className={`group relative h-[126px] w-full rounded-3xl bg-gradient-to-b ${g.cardGradient} border-[3px] ${g.border} p-2.5 flex flex-col items-center justify-between shadow-[0_8px_18px_rgba(0,0,0,0.38),inset_0_3px_0_rgba(255,255,255,0.45)] active:scale-95 transition-transform`}
                    >
                      <span className="self-end text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/35 text-white leading-none">
                        {g.tag}
                      </span>
                      <div className="w-full flex items-center justify-center group-hover:scale-105 transition-transform">
                        <TileArtwork id={g.id} />
                      </div>
                      <span
                        className="text-xs sm:text-sm font-black tracking-tight text-white truncate max-w-full"
                        style={{ textShadow: '0 1.5px 2px rgba(0,0,0,0.65)' }}
                      >
                        {g.title}
                      </span>
                    </button>
                  ))}
                </div>

                {safePage < totalPages && (
                  <button
                    type="button"
                    onClick={() => setGamesPage((p) => Math.min(totalPages, p + 1))}
                    className="shrink-0 w-7 h-16 rounded-2xl bg-gradient-to-b from-amber-300 to-orange-500 border-2 border-yellow-100 shadow-lg flex flex-col items-center justify-center active:scale-90"
                    aria-label="Next Page Arrow"
                  >
                    <ChevronRight className="w-4 h-4 text-slate-950 stroke-[3]" />
                    <span className="text-[9px] font-black text-slate-950 leading-none">P{safePage + 1}</span>
                  </button>
                )}
              </div>
            </section>

            {/* Quick Play Button */}
            <div className="w-full flex items-center justify-center pt-1">
              <button
                type="button"
                onClick={() => onNavigate(selectedTileScreen)}
                className="w-full max-w-[230px] h-12 rounded-full bg-gradient-to-b from-[#6EF030] via-[#27C217] to-[#118C0D] border-[3px] border-[#B2FF88] shadow-[0_10px_25px_rgba(0,0,0,0.45),inset_0_3px_0_rgba(255,255,255,0.5)] flex items-center justify-center gap-2.5 active:scale-95 transition-transform"
              >
                <span className="w-7 h-7 rounded-xl bg-white/95 flex items-center justify-center shadow">
                  <Play className="w-3.5 h-3.5 text-[#139411] fill-[#139411] ml-0.5" />
                </span>
                <span className="text-lg font-black tracking-wide text-white">Play</span>
              </button>
            </div>

            <div className="w-full">
              <NativeAdCard />
            </div>

            <footer className="w-full pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-sky-200/65">
              <span>Lord Studio · Multiple Puzzle Game</span>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => onNavigate('privacy')} className="inline-flex items-center gap-1 hover:text-white">
                  <Shield className="w-3 h-3" />
                  <span>Privacy</span>
                </button>
                <button type="button" onClick={() => onNavigate('terms')} className="inline-flex items-center gap-1 hover:text-white">
                  <FileText className="w-3 h-3" />
                  <span>Terms</span>
                </button>
              </div>
            </footer>
          </div>
        )}

        {/* STATS TAB */}
        {activeTab === 'stats' && (
          <div className="w-full max-w-xl space-y-4 pt-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-black flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-sky-300" />
                <span>Player Statistics</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="px-3 min-h-[36px] rounded-xl bg-white/15 text-xs font-bold"
              >
                Account &amp; Sync
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-2xl bg-[#072059]/90 border border-sky-400/30 p-3">
                <p className="text-[11px] text-sky-200/75">Total Score</p>
                <p className="text-xl font-black tabular-nums">{totalScore.toLocaleString()}</p>
              </div>
              <div className="rounded-2xl bg-[#072059]/90 border border-sky-400/30 p-3">
                <p className="text-[11px] text-sky-200/75">Total Stars</p>
                <p className="text-xl font-black tabular-nums text-amber-300">{totalStars}</p>
              </div>
              <div className="rounded-2xl bg-[#072059]/90 border border-sky-400/30 p-3">
                <p className="text-[11px] text-sky-200/75">Levels Cleared</p>
                <p className="text-xl font-black tabular-nums text-emerald-300">{completedLevels}</p>
              </div>
            </div>

            <div className="rounded-3xl bg-[#072059]/90 border border-sky-400/30 divide-y divide-white/10">
              {allGames.map((g) => {
                const st = progress.gameStats[g.id] || { matchesPlayed: 0, matchesWon: 0, bestScore: 0 };
                return (
                  <div key={g.id} className="px-4 py-3 flex items-center justify-between text-xs">
                    <span className="font-extrabold">{g.title}</span>
                    <div className="flex items-center gap-4 tabular-nums text-sky-100/80">
                      <span>Played: {st.matchesPlayed}</span>
                      <span>Won: {st.matchesWon}</span>
                      <span className="font-bold text-amber-300">Best: {st.bestScore}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ACHIEVEMENTS TAB */}
        {activeTab === 'achievements' && (
          <div className="w-full max-w-xl space-y-4 pt-2">
            <h2 className="text-xl font-black flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-300" />
              <span>Achievements ({progress.achievements.length}/{ACHIEVEMENT_BADGES.length})</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ACHIEVEMENT_BADGES.map((ach) => {
                const unlocked = progress.achievements.includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`rounded-2xl p-4 border flex items-center gap-3 ${
                      unlocked ? 'bg-amber-400/20 border-amber-300/60' : 'bg-[#072059]/80 border-white/15 opacity-70'
                    }`}
                  >
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                        unlocked ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white/40'
                      }`}
                    >
                      {unlocked ? <CheckCircle2 className="w-6 h-6" /> : <Award className="w-6 h-6" />}
                    </div>
                    <div>
                      <p className="text-sm font-black">{ach.title}</p>
                      <p className="text-xs text-sky-100/75">{ach.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Bottom 4-Tab Arcade Dock */}
      <nav
        aria-label="Main Navigation"
        className="sticky bottom-0 z-30 mt-auto shrink-0 bg-gradient-to-b from-[#0C388C] to-[#061E56] border-t-2 border-[#3C7DF2] shadow-[0_-6px_25px_rgba(0,0,0,0.45)]"
      >
        <div className="w-full px-3 sm:px-6 py-1.5 grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`py-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-all ${
              activeTab === 'home' ? 'bg-[#072059] border-2 border-amber-400' : 'opacity-80 hover:opacity-100'
            }`}
          >
            <Home className="w-5 h-5 text-amber-400" />
            <span className="text-[11px] font-black text-white">Home</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('stats')}
            className={`py-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-all ${
              activeTab === 'stats' ? 'bg-[#072059] border-2 border-sky-400' : 'opacity-85 hover:opacity-100'
            }`}
          >
            <BarChart3 className="w-5 h-5 text-sky-300" />
            <span className="text-[11px] font-black text-white">Stats</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('achievements')}
            className={`py-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-all ${
              activeTab === 'achievements' ? 'bg-[#072059] border-2 border-amber-400' : 'opacity-85 hover:opacity-100'
            }`}
          >
            <Trophy className="w-5 h-5 text-amber-300" />
            <span className="text-[11px] font-black text-white">Achievements</span>
          </button>

          <button
            type="button"
            onClick={() => setDailyModalOpen(true)}
            className="relative py-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 opacity-90 hover:opacity-100"
          >
            <div className="relative">
              <Gift className="w-5 h-5 text-amber-300" />
              {hasDailyAlert && (
                <span className="absolute -top-1 -right-2 w-4 h-4 rounded-full bg-rose-500 border border-white text-[10px] font-black text-white flex items-center justify-center animate-bounce">
                  !
                </span>
              )}
            </div>
            <span className="text-[11px] font-black text-white">Daily Reward</span>
          </button>
        </div>
      </nav>

      {/* Daily Reward & Quests Modal */}
      {dailyModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#0B2A6F] border-2 border-sky-400/50 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black flex items-center gap-2 text-amber-300">
                <Sparkles className="w-5 h-5" />
                <span>Daily Reward &amp; Quests</span>
              </h2>
              <button
                type="button"
                onClick={() => setDailyModalOpen(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-600 border border-sky-300/40 p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold text-sky-100">
                  Streak: {progress.dailyLoginStreak} days · Country: {detectedCountry}
                </p>
                <p className="text-sm font-black text-white mt-0.5">
                  {canClaimDaily
                    ? '+1 Daily Coin Ready!'
                    : `Next +1 Coin in ${formatCooldown(remainingCooldownMs)}`}
                </p>
                <p className="text-[10px] text-sky-100/80">Server UTC 24h verified reward</p>
              </div>
              <button
                type="button"
                disabled={!canClaimDaily}
                onClick={onClaimDailyLogin}
                className="min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 font-black text-xs shrink-0"
              >
                {canClaimDaily ? 'Claim +1' : 'Locked 24h'}
              </button>
            </div>

            <div className="space-y-2.5">
              {progress.dailyChallenges.map((dc) => {
                const done = dc.progress >= dc.target;
                const pct = Math.min(100, Math.round((dc.progress / dc.target) * 100));
                return (
                  <div
                    key={dc.id}
                    className="rounded-2xl bg-[#071D4E] border border-white/15 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex-1">
                      <p className="text-xs font-bold text-white">{dc.title}</p>
                      <p className="text-[11px] text-sky-200/75 tabular-nums">
                        {Math.min(dc.progress, dc.target)}/{dc.target} · +{dc.rewardCoins} Coins
                      </p>
                      <div className="w-full h-1.5 rounded-full bg-black/40 mt-1.5 overflow-hidden">
                        <div className="h-full bg-emerald-400 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!done || dc.claimed}
                      onClick={() => onClaimChallenge(dc.id)}
                      className="min-h-[36px] px-3 rounded-xl bg-emerald-400 disabled:bg-white/10 disabled:text-white/40 text-slate-950 font-black text-xs shrink-0"
                    >
                      {dc.claimed ? 'Done' : done ? 'Claim' : 'Play'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
