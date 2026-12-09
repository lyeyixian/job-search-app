import { fileURLToPath } from "node:url";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "./schema.js";

export type Database = PostgresJsDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

// The SQL files that drizzle-kit writes. The folder is next to `src/` and next to `dist/`.
const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

/** Opens a pool of connections to Postgres. Call `close` before the process stops. */
export function connect(url: string): { db: Database; close: () => Promise<void> } {
  const sql = postgres(url, { max: 5, onnotice: () => {} });
  return {
    db: drizzle(sql, { schema, casing: "snake_case" }),
    close: () => sql.end({ timeout: 5 }),
  };
}

/** Runs each migration that the database does not have yet. */
export async function migrateDatabase(db: Database): Promise<void> {
  await migrate(db, { migrationsFolder });
}
