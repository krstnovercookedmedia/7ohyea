import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// The store runs on Pacific time (dispatch cutoffs, dates). Pin the tests to it
// so a result never depends on the clock of the machine running them.
process.env.TZ = 'America/Vancouver';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
  resolve: {
    // Mirror the '@/*' path alias from tsconfig so tests import the same way
    // application code does.
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
});
