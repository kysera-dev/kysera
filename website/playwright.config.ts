import { defineConfig } from '@playwright/test';

const port = Number(process.env.LUMEN_TEST_PORT || 4318);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('LUMEN_TEST_PORT must be an integer from 1 to 65535');
}
// An isolated output may be on removable storage. Lumen verifies every file
// and snapshots the generation before opening its socket.
const isolated = Boolean(process.env.LUMEN_OUT_DIR);
export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  retries: 0,
  workers: 1,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1440, height: 1000 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `pnpm exec lumen serve --host 127.0.0.1 --port ${port}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    // Let Lumen release its snapshot of the built site before Playwright exits.
    gracefulShutdown: { signal: 'SIGTERM', timeout: isolated ? 120_000 : 10_000 },
    timeout: isolated ? 15 * 60_000 : 60_000,
  },
});
