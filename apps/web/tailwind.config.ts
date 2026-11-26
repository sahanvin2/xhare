import type { Config } from 'tailwindcss';

const preset = require('@xhare/config/tailwind') as Config;

/**
 * Xhare web Tailwind theme.
 *
 * The `@xhare/config/tailwind` preset supplies the type scale, weights,
 * shadows, and keyframes. On top of it we map the semantic color tokens to
 * their CSS variables (the same mapping the `@xhare/ui` package documents) so
 * utility classes like `bg-surface`, `text-fg`, `border-line`, and
 * `text-primary` resolve against the runtime theme.
 */
const config: Config = {
  presets: [preset],
  darkMode: ['class', '[data-theme="light"]'],
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
    '../../packages/ui/src/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: {
          DEFAULT: 'var(--surface-1)',
          1: 'var(--surface-1)',
          2: 'var(--surface-2)',
          3: 'var(--surface-3)',
        },
        fg: 'var(--text)',
        muted: 'var(--text-muted)',
        line: 'var(--border)',
        primary: 'var(--primary)',
        accent: 'var(--accent)',
        success: 'var(--success)',
        warning: 'var(--warning)',
        danger: 'var(--danger)',
      },
      fontFamily: {
        sans: ['var(--font)'],
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        full: 'var(--radius-full)',
      },
    },
  },
  plugins: [],
};

export default config;