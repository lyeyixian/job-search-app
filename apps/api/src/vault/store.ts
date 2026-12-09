import { trace } from "@opentelemetry/api";
import { loadVault, readResumes, type VaultIndex, withOwnedNotes } from "./load.js";
import type { Status } from "./schema.js";
import type { ResumeFiles, StructuredStore } from "./structured.js";
import { type SyncResult, syncVault } from "./sync.js";

const tracer = trace.getTracer("job-search-api");

/** Runs one step of a Refresh in a child span of the request. */
async function step<T>(name: string, work: () => Promise<T>): Promise<T> {
  return tracer.startActiveSpan(name, async (span) => {
    try {
      return await work();
    } finally {
      span.end();
    }
  });
}

/**
 * Holds the current vault index. A load builds a new index and swaps it in.
 *
 * With a `StructuredStore`, a load saves the structured data of the vault to it and reads the
 * data back, so the pages show what the database holds. See ADR-0017.
 */
export class VaultStore {
  #index: VaultIndex | null = null;
  #refresh: Promise<VaultIndex & SyncResult> | null = null;
  readonly vaultPath: string;
  readonly #structured: StructuredStore | null;
  // A load and a change of status run one at a time, so an older load never swaps in over a newer status.
  #queue: Promise<unknown> = Promise.resolve();

  constructor(vaultPath: string, structured: StructuredStore | null = null) {
    this.vaultPath = vaultPath;
    this.#structured = structured;
  }

  /** The current index, or null before the first load completes. */
  get index(): VaultIndex | null {
    return this.#index;
  }

  /**
   * Reads the files of the vault as they are and swaps the new index in. No pull. If the save to
   * the database fails, the old index stays and the error goes to the caller.
   */
  load(commit: string | null = null): Promise<VaultIndex> {
    return this.#serial(() => this.#load(commit));
  }

  /**
   * Sets the status of one application in the database and swaps in the index with the new
   * data. See ADR-0027.
   */
  async setStatus(slug: string, status: Status): Promise<"changed" | "not-found" | "not-ready"> {
    const result = await this.write("db.set_status", (structured) => structured.setStatus(slug, status));
    if (result === null) return "not-ready";
    return result ? "changed" : "not-found";
  }

  /**
   * Runs one write on the database, then swaps in the index with the new data. Null if the store
   * has no index yet. The database owns what the write changes, so a load of the vault does not
   * undo it.
   */
  write<T>(name: string, work: (structured: StructuredStore) => Promise<T>): Promise<T | null> {
    return this.#serial(async () => {
      const structured = this.#structured;
      if (!structured) throw new Error("A write needs a database.");
      const current = this.#index;
      if (!current) return null;
      const result = await step(name, () => work(structured));
      const data = await step("db.load", () => structured.load());
      this.#index = { ...current, notes: withOwnedNotes(current.notes, data), structured: data };
      return result;
    });
  }

  /**
   * The tailored resume of one application, or null if it has none. With no database, the store
   * reads it from the vault.
   */
  async getResume(slug: string): Promise<ResumeFiles | null> {
    if (this.#structured) return this.#structured.getResume(slug);
    const index = this.#index;
    // The index lists the resumes of the vault, so a slug cannot name a file outside it.
    if (!index?.structured.resumes.has(slug)) return null;
    const [resume] = await readResumes(
      this.vaultPath,
      new Set([`applications/${slug}/resume.yaml`, `applications/${slug}/resume.pdf`]),
    );
    return resume ?? null;
  }

  #serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(work);
    this.#queue = result.catch(() => undefined);
    return result;
  }

  async #load(commit: string | null): Promise<VaultIndex> {
    const index = await step("vault.parse", () => loadVault(this.vaultPath, commit));
    const structured = this.#structured;
    if (structured) {
      await step("db.save", () => structured.save(index.structured));
      await step("db.import_resumes", () => structured.importResumes(() => readResumes(this.vaultPath, index.files)));
      index.structured = await step("db.load", () => structured.load());
      index.notes = withOwnedNotes(index.notes, index.structured);
    }
    await step("vault.swap", async () => {
      this.#index = index;
    });
    return index;
  }

  /**
   * Pulls the vault clone, then reads the files and swaps the new index in. If the pull or the
   * parse fails, the old index stays and the error goes to the caller. A pull failure is a
   * `VaultPullError`. Two calls at the same time share one pull.
   */
  refresh(): Promise<VaultIndex & SyncResult> {
    this.#refresh ??= (async () => {
      const sync = await step("vault.pull", () => syncVault(this.vaultPath));
      return { ...(await this.load(sync.commit)), ...sync };
    })().finally(() => {
      this.#refresh = null;
    });
    return this.#refresh;
  }
}
