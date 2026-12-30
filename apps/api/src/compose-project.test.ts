import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";

// The owner's ask: `pnpm dev` never touches the containers of a running app, whatever the name of
// the folder it runs in.

const repo = fileURLToPath(new URL("../../../", import.meta.url));
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "compose-project-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/** The project that Docker Compose gives to `file` in a clone in a folder with the name `folder`. */
function projectName(folder: string, file: string): string {
  const clone = join(root, folder);
  mkdirSync(clone, { recursive: true });
  copyFileSync(join(repo, file), join(clone, file));
  const config = execFileSync("docker", ["compose", "-f", join(clone, file), "config", "--format", "json"], {
    encoding: "utf8",
    env: { ...process.env, COMPOSE_PROJECT_NAME: undefined },
  });
  return (JSON.parse(config) as { name: string }).name;
}

it("keeps the development database out of the project of a running app", () => {
  // A clone gets this folder name by default, and so does the folder that runs the app.
  const app = projectName("job-search-app", "compose.yaml");

  expect(projectName("job-search-app", "compose.dev.yaml")).not.toBe(app);
  expect(projectName("another-clone", "compose.dev.yaml")).toBe(projectName("job-search-app", "compose.dev.yaml"));
});
