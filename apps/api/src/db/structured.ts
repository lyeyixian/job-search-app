import { and, asc, eq, isNotNull, isNull, lt, or, sql, TransactionRollbackError } from "drizzle-orm";
import type { CompanyRecord, ListingInput, SaveListingsResult, SweepRecord, WatchlistRecord } from "../vault/market.js";
import { slugOf } from "../vault/market.js";
import type { Status } from "../vault/schema.js";
import type {
  ApplicationRecord,
  FitTables,
  ResumeFiles,
  StructuredData,
  StructuredStore,
} from "../vault/structured.js";
import type { Database, Transaction } from "./client.js";
import {
  applications,
  companies,
  fitGaps,
  fitRequirements,
  listingIndexRows,
  listings,
  resumes,
  sweeps,
} from "./schema.js";

// Postgres limits one statement to 65535 parameters. A batch of rows stays far below that.
const BATCH = 500;

// Each write takes this lock, so a save never writes over a status or a scan that a different
// write made while the save ran.
const WRITE_LOCK = 0x6a6f6273;

async function lockWrites(tx: Transaction): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${WRITE_LOCK})`);
}

function watchlistColumns(watchlist: Partial<WatchlistRecord>) {
  const { board, recipe, rendering, needsBrowser, notes, pay, remote, mode } = watchlist;
  return { board, recipe, rendering, needsBrowser, notes, pay, remote, mode };
}

/** Imports the market scan of the vault, one time. Each listing has one row in the index. */
async function importMarket(tx: Transaction, data: StructuredData): Promise<void> {
  await tx.delete(listingIndexRows);
  await tx.delete(sweeps);
  await tx.delete(listings);
  const seen = new Set<string>();
  const rows = data.indexRows.filter(({ company, slug }) => {
    const key = `${company}/${slug}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  await insertAll(
    [...data.companies.values()].map(({ slug, name, lastSwept, watchlist }) => ({
      slug,
      name,
      lastSwept,
      onWatchlist: watchlist !== null,
      ...(watchlist ? watchlistColumns(watchlist) : {}),
    })),
    (batch) => tx.insert(companies).values(batch),
  );
  await insertAll(
    rows.map((row, position) => ({ position, ...row })),
    (batch) => tx.insert(listingIndexRows).values(batch),
  );
  await insertAll(
    [...data.sweeps].flatMap(([company, entries]) => entries.map((entry) => ({ company, ...entry }))),
    (batch) => tx.insert(sweeps).values(batch),
  );
  await insertAll(data.listings, (batch) => tx.insert(listings).values(batch));
}

/** The row of an application. A status that the database owns wins over the one in the record. */
function applicationRow(record: ApplicationRecord, owned: Status | null) {
  const { slug, fields, warnings, detailWarnings, body } = record;
  return {
    slug,
    company: fields.company,
    title: fields.title,
    region: fields.region,
    status: owned ?? fields.status,
    url: fields.url,
    sourceListing: fields["source-listing"],
    captured: fields.captured,
    verdict: fields.verdict,
    direction: fields.direction,
    analyzed: fields.analyzed,
    body,
    // The status in the record does not count once the database owns it.
    warnings: owned ? warnings.filter(({ field }) => field !== "status") : warnings,
    detailWarnings,
  };
}

/**
 * Imports the applications of the vault, one time, with their notes and their fit tables. An
 * application that the database already has keeps its status. See ADR-0027 and ADR-0034.
 */
async function importApplications(tx: Transaction, data: StructuredData): Promise<void> {
  const owned = new Map(
    (
      await tx
        .select({ slug: applications.slug, status: applications.status })
        .from(applications)
        .where(isNotNull(applications.status))
    ).map(({ slug, status }) => [slug, status]),
  );
  await tx.delete(applications);
  await insertAll([...data.applications.values()], (batch) =>
    tx.insert(applications).values(batch.map((record) => applicationRow(record, owned.get(record.slug) ?? null))),
  );
  const tables = [...data.fitTables].filter(([slug]) => data.applications.has(slug));
  await insertAll(
    tables.flatMap(([slug, { requirements }]) =>
      requirements.map((row, position) => ({ applicationSlug: slug, position, ...row })),
    ),
    (batch) => tx.insert(fitRequirements).values(batch),
  );
  await insertAll(
    tables.flatMap(([slug, { gaps }]) => gaps.map((gap, position) => ({ applicationSlug: slug, position, ...gap }))),
    (batch) => tx.insert(fitGaps).values(batch),
  );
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
      await lockWrites(tx);
      // The database owns the applications after their one import. See ADR-0034.
      const [owned] = await tx
        .select({ slug: applications.slug })
        .from(applications)
        .where(isNotNull(applications.body))
        .limit(1);
      if (!owned) await importApplications(tx, data);

      // The database owns the market scan after its first import. See ADR-0028.
      const [company] = await tx.select({ slug: companies.slug }).from(companies).limit(1);
      if (!company) await importMarket(tx, data);
    });
  }

  async saveApplication(record: ApplicationRecord, tables: FitTables | null): Promise<boolean> {
    return this.#db
      .transaction(async (tx) => {
        await lockWrites(tx);
        const [company, listing] = record.fields["source-listing"]?.split("/") ?? [];
        if (company && listing) {
          const linked = await tx
            .update(listingIndexRows)
            .set({ application: record.slug })
            .where(and(eq(listingIndexRows.company, company), eq(listingIndexRows.slug, listing)))
            .returning({ slug: listingIndexRows.slug });
          if (linked.length === 0) {
            tx.rollback();
            return false;
          }
        }
        // An application that exists keeps its status. See ADR-0027.
        const [found] = await tx
          .select({ status: applications.status })
          .from(applications)
          .where(eq(applications.slug, record.slug));
        const row = applicationRow(record, found?.status ?? null);
        // The fit tables go with their application.
        await tx.delete(applications).where(eq(applications.slug, record.slug));
        await tx.insert(applications).values(row);
        if (tables) {
          if (tables.requirements.length > 0) {
            await tx
              .insert(fitRequirements)
              .values(tables.requirements.map((r, position) => ({ applicationSlug: record.slug, position, ...r })));
          }
          if (tables.gaps.length > 0) {
            await tx
              .insert(fitGaps)
              .values(tables.gaps.map((gap, position) => ({ applicationSlug: record.slug, position, ...gap })));
          }
        }
        return true;
      })
      .catch((error: unknown) => {
        // `tx.rollback()` ends the transaction with this error.
        if (error instanceof TransactionRollbackError) return false;
        throw error;
      });
  }

  async setStatus(slug: string, status: Status): Promise<boolean> {
    return this.#db.transaction(async (tx) => {
      await lockWrites(tx);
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

  async importResumes(read: () => Promise<ResumeFiles[]>): Promise<void> {
    await this.#db.transaction(async (tx) => {
      await lockWrites(tx);
      // The database owns the resumes after their one import. See ADR-0036.
      const [owned] = await tx.select({ slug: resumes.applicationSlug }).from(resumes).limit(1);
      if (owned) return;
      await insertAll(await read(), (batch) =>
        tx.insert(resumes).values(batch.map(({ slug, yaml, pdf }) => ({ applicationSlug: slug, yaml, pdf }))),
      );
    });
  }

  async saveResume({ slug, yaml, pdf }: ResumeFiles): Promise<void> {
    await this.#db.transaction(async (tx) => {
      await lockWrites(tx);
      await tx
        .insert(resumes)
        .values({ applicationSlug: slug, yaml, pdf })
        .onConflictDoUpdate({ target: resumes.applicationSlug, set: { yaml, pdf, savedAt: sql`now()` } });
    });
  }

  async getResume(slug: string): Promise<ResumeFiles | null> {
    const [row] = await this.#db.select().from(resumes).where(eq(resumes.applicationSlug, slug));
    return row ? { slug, yaml: row.yaml, pdf: new Uint8Array(row.pdf) } : null;
  }

  async saveListings(company: string, day: string, inputs: ListingInput[]): Promise<SaveListingsResult | null> {
    return this.#db.transaction(async (tx) => {
      await lockWrites(tx);
      const [owner] = await tx.select().from(companies).where(eq(companies.slug, company));
      if (!owner) return null;
      const rows = new Map(
        (await tx.select().from(listingIndexRows).where(eq(listingIndexRows.company, company))).map((row) => [
          row.slug,
          row,
        ]),
      );
      const records = new Set(
        (await tx.select({ slug: listings.slug }).from(listings).where(eq(listings.company, company))).map(
          ({ slug }) => slug,
        ),
      );
      const [{ next } = { next: 0 }] = await tx
        .select({ next: sql<number>`coalesce(max(${listingIndexRows.position}) + 1, 0)::int` })
        .from(listingIndexRows);
      let position = next;
      const result: SaveListingsResult = { added: [], updated: [], skipped: [] };

      for (const input of inputs) {
        const body = input.body?.trim();
        if (!records.has(input.slug)) {
          if (!body) {
            result.skipped.push(input.slug);
            continue;
          }
          // A listing record is written one time and does not change.
          await tx.insert(listings).values({
            company,
            slug: input.slug,
            frontmatter: {
              type: "listing",
              company,
              "board-id": input.boardId ?? null,
              title: input.title,
              url: input.url ?? null,
              region: input.region ?? null,
              "level-hint": input.level,
              "first-seen": day,
            },
            body: `# ${input.title}\n\n${body}`,
          });
          records.add(input.slug);
        }
        const fields = {
          title: input.title,
          level: input.level,
          triage: input.triage,
          reason: input.reason,
          lastSeen: day,
          state: "open" as const,
        };
        const row = rows.get(input.slug);
        if (row) {
          await tx
            .update(listingIndexRows)
            .set({ ...fields, lastSeen: row.lastSeen && row.lastSeen > day ? row.lastSeen : day })
            .where(and(eq(listingIndexRows.company, company), eq(listingIndexRows.slug, input.slug)));
          result.updated.push(input.slug);
        } else {
          await tx.insert(listingIndexRows).values({
            company,
            position: position++,
            companyName: owner.name,
            slug: input.slug,
            ...fields,
            firstSeen: day,
            application: null,
            warnings: [],
          });
          result.added.push(input.slug);
        }
      }
      return result;
    });
  }

  async recordSweep(company: string, day: string, log: string, missing: "closed" | "unknown"): Promise<number | null> {
    return this.#db.transaction(async (tx) => {
      await lockWrites(tx);
      const [owner] = await tx.select({ slug: companies.slug }).from(companies).where(eq(companies.slug, company));
      if (!owner) return null;
      await tx
        .insert(sweeps)
        .values({ company, day, log })
        .onConflictDoUpdate({ target: [sweeps.company, sweeps.day], set: { log } });
      const changed = await tx
        .update(listingIndexRows)
        .set({ state: missing })
        .where(
          and(
            eq(listingIndexRows.company, company),
            eq(listingIndexRows.state, "open"),
            or(isNull(listingIndexRows.lastSeen), lt(listingIndexRows.lastSeen, day)),
          ),
        )
        .returning({ slug: listingIndexRows.slug });
      return changed.length;
    });
  }

  async linkApplication(company: string, slug: string, application: string | null): Promise<boolean> {
    return this.#db.transaction(async (tx) => {
      await lockWrites(tx);
      const changed = await tx
        .update(listingIndexRows)
        .set({ application })
        .where(and(eq(listingIndexRows.company, company), eq(listingIndexRows.slug, slug)))
        .returning({ slug: listingIndexRows.slug });
      return changed.length > 0;
    });
  }

  async saveWatchlist(company: string, change: Partial<WatchlistRecord>): Promise<boolean> {
    return this.#db.transaction(async (tx) => {
      await lockWrites(tx);
      const changed = await tx
        .update(companies)
        .set({ ...watchlistColumns(change), onWatchlist: true })
        .where(eq(companies.slug, company))
        .returning({ slug: companies.slug });
      return changed.length > 0;
    });
  }

  async addCompany(name: string, watchlist: WatchlistRecord): Promise<string | null> {
    return this.#db.transaction(async (tx) => {
      await lockWrites(tx);
      const slug = slugOf(name);
      if (!slug) return null;
      const [taken] = await tx
        .select({ slug: companies.slug })
        .from(companies)
        .where(or(eq(companies.slug, slug), sql`lower(${companies.name}) = lower(${name.trim()})`));
      if (taken) return null;
      await tx.insert(companies).values({ slug, name: name.trim(), onWatchlist: true, ...watchlistColumns(watchlist) });
      return slug;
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
        const companyRows = await tx.select().from(companies).orderBy(asc(companies.slug));
        const listingRows = await tx.select().from(listings).orderBy(asc(listings.company), asc(listings.slug));
        const resumeRows = await tx.select({ slug: resumes.applicationSlug }).from(resumes);

        const records = new Map<string, ApplicationRecord>();
        for (const { slug, sourceListing, warnings, detailWarnings, body, ...fields } of applicationRows) {
          records.set(slug, {
            slug,
            fields: { ...fields, "source-listing": sourceListing },
            warnings,
            detailWarnings,
            body,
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

        const sweepLog = new Map<string, SweepRecord[]>();
        for (const { company, day, log } of sweepRows) {
          sweepLog.set(company, [{ day, log }, ...(sweepLog.get(company) ?? [])]);
        }

        const companyRecords = new Map<string, CompanyRecord>();
        for (const { slug, name, lastSwept, onWatchlist, ...watchlist } of companyRows) {
          companyRecords.set(slug, { slug, name, lastSwept, watchlist: onWatchlist ? watchlist : null });
        }

        return {
          applications: records,
          fitTables,
          indexRows: indexRows.map(({ position: _position, ...row }) => row),
          sweeps: sweepLog,
          companies: companyRecords,
          listings: listingRows,
          resumes: new Set(resumeRows.map(({ slug }) => slug)),
        };
      },
      // One snapshot: a save that runs at the same time is all in or all out.
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  }
}
