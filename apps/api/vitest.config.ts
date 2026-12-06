import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    setupFiles: ["src/test-setup.ts"],
    // Starts Postgres in Docker for the database tests and the API tests.
    globalSetup: ["src/db/global-setup.ts"],
    // The first run pulls the Postgres image.
    hookTimeout: 120_000,
    env: { LOG_LEVEL: "silent" },
  },
});
