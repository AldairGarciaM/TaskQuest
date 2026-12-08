import { defineConfig, devices } from "@playwright/test";

import { BASE_URL, getE2eDatabaseUrl, PORT } from "./tests/e2e/env";

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: [["list"], ["html", { open: "never" }]],
  expect: { timeout: 10_000 },
  use: {
    baseURL: BASE_URL,
    locale: "es-MX",
    timezoneId: "America/Mexico_City",
    contextOptions: { reducedMotion: "reduce" },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"], grepInvert: /@mobile/ },
    { name: "mobile", use: devices["Pixel 7"], grep: /@mobile/ },
  ],
  // Production build: what users get, and no per-route compile times.
  webServer: {
    command: `pnpm build && pnpm exec next start --port ${PORT}`,
    url: `${BASE_URL}/auth/login`,
    timeout: 5 * 60_000,
    env: {
      DATABASE_URL: getE2eDatabaseUrl(),
      NEXTAUTH_URL: BASE_URL,
      NEXTAUTH_SECRET: "e2e-only-secret",
      SMTP_HOST: "",
    },
  },
});
