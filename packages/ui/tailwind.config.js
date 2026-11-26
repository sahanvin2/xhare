/**
 * Xhare UI — Tailwind theme preset.
 *
 * Maps the Xhare design tokens (which live as CSS variables in
 * `src/styles.css`) to Tailwind utility classes so components can be styled
 * with semantic names like `bg-surface`, `text-fg`, and `text-primary`.
 *
 * When the shared `@xhare/config` package ships its Tailwind preset, replace
 * this file's contents with:
 *
 *   module.exports = { presets: [require('@xhare/config/tailwind')] };
 *
 * Consumers MUST include this mapping (or the shared preset) in their own
 * Tailwind config so the utility classes resolve. See README.md.
 */

/** @type {import('tailwindcss').Config} */
module.exports = {
  // Xhare is dark by default with an optional light theme via
  // `[data-theme="light"]` on <html>, so we do not rely on Tailwind's
  // class-based dark variant here.
  darkMode: ['class', '[data-theme="light"]'],
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: {
          DEFAULT: 'var(--surface-1)',
          2: 'var(--surface-2)',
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
      fontSize: {
        '2xs': ['12px', { lineHeight: '16px' }],
        xs: ['13px', { lineHeight: '18px' }],
        sm: ['14px', { lineHeight: '20px' }],
        md: ['15px', { lineHeight: '22px' }],
        base: ['16px', { lineHeight: '24px' }],
        lg: ['18px', { lineHeight: '26px' }],
        xl: ['20px', { lineHeight: '28px' }],
        '2xl': ['24px', { lineHeight: '32px' }],
        '3xl': ['32px', { lineHeight: '40px' }],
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