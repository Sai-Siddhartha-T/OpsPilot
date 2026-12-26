import { cn } from '@/lib/utils';

/**
 * Redesigned OpsPilot geometric aerospace command emblem:
 * - Faceted hexagonal outer crystal frame
 * - Precision orbital pilot aperture / navigation delta chevron
 * - Luminous cyan -> ice -> indigo core beacon
 * Pure inline SVG for razor-sharp rendering at any DPI or size.
 */
export function OpsPilotLogo({ className, size = 28, idPrefix = 'opspilot-logo' }) {
  const ringGrad = `${idPrefix}-ring`;
  const coreGrad = `${idPrefix}-core`;
  const wingGrad = `${idPrefix}-wing`;
  const glowId = `${idPrefix}-glow`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('shrink-0', className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={ringGrad} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E0F2FE" />
          <stop offset="38%" stopColor="#38BDF8" />
          <stop offset="72%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
        <linearGradient id={wingGrad} x1="16" y1="14" x2="48" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="48%" stopColor="#7DD3FC" />
          <stop offset="100%" stopColor="#818CF8" />
        </linearGradient>
        <radialGradient id={coreGrad} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="45%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
        </radialGradient>
        <filter id={glowId} x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur stdDeviation="2.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Outer faceted crystal hexagon */}
      <polygon
        points="32,3 57,17.5 57,46.5 32,61 7,46.5 7,17.5"
        stroke={`url(#${ringGrad})`}
        strokeWidth="2.4"
        fill="rgba(14, 28, 56, 0.25)"
      />

      {/* Precision inner orbital ring */}
      <circle
        cx="32"
        cy="32"
        r="19.5"
        stroke={`url(#${ringGrad})`}
        strokeWidth="1.2"
        strokeDasharray="6 4"
        opacity="0.72"
      />

      {/* Corner calibration ticks */}
      <path
        d="M32 7.5V12.5M32 51.5V56.5M11 20L15.2 22.4M48.8 41.6L53 44M53 20L48.8 22.4M15.2 41.6L11 44"
        stroke="#BAE6FD"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.75"
      />

      {/* Aerospace pilot delta chevron */}
      <path
        d="M32 14L46.5 42.5L32 35.2L17.5 42.5L32 14Z"
        stroke={`url(#${wingGrad})`}
        strokeWidth="2.1"
        strokeLinejoin="round"
        fill="rgba(56, 189, 248, 0.18)"
        filter={`url(#${glowId})`}
      />

      {/* Inner horizon cut */}
      <path
        d="M32 14L32 35.2"
        stroke="#FFFFFF"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.85"
      />

      {/* Luminous navigation core beacon */}
      <circle cx="32" cy="34.5" r="7.5" fill={`url(#${coreGrad})`} opacity="0.55" />
      <circle cx="32" cy="34.5" r="2.6" fill="#FFFFFF" />
    </svg>
  );
}
