/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: '#05080D',
        void: '#090F18',
        surface: {
          DEFAULT: '#0C1420',
          elevated: '#101B28',
          hover: '#142233',
        },
        core: {
          cyan: '#35D7FF',
          ice: '#8AE7FF',
          mint: '#55E6C1',
          amber: '#FFB547',
          red: '#FF5263',
        },
        ink: {
          primary: '#E8F1F8',
          secondary: '#8293A6',
          muted: '#46596D',
        },
        line: {
          subtle: 'rgba(104, 184, 220, 0.14)',
          strong: 'rgba(104, 184, 220, 0.28)',
        },
        // Backwards-compatible aliases mapped to the new aerospace palette
        border: {
          subtle: 'rgba(104, 184, 220, 0.14)',
          strong: 'rgba(104, 184, 220, 0.28)',
        },
        accent: {
          cyan: '#35D7FF',
          indigo: '#35D7FF',
          emerald: '#55E6C1',
          amber: '#FFB547',
          rose: '#FF5263',
        },
      },
      boxShadow: {
        glow: '0 0 36px -10px rgba(53, 215, 255, 0.35)',
        'glow-mint': '0 0 28px -10px rgba(85, 230, 193, 0.35)',
        panel: '0 12px 32px -18px rgba(0, 0, 0, 0.85)',
      },
      keyframes: {
        'core-spin': {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        },
        'core-spin-reverse': {
          '0%': { transform: 'rotate(360deg)' },
          '100%': { transform: 'rotate(0deg)' },
        },
        'core-pulse': {
          '0%, 100%': { opacity: '0.55', transform: 'scale(0.96)' },
          '50%': { opacity: '1', transform: 'scale(1.04)' },
        },
        'signal-wave': {
          '0%': { transform: 'scale(0.85)', opacity: '0.75' },
          '100%': { transform: 'scale(1.38)', opacity: '0' },
        },
      },
      animation: {
        'core-spin': 'core-spin 28s linear infinite',
        'core-spin-fast': 'core-spin 6s linear infinite',
        'core-spin-reverse': 'core-spin-reverse 20s linear infinite',
        'core-spin-reverse-fast': 'core-spin-reverse 5s linear infinite',
        'core-pulse': 'core-pulse 3.2s ease-in-out infinite',
        'core-pulse-fast': 'core-pulse 1.1s ease-in-out infinite',
        'signal-wave': 'signal-wave 2.2s ease-out infinite',
      },
    },
  },
  plugins: [],
};
