// @ts-check
import tseslint from '@typescript-eslint/eslint-plugin'
import tsparser from '@typescript-eslint/parser'

export default [
  {
    ignores: ['**/dist/**', '**/dist-demo/**', '**/node_modules/**', '**/.expo/**', '**/build/**'],
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // `_`-prefixed names are the codebase's "deliberately unused" marker —
      // e.g. `const { embedding: _embedding, ...rest }` to omit a field, or a
      // compile-time-only type alias — not just for arguments.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  // Mel, 2026-10-11 — no field hidden by the keyboard, now and in every
  // future screen; a password always with its 👁. The phone app's fields go
  // through TextField / PasswordField and its modals through KeyboardModal
  // (src/components/ui/), which keep the focused field above the keyboard.
  {
    files: ['apps/mobile/**/*.tsx', 'apps/mobile/**/*.ts'],
    ignores: ['apps/mobile/src/components/ui/**'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react-native',
              importNames: ['TextInput', 'Modal'],
              allowTypeImports: true,
              message:
                'Use TextField / PasswordField (ui/TextField) and KeyboardModal (ui/Keyboard): they keep the field above the keyboard.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='secureTextEntry']",
          message: 'Use PasswordField (ui/TextField): a password can be shown with its 👁.',
        },
      ],
    },
  },
]
