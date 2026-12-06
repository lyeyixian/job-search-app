import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type { TestProject } from "vitest/node";

// The same image as compose.yaml.
export const POSTGRES_IMAGE = "pgvector/pgvector:pg18";

let container: StartedPostgreSqlContainer | undefined;

/** Starts one Postgres for the whole test run. Each test file makes its own database in it. */
export async function setup(project: TestProject) {
  container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  project.provide("postgresUrl", container.getConnectionUri());
}

export async function teardown() {
  await container?.stop();
}

declare module "vitest" {
  export interface ProvidedContext {
    postgresUrl: string;
  }
}
