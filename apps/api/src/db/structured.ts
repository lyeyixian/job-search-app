import { asc, eq, isNotNull, sql } from "drizzle-orm";
import type { Status } from "../vault/schema.js";
import type { ApplicationRecord, FitTables, StructuredData, StructuredStore } from "../vault/structured.js";
import type { Database, Transaction } from "./client.js";
import { applications, fitGaps, fitRequirements, listingIndexRows, sweeps } from "./schema.js";

// Postgres limits one statement to 65535 parameters. A batch of rows stays far below that.
const BATCH = 500;

// A save and a change of status take this lock, so a save never writes over a status that a
// change made while the save ran.
const STATUS_LOCK = 0x6a6f6273;

async function lockStatus(tx: Transaction): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${STATUS_LOCK})`);
}

async function insertAll<T>(rows: T[], insert: (batch: T[]) => Promise<unknown>): Promise<void> {
  for (let start = 0; start < rows.length; start += BATCH) await insert(rows.slice(start, start + BATCH));
}

/** Keeps the structured data of the vault in Postgres. */
export class PostgresStructuredStore implements StructuredStore {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  async save(data: StructuredData): Promise<void> {
    await this.#db.transaction(async (tx) => {
      await lockStatus(tx);
      // The database owns the status of an application that it already has. See ADR-0027.
      const owned = new Map(
        (
          await tx
            .select({ slug: applications.slug, status: applications.status })
            .from(applications)
            .where(isNotNull(applications.status))
        ).map(({ slug, status }) => [slug, status]),
      );

      // The fit tables go with their application.
      await tx.delete(applications);
      await tx.delete(listingIndexRows);
      await tx.delete(sweeps);

      await insertAll([...data.applications.values()], (batch) =>
        tx.insert(applications).values(
          batch.map(({ slug, fields, warnings, detailWarnings }) => {
            const status = owned.get(slug);
            return {
              slug,
              company: fields.company,
              title: fields.title,
              region: fields.region,
              status: status ?? fields.status,
              url: fields.url,
              sourceListing: fields["source-listing"],
              captured: fields.captured,
              verdict: fields.verdict,
              direction: fields.direction,
              analyzed: fields.analyzed,
              // The status in the file does not count once the database owns it.
              warnings: status ? warnings.filter(({ field }) => field !== "status") : warnings,
              detailWarnings,
            };
          }),
        ),
      );

      const tables = [...data.fitTables].filter(([slug]) => data.applications.has(slug));
      await insertAll(
        tables.flatMap(([slug, { requirements }]) =>
          requirements.map((row, position) => ({ applicationSlug: slug, position, ...row })),
        ),
        (batch) => tx.insert(fitRequirements).values(batch),
      );
      await insertAll(
        tables.flatMap(([slug, { gaps }]) =>
          gaps.map((gap, position) => ({ applicationSlug: slug, position, ...gap })),
        ),
        (batch) => tx.insert(fitGaps).values(batch),
      );

      await insertAll(
        data.indexRows.map((row, position) => ({ position, ...row })),
        (batch) => tx.insert(listingIndexRows).values(batch),
      );
      await insertAll(
        [...data.sweeps].flatMap(([company, days]) => days.map((day) => ({ company, day }))),
        (batch) => tx.insert(sweeps).values(batch),
      );
    });
  }

  async setStatus(slug: string, status: Status): Promise<boolean> {
    return this.#db.transaction(async (tx) => {
      await lockStatus(tx);
      const [found] = await tx
        .select({ warnings: applications.warnings })
        .from(applications)
        .where(eq(applications.slug, slug));
      if (!found) return false;
      await tx
        .update(applications)
        .set({ status, warnings: found.warnings.filter(({ field }) => field !== "status") })
        .where(eq(applications.slug, slug));
      return true;
    });
  }

  async load(): Promise<StructuredData> {
    return this.#db.transaction(
      async (tx) => {
        const applicationRows = await tx.select().from(applications).orderBy(asc(applications.slug));
        const requirementRows = await tx
          .select()
          .from(fitRequirements)
          .orderBy(asc(fitRequirements.applicationSlug), asc(fitRequirements.position));
        const gapRows = await tx.select().from(fitGaps).orderBy(asc(fitGaps.applicationSlug), asc(fitGaps.position));
        const indexRows = await tx.select().from(listingIndexRows).orderBy(asc(listingIndexRows.position));
        const sweepRows = await tx.select().from(sweeps).orderBy(asc(sweeps.company), asc(sweeps.day));

        const records = new Map<string, ApplicationRecord>();
        for (const { slug, sourceListing, warnings, detailWarnings, ...fields } of applicationRows) {
          records.set(slug, {
            slug,
            fields: { ...fields, "source-listing": sourceListing },
            warnings,
            detailWarnings,
          });
        }

        const fitTables = new Map<string, FitTables>();
        const tablesOf = (slug: string) => {
          const found = fitTables.get(slug) ?? { requirements: [], gaps: [] };
          fitTables.set(slug, found);
          return found;
        };
        for (const { applicationSlug, position: _position, ...row } of requirementRows) {
          tablesOf(applicationSlug).requirements.push(row);
        }
        for (const { applicationSlug, position: _position, ...gap } of gapRows) {
          tablesOf(applicationSlug).gaps.push(gap);
        }

        const sweepDays = new Map<string, string[]>();
        for (const { company, day } of sweepRows) sweepDays.set(company, [day, ...(sweepDays.get(company) ?? [])]);

        return {
          applications: records,
          fitTables,
          indexRows: indexRows.map(({ position: _position, ...row }) => row),
          sweeps: sweepDays,
        };
      },
      // One snapshot: a save that runs at the same time is all in or all out.
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  }
}
