import { getCompany, getListing, type Listing } from "../vault/companies.js";
import type { ListingInput, SaveListingsResult, SweepRecord, WatchlistRecord } from "../vault/market.js";
import type { IndexRow } from "../vault/shortlist.js";
import type { VaultStore } from "../vault/store.js";
import type { Result } from "./applications.js";

// The reads and writes of the market scan: the watchlist, the listings and the sweep log. The
// REST routes, `/scan` and `/fit` use them. See ADR-0028 and ADR-0032.

const notReady = { ok: false, code: "index_not_ready", detail: "The API has no vault index yet." } as const;
const noCompany = (company: string) =>
  ({ ok: false, code: "note_not_found", detail: `The market scan has no company ${company}.` }) as const;

/** What a scan needs to know about a company before it sweeps the job board. */
export type WatchlistView = WatchlistRecord & {
  slug: string;
  name: string;
  /** The newest day of the sweep log. */
  lastSwept: string | null;
  /** The newest entry of the sweep log. A scan compares its recipe with this one. */
  lastSweep: SweepRecord | null;
};

/** The day today on the server, as `YYYY-MM-DD`. */
export function today(): string {
  return new Date().toLocaleDateString("en-CA");
}

const WEB_ADDRESS = /^https?:\/\/\S+$/;

/** The watchlist of one company, or of each company on the watchlist. */
export function getWatchlist(store: VaultStore, company?: string): Result<WatchlistView[]> {
  const index = store.index;
  if (!index) return notReady;
  const views: WatchlistView[] = [];
  for (const record of index.structured.companies.values()) {
    if (company && record.slug !== company) continue;
    const details = getCompany(index, record.slug)?.watchlist;
    if (!details) continue;
    views.push({
      slug: record.slug,
      name: record.name,
      ...details,
      lastSweep: index.structured.sweeps.get(record.slug)?.[0] ?? null,
    });
  }
  if (company && views.length === 0) return noCompany(company);
  return { ok: true, value: views.sort((a, b) => a.name.localeCompare(b.name)) };
}

/** Each listing that the index of a company has, in the order of the triage. */
export function getCompanyListings(store: VaultStore, company: string): Result<IndexRow[]> {
  const index = store.index;
  if (!index) return notReady;
  const found = getCompany(index, company);
  if (!found) return noCompany(company);
  return { ok: true, value: found.listings };
}

/** One listing with its full text. */
export function getListingRecord(store: VaultStore, company: string, slug: string): Result<Listing> {
  const index = store.index;
  if (!index) return notReady;
  const listing = getListing(index, company, slug);
  if (!listing) return { ok: false, code: "note_not_found", detail: `The company ${company} has no listing ${slug}.` };
  return { ok: true, value: listing };
}

/** Adds or updates the listings that a sweep found. */
export async function saveListings(
  store: VaultStore,
  company: string,
  day: string,
  listings: ListingInput[],
): Promise<Result<SaveListingsResult>> {
  const result = await store.write("db.save_listings", (db) => db.saveListings(company, day, listings));
  if (result === null) return store.index ? noCompany(company) : notReady;
  return { ok: true, value: result };
}

/** Adds the entry of a sweep to the sweep log, and closes the open listings that it did not find. */
export async function recordSweep(
  store: VaultStore,
  company: string,
  day: string,
  log: string,
  recipeChanged: boolean,
): Promise<Result<{ changed: number }>> {
  const changed = await store.write("db.record_sweep", (db) =>
    db.recordSweep(company, day, log, recipeChanged ? "unknown" : "closed"),
  );
  if (changed === null) return store.index ? noCompany(company) : notReady;
  return { ok: true, value: { changed } };
}

/** Writes the slug of the application that a listing became. */
export async function linkApplication(
  store: VaultStore,
  company: string,
  slug: string,
  application: string | null,
): Promise<Result<Listing>> {
  const linked = await store.write("db.link_application", (db) => db.linkApplication(company, slug, application));
  if (linked === null) return notReady;
  if (!linked) return { ok: false, code: "note_not_found", detail: `The company ${company} has no listing ${slug}.` };
  return getListingRecord(store, company, slug);
}

const invalidBoard = { ok: false, code: "invalid_board", detail: "The job board must be a web address." } as const;

function validBoard(board: string | undefined): boolean {
  return board === undefined || board === "" || WEB_ADDRESS.test(board);
}

/** Changes the watchlist of a company and returns the new watchlist. */
export async function updateWatchlist(
  store: VaultStore,
  company: string,
  change: Partial<WatchlistRecord>,
): Promise<Result<WatchlistView, "index_not_ready" | "note_not_found" | "invalid_board">> {
  const board = change.board?.trim();
  if (!validBoard(board)) return invalidBoard;
  const saved = await store.write("db.save_watchlist", (db) =>
    db.saveWatchlist(company, board === undefined ? change : { ...change, board }),
  );
  if (saved === null) return notReady;
  if (!saved) return noCompany(company);
  return oneView(store, company);
}

/** Adds a company to the watchlist with the mode `active`. */
export async function addCompany(
  store: VaultStore,
  name: string,
  watchlist: Partial<WatchlistRecord>,
): Promise<Result<WatchlistView, "index_not_ready" | "invalid_board" | "company_exists">> {
  const board = watchlist.board?.trim() ?? "";
  if (!validBoard(board)) return invalidBoard;
  const record: WatchlistRecord = {
    recipe: "",
    rendering: "",
    needsBrowser: false,
    notes: "",
    pay: "",
    remote: "",
    mode: "active",
    ...watchlist,
    board,
  };
  if (!store.index) return notReady;
  const slug = await store.write("db.add_company", (db) => db.addCompany(name, record));
  if (slug === null) {
    return { ok: false, code: "company_exists", detail: `${name.trim()} is already on the watchlist.` };
  }
  const added = oneView(store, slug);
  if (!added.ok) throw new Error(`The new company ${slug} is not in the index.`);
  return added;
}

function oneView(store: VaultStore, company: string): Result<WatchlistView> {
  const views = getWatchlist(store, company);
  if (!views.ok) return views;
  const [view] = views.value;
  return view ? { ok: true, value: view } : noCompany(company);
}
