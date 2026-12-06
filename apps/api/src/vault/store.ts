import { trace } from "@opentelemetry/api";
import { loadVault, type VaultIndex } from "./load.js";
import type { Status } from "./schema.js";
import type { StructuredStore } from "./structured.js";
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
  setStatus(slug: string, status: Status): Promise<"changed" | "not-found" | "not-ready"> {
    return this.#serial(async () => {
      const structured = this.#structured;
      if (!structured) throw new Error("A change of status needs a database.");
      const current = this.#index;
      if (!current) return "not-ready";
      if (!(await step("db.set_status", () => structured.setStatus(slug, status)))) return "not-found";
      const data = await step("db.load", () => structured.load());
      this.#index = { ...current, structured: data };
      return "changed";
    });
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
      index.structured = await step("db.load", () => structured.load());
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
