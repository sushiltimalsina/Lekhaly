import { defineConfig, devices } from "@playwright/test";

const reportWebPort = process.env.REPORT_WEB_PORT || "3100";
const reportWebUrl = `http://127.0.0.1:${reportWebPort}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: reportWebUrl,
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"]
  },
  webServer: {
    command: `pnpm dev --hostname 127.0.0.1 --port ${reportWebPort}`,
    env: {
      ...process.env,
      NODE_OPTIONS: "--max-old-space-size=1536",
      NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:3100/v1"
    },
    url: `${reportWebUrl}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000
  }
});
