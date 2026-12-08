import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';

export default defineConfig([
  globalIgnores(['vendor/', 'build/', '_site/']),
  js.configs.recommended,
  {
    rules: {
      'no-var': 'error',
      'prefer-const': 'error',
      eqeqeq: ['error', 'smart'],
    },
  },
  { files: ['js/**/*.js', 'tools/previews/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['test/**/*.js', 'tools/**/*.mjs', '*.config.js'], languageOptions: { globals: globals.node } },
]);
