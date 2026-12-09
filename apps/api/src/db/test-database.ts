import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { inject } from "vitest";
import type { StructuredStore } from "../vault/structured.js";
import { connect, type Database, migrateDatabase } from "./client.js";
import { PostgresStructuredStore } from "./structured.js";

let database: Promise<Database> | undefined;

/**
 * A new, migrated database for the test file that calls this. The test files run at the same
 * time, so each one has its own database in the Postgres of the test run.
 */
export function testDatabase(): Promise<Database> {
  database ??= (async () => {
    const url = new URL(inject("postgresUrl"));
    const name = `test_${randomUUID().replaceAll("-", "")}`;
    const admin = postgres(url.toString(), { max: 1, onnotice: () => {} });
    await admin.unsafe(`CREATE DATABASE ${name}`);
    await admin.end();
    url.pathname = `/${name}`;
    const { db } = connect(url.toString());
    await migrateDatabase(db);
    return db;
  })();
  return database;
}

/** A structured store on the database of this test file. It connects at the first save or load. */
export function testStructuredStore(): StructuredStore {
  const store = testDatabase().then((db) => new PostgresStructuredStore(db));
  return {
    save: async (data) => (await store).save(data),
    load: async () => (await store).load(),
    setStatus: async (slug, status) => (await store).setStatus(slug, status),
    importResumes: async (...args) => (await store).importResumes(...args),
    saveResume: async (...args) => (await store).saveResume(...args),
    getResume: async (...args) => (await store).getResume(...args),
    saveApplication: async (...args) => (await store).saveApplication(...args),
    saveListings: async (...args) => (await store).saveListings(...args),
    recordSweep: async (...args) => (await store).recordSweep(...args),
    linkApplication: async (...args) => (await store).linkApplication(...args),
    saveWatchlist: async (...args) => (await store).saveWatchlist(...args),
    addCompany: async (...args) => (await store).addCompany(...args),
  };
}
