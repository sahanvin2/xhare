/**
 * @xhare/config/tailwind — shared Tailwind CSS preset.
 *
 * Consume it from an app's tailwind.config.js:
 *
 *   module.exports = {
 *     presets: [require('@xhare/config/tailwind')],
 *     content: ['./src'],
 *   };
 *
 * The preset ships the Xhare dark theme tokens (colors, radii, type, motion,
 * elevation shadows) as `theme.extend` entries so every surface stays
 * on-brand. Apps should still provide their own `content` globs; the empty
 * array here is intentional and should not be relied upon for class scanning.
 */

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [],
  theme: {
    extend: {
      colors: {
        bg: '#000000',
        surface1: '#121212',
        surface2: '#1F1F1F',
        text: '#FFFFFF',
        textMuted: 'rgba(255,255,255,.60)',
        border: 'rgba(255,255,255,.12)',
        primary: '#FE2C55',
        accent: '#25F4EE',
        success: '#20D5A0',
        warning: '#FFB020',
        danger: '#FF3B30',
      },
      borderRadius: {
        sm: '4px',
        md: '8px',
        lg: '16px',
        full: '999px',
      },
      fontFamily: {
        sans: ['Proxima Nova', 'Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      fontSize: {
        xs: '12px',
        sm: '13px',
        base: '14px',
        md: '15px',
        lg: '16px',
        xl: '18px',
        '2xl': '20px',
        '3xl': '24px',
        '4xl': '32px',
      },
      fontWeight: {
        normal: 400,
        medium: 500,
        semibold: 600,
        bold: 700,
      },
      boxShadow: {
        'elevation-1': '0 1px 2px rgba(0,0,0,0.4), 0 1px 3px rgba(0,0,0,0.2)',
        'elevation-2': '0 4px 8px rgba(0,0,0,0.4), 0 2px 4px rgba(0,0,0,0.2)',
        'elevation-3': '0 12px 24px rgba(0,0,0,0.5), 0 4px 8px rgba(0,0,0,0.3)',
        'elevation-4': '0 24px 48px rgba(0,0,0,0.6)',
        'glow-primary': '0 0 0 1px rgba(254,44,85,0.4), 0 8px 24px rgba(254,44,85,0.3)',
        'glow-accent': '0 0 0 1px rgba(37,244,238,0.4), 0 8px 24px rgba(37,244,238,0.3)',
      },
      keyframes: {
        'like-burst': {
          '0%': { transform: 'scale(1)', opacity: '1' },
          '60%': { transform: 'scale(1.4)', opacity: '0.6' },
          '100%': { transform: 'scale(1.4)', opacity: '0' },
        },
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        'spin-slow': {
          to: { transform: 'rotate(360deg)' },
        },
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(16px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'like-burst': 'like-burst 0.5s ease-out forwards',
        marquee: 'marquee 20s linear infinite',
        'spin-slow': 'spin-slow 4s linear infinite',
        'fade-in': 'fade-in 0.3s ease-out',
        'slide-up': 'slide-up 0.3s ease-out',
      },
    },
  },
  plugins: [],
};