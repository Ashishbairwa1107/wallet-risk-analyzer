/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      colors: {
        brand: {
          bg: 'var(--bg-canvas)',
          surface: 'var(--bg-surface)',
          card: 'var(--bg-elevated)',
          border: 'var(--border-subtle)',
          accent: '#38BDF8',
          teal: '#14B8A6',
          success: '#22C55E',
          warning: '#F59E0B',
          danger: '#EF4444',
          text: 'var(--text-primary)',
          muted: 'var(--text-muted)',
        },
      },
      boxShadow: {
        card: '0 1px 3px 0 rgb(15 23 42 / 0.05), 0 1px 2px -1px rgb(15 23 42 / 0.04)',
        'card-hover': '0 10px 25px -5px rgb(15 23 42 / 0.08), 0 4px 10px -6px rgb(15 23 42 / 0.04)',
        'card-dark': '0 4px 20px -4px rgb(2 6 23 / 0.55)',
      },
    },
  },
  plugins: [],
};
