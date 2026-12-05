import { defineConfig, devices } from "@playwright/test";

// In CI si prova anche WebKit (il motore di Safari su iPhone/iPad).
const progetti = [
  { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
  { name: "android-chromium", use: { ...devices["Pixel 7"] } },
];
if (process.env.CI) progetti.push({ name: "iphone-webkit", use: { ...devices["iPhone 13"] } });

export default defineConfig({
  testDir: "test/e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:4173/", trace: "off", locale: "it-IT", timezoneId: "Europe/Rome" },
  projects: progetti,
  webServer: { command: "node scripts/serve.mjs 4173", url: "http://localhost:4173/", reuseExistingServer: !process.env.CI },
});
