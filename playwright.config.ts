import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const cachedChromium = join(
  homedir(),
  'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell',
);

const baseURL = 'http://127.0.0.1:4788';

export default defineConfig({
  webServer: {
    command: 'bun tests/e2e-server.ts',
    env: { PORT: '4788' },
    url: baseURL + '/api/health',
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
  },
  testDir: './tests',
  testMatch: /.*\.spec\.ts/,
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    launchOptions: existsSync(cachedChromium)
      ? { executablePath: cachedChromium }
      : {},
  },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium' },
    },
  ],
});
