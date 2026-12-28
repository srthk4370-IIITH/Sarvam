import { defineConfig, devices } from "@playwright/test";

/** The judge's journey, end to end. Local: E2E_URL defaults to the dev server. Deployed:
 *  E2E_URL=https://the-reading-room-336.pages.dev pnpm e2e (needs the demo deployed there).
 *  Uses the Chrome installed on this machine (no browser download). Model calls are real, so timeouts are generous. */
export default defineConfig({
  testDir: "e2e",
  timeout: 150_000,
  expect: { timeout: 60_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_URL ?? "http://localhost:3000", channel: "chrome", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1280, height: 800 } } },
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chrome" } },
  ],
});
