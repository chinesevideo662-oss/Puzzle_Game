import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

interface SplashScreenProps {
  onFinish: () => void;
}

const INTRO_VIDEOS = [
  {
    id: 'lord_studio',
    src: '/assets/aistudio/VID-20261209-WA0041_eaf645f6.mp4',
    label: 'LORD STUDIO',
    bg: 'bg-black',
  },
  {
    id: 'multiple_puzzle_game',
    src: '/assets/aistudio/VID-20261209-WA0059_c2c3859f.mp4',
    label: 'MULTIPLE PUZZLE GAME',
    bg: 'bg-[#07184A]',
  },
] as const;

const INTRO_SEEN_KEY = 'mpg_intro_seen_v1';

export const SplashScreen: React.FC<SplashScreenProps> = ({ onFinish }) => {
  const [isFirstLaunch] = useState<boolean>(() => {
    try {
      return localStorage.getItem(INTRO_SEEN_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [stage, setStage] = useState<0 | 1>(0);
  const [muted, setMuted] = useState<boolean>(() => !isFirstLaunch);
  const [exiting, setExiting] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const finishedRef = useRef(false);

  const finishIntro = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    try {
      localStorage.setItem(INTRO_SEEN_KEY, '1');
    } catch {
      // Ignore storage failures
    }
    setExiting(true);
    window.setTimeout(() => onFinish(), 260);
  };

  const advanceStage = () => {
    if (stage === 0) {
      setStage(1);
    } else {
      finishIntro();
    }
  };

  // Fallback timer in case autoplay or video end event stalls on a restricted browser
  useEffect(() => {
    const timer = window.setTimeout(() => {
      advanceStage();
    }, 5600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = 0;
    el.muted = muted;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Some browsers reject unmuted autoplay without gesture; fall back cleanly so video plays
        if (!el.muted) {
          el.muted = true;
          setMuted(true);
          el.play().catch(() => {});
        }
      });
    }
  }, [stage, muted]);

  const current = INTRO_VIDEOS[stage];

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center ${current.bg} text-white transition-opacity duration-300 ${
        exiting ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <video
        ref={videoRef}
        key={current.id}
        src={current.src}
        autoPlay
        muted={muted}
        playsInline
        preload="auto"
        onEnded={advanceStage}
        onError={advanceStage}
        className="w-screen h-dvh object-cover"
      />

      {/* Minimal corner controls: Sound toggle & Skip (hidden on first launch) */}
      <div className="fixed top-4 right-4 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="min-h-[38px] min-w-[38px] rounded-full bg-black/55 hover:bg-black/75 border border-white/20 backdrop-blur-sm flex items-center justify-center text-white"
          aria-label={muted ? 'Unmute intro audio' : 'Mute intro audio'}
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>

        {!isFirstLaunch && (
          <button
            type="button"
            onClick={finishIntro}
            className="min-h-[40px] px-4 rounded-full bg-amber-400 hover:bg-amber-300 border-2 border-white/60 shadow-lg text-xs font-black tracking-wide text-slate-950 active:scale-95 transition-transform"
          >
            Skip Intro &gt;&gt;
          </button>
        )}
      </div>

      {/* Two-step intro progress indicator */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
        <span
          className={`h-1.5 rounded-full transition-all duration-300 ${
            stage === 0 ? 'w-7 bg-white' : 'w-2.5 bg-white/40'
          }`}
        />
        <span
          className={`h-1.5 rounded-full transition-all duration-300 ${
            stage === 1 ? 'w-7 bg-amber-400' : 'w-2.5 bg-white/40'
          }`}
        />
      </div>
    </div>
  );
};
