import { defineConfig } from "@playwright/test";
import path from "node:path";

const dataDir = path.resolve("test-results/e2e-data");
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: /.*\.spec\.ts/,
  timeout: 120_000,
  workers: 1, // one analysis at a time, like the app itself
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:3100", viewport: { width: 1280, height: 800 }, trace: "retain-on-failure" },
  globalSetup: "./tests/e2e/global-setup.ts",
  webServer: [
    { command: "node tests/e2e/fixture-server.mjs 4567", url: "http://127.0.0.1:4567/light", reuseExistingServer: false },
    {
      command: "npx next start -p 3100 -H 127.0.0.1",
      url: "http://127.0.0.1:3100",
      reuseExistingServer: false,
      env: { DESIGNDNA_DATA_DIR: dataDir, DESIGNDNA_E2E_FIXTURE: "fixture.test:4567" },
    },
  ],
});
