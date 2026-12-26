import { useMemo } from 'react';
import { cn } from '@/lib/utils';

const STATE_CONFIG = {
  IDLE: {
    color: '#35D7FF',
    secondary: '#8AE7FF',
    label: 'CORE // STANDBY',
    sublabel: 'Awaiting instruction',
    spinOuter: 'animate-core-spin',
    spinInner: 'animate-core-spin-reverse',
    pulse: 'animate-core-pulse',
    waves: false,
  },
  LISTENING: {
    color: '#55E6C1',
    secondary: '#8AE7FF',
    label: 'VOICE // LISTENING',
    sublabel: 'Audio capture active',
    spinOuter: 'animate-core-spin',
    spinInner: 'animate-core-spin-reverse-fast',
    pulse: 'animate-core-pulse-fast',
    waves: true,
  },
  PROCESSING: {
    color: '#35D7FF',
    secondary: '#8AE7FF',
    label: 'CORE // COMPUTING',
    sublabel: 'Reasoning & routing',
    spinOuter: 'animate-core-spin-fast',
    spinInner: 'animate-core-spin-reverse-fast',
    pulse: 'animate-core-pulse-fast',
    waves: false,
  },
  SPEAKING: {
    color: '#8AE7FF',
    secondary: '#35D7FF',
    label: 'VOICE // TRANSMITTING',
    sublabel: 'Audio output active',
    spinOuter: 'animate-core-spin',
    spinInner: 'animate-core-spin-reverse-fast',
    pulse: 'animate-core-pulse-fast',
    waves: true,
  },
  EXECUTING: {
    color: '#55E6C1',
    secondary: '#35D7FF',
    label: 'EXEC // DISPATCHING',
    sublabel: 'Running governed tools',
    spinOuter: 'animate-core-spin-fast',
    spinInner: 'animate-core-spin-reverse-fast',
    pulse: 'animate-core-pulse-fast',
    waves: true,
  },
  ERROR: {
    color: '#FF5263',
    secondary: '#FFB547',
    label: 'DIAG // FAULT',
    sublabel: 'Inspection required',
    spinOuter: '',
    spinInner: '',
    pulse: 'animate-core-pulse',
    waves: false,
  },
  DISCONNECTED: {
    color: '#46596D',
    secondary: '#8293A6',
    label: 'LINK // OFFLINE',
    sublabel: 'Realtime link lost',
    spinOuter: '',
    spinInner: '',
    pulse: '',
    waves: false,
  },
};

/**
 * Resolves the unified core state strictly from live voice, stream, and socket telemetry.
 */
export function resolveCoreState({ voiceStatus = 'idle', streaming = false, socketStatus = 'connected', activeStatusText = '' }) {
  if (voiceStatus === 'error') return 'ERROR';
  if (socketStatus === 'disconnected' && voiceStatus === 'idle' && !streaming) return 'DISCONNECTED';
  if (voiceStatus === 'listening') return 'LISTENING';
  if (voiceStatus === 'speaking') return 'SPEAKING';
  if (voiceStatus === 'connecting' || voiceStatus === 'reconnecting' || voiceStatus === 'processing') return 'PROCESSING';
  if (streaming) {
    return /executing|creating|launching|generating|navigating|inspecting|running|dispatch/i.test(activeStatusText || '')
      ? 'EXECUTING'
      : 'PROCESSING';
  }
  return 'IDLE';
}

export function JarvisIntelligenceCore({
  state = 'IDLE',
  statusText = null,
  size = 290,
  onClick,
  className,
}) {
  const cfg = STATE_CONFIG[state] || STATE_CONFIG.IDLE;

  const ticks = useMemo(
    () =>
      Array.from({ length: 72 }, (_, i) => {
        const angle = i * 5;
        const major = i % 6 === 0;
        const rad = (angle * Math.PI) / 180;
        const r1 = major ? 124 : 128;
        const r2 = 135;
        return {
          key: i,
          major,
          x1: 150 + r1 * Math.cos(rad),
          y1: 150 + r1 * Math.sin(rad),
          x2: 150 + r2 * Math.cos(rad),
          y2: 150 + r2 * Math.sin(rad),
        };
      }),
    []
  );

  const spectrumBars = useMemo(
    () =>
      Array.from({ length: 24 }, (_, i) => {
        const angle = i * 15;
        const rad = (angle * Math.PI) / 180;
        const inner = 52;
        const outer = state === 'SPEAKING' || state === 'LISTENING'
          ? 60 + ((i * 7) % 14)
          : state === 'EXECUTING' || state === 'PROCESSING'
            ? 56 + ((i * 5) % 9)
            : 55 + ((i * 3) % 4);
        return {
          key: i,
          x1: 150 + inner * Math.cos(rad),
          y1: 150 + inner * Math.sin(rad),
          x2: 150 + outer * Math.cos(rad),
          y2: 150 + outer * Math.sin(rad),
        };
      }),
    [state]
  );

  return (
    <div
      role={onClick ? 'button' : 'img'}
      tabIndex={onClick ? 0 : undefined}
      aria-label={`JARVIS Intelligence Core: ${cfg.label}`}
      onClick={onClick}
      onKeyDown={(e) => onClick && (e.key === 'Enter' || e.key === ' ') && onClick()}
      className={cn(
        'relative inline-flex flex-col items-center justify-center select-none',
        onClick && 'cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-core-cyan/70 rounded-full',
        className
      )}
    >
      <div className="relative" style={{ width: size, height: size }}>
        {/* Outward signal pulse rings when active */}
        {cfg.waves && (
          <>
            <span
              className="pointer-events-none absolute inset-6 rounded-full border animate-signal-wave"
              style={{ borderColor: `${cfg.color}66` }}
            />
            <span
              className="pointer-events-none absolute inset-10 rounded-full border animate-signal-wave"
              style={{ borderColor: `${cfg.secondary}44`, animationDelay: '0.9s' }}
            />
          </>
        )}

        <svg viewBox="0 0 300 300" className="h-full w-full overflow-visible">
          <defs>
            <radialGradient id="jarvisCoreGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={cfg.color} stopOpacity="0.42" />
              <stop offset="45%" stopColor={cfg.color} stopOpacity="0.12" />
              <stop offset="100%" stopColor={cfg.color} stopOpacity="0" />
            </radialGradient>
            <radialGradient id="jarvisInnerNucleus" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#E8F1F8" stopOpacity="0.95" />
              <stop offset="35%" stopColor={cfg.secondary} stopOpacity="0.85" />
              <stop offset="100%" stopColor={cfg.color} stopOpacity="0.08" />
            </radialGradient>
          </defs>

          {/* Subtle ambient radial illumination */}
          <circle cx="150" cy="150" r="122" fill="url(#jarvisCoreGlow)" />

          {/* Tilted 3D-perspective elliptical orbital planes */}
          <g className={cfg.spinOuter} style={{ transformOrigin: '150px 150px' }}>
            <ellipse
              cx="150"
              cy="150"
              rx="132"
              ry="46"
              transform="rotate(-24 150 150)"
              fill="none"
              stroke={cfg.color}
              strokeOpacity="0.24"
              strokeWidth="1"
              strokeDasharray="16 8 4 8"
            />
            <ellipse
              cx="150"
              cy="150"
              rx="132"
              ry="46"
              transform="rotate(24 150 150)"
              fill="none"
              stroke={cfg.secondary}
              strokeOpacity="0.18"
              strokeWidth="1"
              strokeDasharray="10 10"
            />
          </g>

          {/* Cardinal degree readouts */}
          <text x="150" y="9" textAnchor="middle" fill={cfg.color} fillOpacity="0.65" fontSize="8" fontFamily="JetBrains Mono">000°</text>
          <text x="150" y="297" textAnchor="middle" fill={cfg.color} fillOpacity="0.65" fontSize="8" fontFamily="JetBrains Mono">180°</text>
          <text x="4" y="153" textAnchor="start" fill={cfg.color} fillOpacity="0.65" fontSize="8" fontFamily="JetBrains Mono">270°</text>
          <text x="296" y="153" textAnchor="end" fill={cfg.color} fillOpacity="0.65" fontSize="8" fontFamily="JetBrains Mono">090°</text>

          {/* Crosshair hairlines */}
          <line x1="22" y1="150" x2="36" y2="150" stroke={cfg.color} strokeOpacity="0.4" strokeWidth="1" />
          <line x1="264" y1="150" x2="278" y2="150" stroke={cfg.color} strokeOpacity="0.4" strokeWidth="1" />
          <line x1="150" y1="15" x2="150" y2="36" stroke={cfg.color} strokeOpacity="0.4" strokeWidth="1" />
          <line x1="150" y1="264" x2="150" y2="285" stroke={cfg.color} strokeOpacity="0.4" strokeWidth="1" />

          {/* Precision 72-tick azimuth ring */}
          <g>
            {ticks.map((t) => (
              <line
                key={t.key}
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke={t.major ? cfg.color : '#8293A6'}
                strokeOpacity={t.major ? 0.65 : 0.25}
                strokeWidth={t.major ? 1.5 : 0.8}
              />
            ))}
          </g>

          {/* Outer segmented telemetry orbital ring */}
          <g className={cfg.spinOuter} style={{ transformOrigin: '150px 150px' }}>
            <circle
              cx="150"
              cy="150"
              r="112"
              fill="none"
              stroke={cfg.color}
              strokeOpacity="0.38"
              strokeWidth="1.2"
              strokeDasharray="48 16 14 20 82 24"
            />
            <circle cx="262" cy="150" r="2.6" fill={cfg.secondary} />
            <circle cx="38" cy="150" r="2" fill={cfg.color} fillOpacity="0.85" />
          </g>

          {/* Middle counter-rotating segmented ring */}
          <g className={cfg.spinInner} style={{ transformOrigin: '150px 150px' }}>
            <circle
              cx="150"
              cy="150"
              r="90"
              fill="none"
              stroke={cfg.secondary}
              strokeOpacity="0.45"
              strokeWidth="2.5"
              strokeDasharray="28 34 52 28 18 22"
            />
            <circle
              cx="150"
              cy="150"
              r="79"
              fill="none"
              stroke={cfg.color}
              strokeOpacity="0.24"
              strokeWidth="1"
              strokeDasharray="6 8"
            />
            <circle cx="150" cy="60" r="2.4" fill={cfg.color} />
          </g>

          {/* Radial spectrum ticks */}
          <g className={cfg.pulse} style={{ transformOrigin: '150px 150px' }}>
            {spectrumBars.map((b) => (
              <line
                key={b.key}
                x1={b.x1}
                y1={b.y1}
                x2={b.x2}
                y2={b.y2}
                stroke={cfg.color}
                strokeOpacity={state === 'DISCONNECTED' ? 0.25 : 0.68}
                strokeWidth="1.8"
                strokeLinecap="square"
              />
            ))}
          </g>

          {/* Central energy containment ring */}
          <circle
            cx="150"
            cy="150"
            r="43"
            fill="#05080D"
            fillOpacity="0.72"
            stroke={cfg.color}
            strokeOpacity="0.7"
            strokeWidth="1.4"
          />

          {/* Central luminous nucleus */}
          <g className={cfg.pulse} style={{ transformOrigin: '150px 150px' }}>
            <circle cx="150" cy="150" r="32" fill="url(#jarvisInnerNucleus)" />
            <circle cx="150" cy="150" r="14" fill="none" stroke="#E8F1F8" strokeOpacity="0.65" strokeWidth="1" />
            <circle cx="150" cy="150" r="4" fill="#E8F1F8" />
          </g>
        </svg>
      </div>

      {/* Crisp monospace telemetry readout */}
      <div className="mt-2 flex flex-col items-center text-center">
        <span
          className="font-mono text-[10px] font-semibold tracking-[0.22em] uppercase"
          style={{ color: cfg.color }}
        >
          {cfg.label}
        </span>
        <span className="mt-1 font-mono text-[10px] text-ink-secondary">
          {statusText || cfg.sublabel}
        </span>
      </div>
    </div>
  );
}
