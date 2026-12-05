import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  use: {
    baseURL: "http://localhost:8123",
    viewport: { width: 390, height: 844 }
  },
  webServer: {
    command: "node server.js",
    env: { PORT: "8123", GEMINI_API_KEY: "" },
    url: "http://localhost:8123/api/health",
    reuseExistingServer: !process.env.CI
  }
});
