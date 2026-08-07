import { defineConfig, devices } from '@playwright/test';

// End-to-end smoke tests.
//
// Kept in ./e2e with a .spec.ts suffix so they can't be picked up by vitest,
// which owns src/**/*.test.ts and runs in a node environment where none of this
// would work.
//
// These run against a real production build rather than `next dev`: dev mode
// hides bundling and server-rendering problems, and the admin panel doesn't even
// hydrate under it in a sandbox because the HMR socket is blocked.
//
// No Supabase credentials are needed. Without them the catalogue falls back to
// the PRODUCTS constant, which makes the run deterministic — and every
// assertion here is deliberately on the pre-submit part of the journey, so
// nothing writes to a database or places a real order.
const PORT = Number(process.env.PW_PORT || 3210);

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],

  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        // Lets a machine with a pre-installed Chromium (this sandbox, some CI
        // images) point at it instead of downloading a second copy.
        launchOptions: process.env.PW_CHROMIUM_PATH
          ? { executablePath: process.env.PW_CHROMIUM_PATH }
          : {},
      },
    },
    {
      // Most traffic is mobile, so the same journey runs at phone width. The
      // layout bugs this project has actually shipped were all mobile-only.
      name: 'mobile',
      use: {
        ...devices['Pixel 7'],
        launchOptions: process.env.PW_CHROMIUM_PATH
          ? { executablePath: process.env.PW_CHROMIUM_PATH }
          : {},
      },
    },
  ],

  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    // Deliberately NOT reuseExistingServer. `next start` resolves chunks from
    // .next lazily, so a server left over from an earlier run keeps serving a
    // build that a later `npm run build` has already overwritten — the chunk
    // hashes it hands the browser no longer exist on disk, nothing hydrates,
    // and almost every test fails for a reason that has nothing to do with the
    // code. That cost a full debugging cycle once; a fresh start costs a second.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
