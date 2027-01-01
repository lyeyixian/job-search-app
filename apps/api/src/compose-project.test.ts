import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";

// The owner's ask: `pnpm dev` and the image check, `docker compose up --build`, never touch the
// containers or the data of a running app, whatever the name of the folder they run in. The running
// app keeps its project and its data volume.

const repo = fileURLToPath(new URL("../../../", import.meta.url));
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "compose-project-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

interface ComposeConfig {
  name: string;
  services: Record<string, { image?: string; build?: object; ports?: { published: string }[] }>;
  volumes: Record<string, { name: string }>;
}

/** What `docker compose <args>` acts on in a folder with the name `folder` that holds `files`. */
function composeConfig(folder: string, files: string[], args: string[] = []): ComposeConfig {
  const cwd = join(mkdtempSync(join(root, "parent-")), folder);
  mkdirSync(cwd);
  for (const file of files) copyFileSync(join(repo, file), join(cwd, file));
  const config = execFileSync("docker", ["compose", ...args, "config", "--format", "json"], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, COMPOSE_PROJECT_NAME: undefined, COMPOSE_FILE: undefined, WEB_PORT: undefined },
  });
  return JSON.parse(config) as ComposeConfig;
}

// The server has a copy of compose.yaml and no other file of the repo. See server-runbook.md.
const runningApp = () => composeConfig("job-search-app", ["compose.yaml"]);
const clone = (folder: string, args?: string[]) =>
  composeConfig(
    folder,
    readdirSync(repo).filter((file) => /^compose.*\.yaml$/.test(file)),
    args,
  );

const volumes = (config: ComposeConfig) => Object.values(config.volumes).map((volume) => volume.name);
const ports = (config: ComposeConfig) =>
  Object.values(config.services).flatMap((service) => service.ports?.map((port) => port.published) ?? []);
const builtImages = (config: ComposeConfig) =>
  Object.values(config.services).flatMap((service) => (service.build ? [service.image] : []));

it("keeps the development database out of the project of a running app", () => {
  const dev = clone("job-search-app", ["-f", "compose.dev.yaml"]);

  expect(dev.name).not.toBe(runningApp().name);
  expect(clone("another-clone", ["-f", "compose.dev.yaml"]).name).toBe(dev.name);
});

it("keeps the project and the data volume of the running app", () => {
  expect(runningApp().name).toBe("job-search-app");
  expect(volumes(runningApp())).toEqual(["job-search-app_db-data"]);
});

it.each(["job-search-app", "another-clone"])("keeps the image check in the folder %s off a running app", (folder) => {
  const app = runningApp();
  const check = clone(folder);
  const shared = (names: (config: ComposeConfig) => unknown[]) =>
    names(check).filter((name) => names(app).includes(name));

  expect(check.name).not.toBe(app.name);
  expect(shared(volumes)).toEqual([]);
  expect(shared(ports)).toEqual([]);
  // A build under an image name of the running app replaces that app at its next `docker compose up`.
  expect(shared(builtImages)).toEqual([]);
});
