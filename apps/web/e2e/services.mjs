// @ts-check
import { execFileSync } from "node:child_process";
import { join } from "node:path";

// The services that the browser tests start for themselves. `playwright.config.ts` starts them.
// JavaScript, because Node runs `start-database.mjs` with no build. TypeScript would need
// `allowImportingTsExtensions`, and Orval then writes the API client of the app differently.

/** Not the ports of `pnpm dev` or of `compose.yaml`, so that the tests can run beside an app. */
export const PORTS = { web: 3100, api: 3101, database: 3102 };

export const WEB_URL = `http://localhost:${PORTS.web}`;
export const API_URL = `http://localhost:${PORTS.api}`;
export const DATABASE_URL = `postgres://job_search:job_search@localhost:${PORTS.database}/job_search`;

/**
 * Compose names a project after its folder. A clone in a folder with the name `job-search-app` would
 * share the project of a running app, and its database, so the tests give a name of their own.
 */
const COMPOSE_PROJECT = "job-search-app-e2e";
export const DATABASE_CONTAINER = `${COMPOSE_PROJECT}-db-1`;

// Playwright runs in apps/web.
const composeFile = join(process.cwd(), "../../compose.dev.yaml");

/**
 * Runs `docker compose` on the database of the tests, and on no other.
 * @param {string[]} args
 */
export function compose(...args) {
  execFileSync("docker", ["compose", "--progress", "quiet", "-p", COMPOSE_PROJECT, "-f", composeFile, ...args], {
    env: { ...process.env, DEV_DB_PORT: String(PORTS.database) },
  });
}

/**
 * Changes the database of the tests directly, for what the app has no action for.
 * @param {string} sql
 */
export function psql(sql) {
  compose("exec", "-T", "db", "psql", "-U", "job_search", "-c", sql);
}
