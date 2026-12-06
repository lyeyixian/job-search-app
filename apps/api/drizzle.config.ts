import { defineConfig } from "drizzle-kit";

// `pnpm --filter @job-search/api db:generate` writes a SQL migration for each change to the schema.
// It needs no database.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  casing: "snake_case",
  strict: true,
});
