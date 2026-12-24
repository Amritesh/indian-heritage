import { configDefaults, defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    // The preview suite uses node:test; npm test runs it with its native runner.
    exclude: [...configDefaults.exclude, 'stamp-preview/**'],
    setupFiles: './src/test/setup.ts',
    css: true,
  },
});
