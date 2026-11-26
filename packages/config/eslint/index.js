/**
 * @xhare/config/eslint — shared ESLint configuration.
 *
 * Legacy (.eslintrc-style) shareable config. Consume from an app's
 * `.eslintrc.js`:
 *
 *   module.exports = { root: true, extends: ['@xhare/config/eslint'] };
 *
 * Enables TypeScript-aware linting (via @typescript-eslint), Next.js
 * core-web-vitals, Turborepo best practices, and Prettier (listed last so it
 * turns off any formatting rules that would otherwise conflict).
 */

/** @type {import('eslint').Linter.Config} */
module.exports = {
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
  },
  env: {
    browser: true,
    node: true,
    es2022: true,
  },
  extends: [
    'eslint:recommended',
    'next/core-web-vitals',
    'plugin:@typescript-eslint/recommended',
    'turbo',
    'prettier',
  ],
};