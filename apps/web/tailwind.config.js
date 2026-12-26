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
        canvas: '#09090B',
        void: '#0F1014',
        surface: {
          DEFAULT: '#111318',
          elevated: '#16181E',
          hover: '#1C1F27',
        },
        core: {
          cyan: '#06B6D4',
          ice: '#67E8F9',
          mint: '#10B981',
          amber: '#F59E0B',
          red: '#F43F5E',
          indigo: '#6366F1',
        },
        ink: {
          primary: '#FFFFFF',
          secondary: '#CBD5E1',
          muted: '#94A3B8',
        },
        line: {
          subtle: 'rgba(255, 255, 255, 0.06)',
          strong: 'rgba(255, 255, 255, 0.14)',
        },
        // Backwards-compatible aliases mapped to Obsidian Glass
        border: {
          subtle: 'rgba(255, 255, 255, 0.06)',
          strong: 'rgba(255, 255, 255, 0.14)',
        },
        accent: {
          cyan: '#06B6D4',
          indigo: '#6366F1',
          emerald: '#10B981',
          amber: '#F59E0B',
          rose: '#F43F5E',
        },
      },
      boxShadow: {
        specular: 'inset 0 1px 0 0 rgba(255, 255, 255, 0.05)',
        glow: '0 0 32px -12px rgba(6, 182, 212, 0.45)',
        'glow-indigo': '0 0 32px -12px rgba(99, 102, 241, 0.45)',
        panel: 'inset 0 1px 0 0 rgba(255, 255, 255, 0.05), 0 10px 30px -18px rgba(0, 0, 0, 0.75)',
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
          '0%, 100%': { opacity: '0.62', transform: 'scale(0.97)' },
          '50%': { opacity: '1', transform: 'scale(1.03)' },
        },
        'signal-wave': {
          '0%': { transform: 'scale(0.86)', opacity: '0.65' },
          '100%': { transform: 'scale(1.36)', opacity: '0' },
        },
        'breathe': {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.45', transform: 'scale(0.85)' },
        },
      },
      animation: {
        'core-spin': 'core-spin 30s linear infinite',
        'core-spin-fast': 'core-spin 6s linear infinite',
        'core-spin-reverse': 'core-spin-reverse 22s linear infinite',
        'core-spin-reverse-fast': 'core-spin-reverse 5s linear infinite',
        'core-pulse': 'core-pulse 3.2s ease-in-out infinite',
        'core-pulse-fast': 'core-pulse 1.1s ease-in-out infinite',
        'signal-wave': 'signal-wave 2.2s ease-out infinite',
        breathe: 'breathe 2.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
