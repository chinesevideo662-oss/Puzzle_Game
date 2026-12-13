import React, { useRef, useState } from 'react';

interface VirtualJoystickProps {
  /** Outer touch pad diameter in px (default 128px >= 120px) */
  size?: number;
  /** Knob diameter in px (default 54px) */
  knobSize?: number;
  /** Snap directional output into cardinal axes cleanly if desired */
  quantize4Way?: boolean;
  accentColor?: 'sky' | 'rose' | 'emerald' | 'amber';
  disabled?: boolean;
  label?: string;
  onChange: (dx: number, dy: number) => void;
}

const ACCENT_CLASSES: Record<NonNullable<VirtualJoystickProps['accentColor']>, { ring: string; knob: string; glow: string }> = {
  sky: {
    ring: 'border-sky-400/50 bg-sky-950/55',
    knob: 'bg-gradient-to-br from-sky-300 to-blue-600 border-sky-100',
    glow: 'shadow-[0_0_20px_rgba(56,189,248,0.45)]',
  },
  rose: {
    ring: 'border-rose-400/50 bg-rose-950/55',
    knob: 'bg-gradient-to-br from-rose-400 to-red-600 border-rose-100',
    glow: 'shadow-[0_0_20px_rgba(244,63,94,0.45)]',
  },
  emerald: {
    ring: 'border-emerald-400/50 bg-emerald-950/55',
    knob: 'bg-gradient-to-br from-emerald-300 to-teal-600 border-emerald-100',
    glow: 'shadow-[0_0_20px_rgba(16,185,129,0.45)]',
  },
  amber: {
    ring: 'border-amber-400/50 bg-amber-950/55',
    knob: 'bg-gradient-to-br from-amber-300 to-orange-600 border-amber-100',
    glow: 'shadow-[0_0_20px_rgba(245,158,11,0.45)]',
  },
};

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  size = 128,
  knobSize = 54,
  quantize4Way = false,
  accentColor = 'sky',
  disabled = false,
  label,
  onChange,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const maxTravel = Math.max(16, (size - knobSize) * 0.5);
  const theme = ACCENT_CLASSES[accentColor];

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rawX = clientX - cx;
    const rawY = clientY - cy;
    const dist = Math.hypot(rawX, rawY);

    if (dist < 4) {
      setKnobOffset({ x: 0, y: 0 });
      onChange(0, 0);
      return;
    }

    const clamped = Math.min(maxTravel, dist);
    const nx = (rawX / dist) * clamped;
    const ny = (rawY / dist) * clamped;
    setKnobOffset({ x: nx, y: ny });

    const normX = Math.max(-1, Math.min(1, rawX / maxTravel));
    const normY = Math.max(-1, Math.min(1, rawY / maxTravel));

    if (quantize4Way) {
      if (Math.abs(normX) >= Math.abs(normY)) {
        onChange(Math.sign(normX), 0);
      } else {
        onChange(0, Math.sign(normY));
      }
    } else {
      onChange(Number(normX.toFixed(3)), Number(normY.toFixed(3)));
    }
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onChange(0, 0);
  };

  return (
    <div className="flex flex-col items-center gap-1 select-none">
      <div
        ref={padRef}
        role="application"
        aria-label={label || 'Virtual Joystick'}
        onPointerDown={(e) => {
          if (disabled) return;
          e.preventDefault();
          pointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (pointerIdRef.current !== e.pointerId || disabled) return;
          updateFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (pointerIdRef.current === e.pointerId) resetStick();
        }}
        onPointerCancel={(e) => {
          if (pointerIdRef.current === e.pointerId) resetStick();
        }}
        style={{ width: size, height: size }}
        className={`relative rounded-full border-2 ${theme.ring} backdrop-blur-xs touch-none flex items-center justify-center shadow-inner ${
          disabled ? 'opacity-45 pointer-events-none' : ''
        }`}
      >
        {/* Crosshair guide */}
        <div className="pointer-events-none absolute inset-3 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute left-1/2 top-2 bottom-2 w-px bg-white/10 -translate-x-1/2" />
        <div className="pointer-events-none absolute top-1/2 left-2 right-2 h-px bg-white/10 -translate-y-1/2" />

        {/* Glowing draggable thumb */}
        <div
          style={{
            width: knobSize,
            height: knobSize,
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
          className={`pointer-events-none rounded-full border-2 ${theme.knob} ${theme.glow} transition-transform duration-75 ease-out flex items-center justify-center`}
        >
          <div className="w-4 h-4 rounded-full bg-white/30" />
        </div>
      </div>
      {label && <span className="text-[10px] font-black uppercase tracking-wider text-white/60">{label}</span>}
    </div>
  );
};
