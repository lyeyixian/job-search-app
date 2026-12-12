import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Local settings for development. Git ignores this file.
if (process.env.NODE_ENV !== "production" && existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const fixtureVault = fileURLToPath(new URL("../../../fixtures/vault", import.meta.url));

// The Postgres of `compose.dev.yaml`. Only for development and the browser tests.
const devDatabase = "postgres://job_search:job_search@localhost:5432/job_search";

export const config = {
  port: Number(process.env.PORT ?? 3001),
  vaultPath: resolve(process.env.VAULT_PATH || fixtureVault),
  logLevel: process.env.LOG_LEVEL ?? "info",
  otlpEndpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT || undefined,
  // Required in production. The Compose file sets it.
  // The command that makes a resume PDF. The API adds the folder of `resume.yaml` and runs it in
  // the vault. See ADR-0036.
  resumeRender: process.env.RESUME_RENDER || "uv run --quiet tools/resume/render.py",
  databaseUrl: process.env.DATABASE_URL || (process.env.NODE_ENV === "production" ? undefined : devDatabase),
};
