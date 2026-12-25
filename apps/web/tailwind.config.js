/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        canvas: '#07090F',
        surface: {
          DEFAULT: '#0C111C',
          elevated: '#111827',
          hover: '#161F33',
        },
        border: {
          subtle: 'rgba(148, 163, 184, 0.12)',
          strong: 'rgba(148, 163, 184, 0.24)',
        },
        accent: {
          cyan: '#22D3EE',
          indigo: '#6366F1',
          emerald: '#10B981',
          amber: '#F59E0B',
          rose: '#F43F5E',
        },
      },
      boxShadow: {
        glow: '0 0 40px -12px rgba(34, 211, 238, 0.35)',
        panel: '0 10px 30px -12px rgba(0, 0, 0, 0.65)',
      },
    },
  },
  plugins: [],
};
