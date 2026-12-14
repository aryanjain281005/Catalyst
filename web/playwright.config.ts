import { defineConfig } from "@playwright/test";

/** Set SMOKE_URL to test a deployed site. Without it, this builds and starts the keyless demo. */
const url = process.env.SMOKE_URL;
const PORT = 3100;

export default defineConfig({
  testDir: "e2e",
  timeout: 180_000,
  retries: 0,
  reporter: "list",
  use: { baseURL: url ?? `http://localhost:${PORT}`, channel: "chrome", trace: "retain-on-failure" },
  ...(!url && {
    webServer: {
      command: `npx next build && npx next start -p ${PORT}`,
      port: PORT,
      timeout: 240_000,
      env: { APP_MODE: "demo", GEMINI_API_KEY: "", GROQ_API_KEY: "", ML_SERVICE_URL: "http://127.0.0.1:1" },
    },
  }),
});
