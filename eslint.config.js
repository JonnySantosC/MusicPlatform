import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // dist = build output, src-tauri = Rust/Tauri toolchain (target/ contains
  // machine-generated codegen assets that are not our source and cannot be
  // parsed by ESLint). gen/ holds Tauri's generated schemas.
  globalIgnores(['dist', 'dist-next', 'release', 'android', 'src-tauri']),
  {
    // The local server, scripts and service worker run outside the React app.
    files: ['**/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
    rules: {
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
  },
  {
    files: ['public/sw.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.serviceworker },
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      // Empty catch blocks are intentional all over the app (best-effort
      // localStorage, media session, stream cleanup). They swallow and move on.
      'no-empty': ['error', { allowEmptyCatch: true }],
      // Leading-underscore names mean "deliberately unused" (callback shapes).
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      // This new v7 rule flags standard fetch-on-mount / derived-state
      // patterns that work correctly here. The app does not use React
      // Compiler, so keep it off instead of refactoring working code.
      'react-hooks/set-state-in-effect': 'off',
    },
  },
])