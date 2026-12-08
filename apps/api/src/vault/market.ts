import { splitTitle } from "./experience.js";
import { findLinks, type Note, parseNote } from "./parser.js";
import { checkDay } from "./schema.js";
import type { Triage } from "./shortlist.js";
import { COMPANY_INDEX, INDEX_TITLE } from "./shortlist.js";
import type { IndexRecord, Notes, StructuredData } from "./structured.js";
import { enumValue } from "./table.js";

// The market scan: the watchlist, the listing records, the company indexes and the sweep log.
// The database owns all of it (ADR-0028, ADR-0032). The vault files are read one time, for the
// import into an empty database.

export const MODES = ["active", "watch"] as const;
export type Mode = (typeof MODES)[number];

/** What the watchlist says about one company. */
export type WatchlistRecord = {
  /** The web address of the job board. Can be empty. */
  board: string;
  /** The query parameters that work on the job board, as markdown. */
  recipe: string;
  /** How a sweep gets the results and the bodies, as markdown. */
  rendering: string;
  /** True if a sweep needs a real browser for this job board. */
  needsBrowser: boolean;
  /** The quirks of the company, as markdown. */
  notes: string;
  /** The note about the pay, as markdown. */
  pay: string;
  /** The note about remote work, as markdown. */
  remote: string;
  /** `null` if the value is not `active` or `watch`. */
  mode: Mode | null;
};

/** A company of the market scan. */
export type CompanyRecord = {
  /** The folder of the company in `search/market/`, and the key of the company. */
  slug: string;
  name: string;
  /** The day of the last sweep that the watchlist recorded before the import. */
  lastSwept: string | null;
  /** `null` if the company is not on the watchlist. */
  watchlist: WatchlistRecord | null;
};

/** One listing record: the posting as the first sweep that found it fetched it. */
export type ListingRecord = {
  company: string;
  /** The file name of the record without `.md`. */
  slug: string;
  /** The keys of the record, as `SCHEMA.md` of the vault defines them. */
  frontmatter: Record<string, unknown>;
  /** The posting as markdown, with its title line. */
  body: string;
};

/** One entry of the sweep log of a company. */
export type SweepRecord = {
  day: string;
  /** The entry as markdown, without the day. */
  log: string;
};

export const WATCHLIST = "search/market/watchlist.md";
const MARKET = /^search\/market\//;
const LISTING = /^search\/market\/([^/]+)\/([^/]+)\.md$/;
const ITEM = /^- \*\*([a-z-]+):\*\*\s*(.*)$/;
const WEB_ADDRESS = /https?:\/\/[^\s)>\]]+/;
const SWEEP = /^- \*\*(\d{4}-\d{2}-\d{2})\*\*\s*(?:[-–—]\s*)?(.*)$/;
const NEEDS_BROWSER = /client-rendered|needs? a (real )?browser|in the browser|claude-in-chrome/i;
const NO_BROWSER = /no browser|not need a browser|without a browser/i;

/** The slug of a name: lower case, with `-` between the words. */
export function slugOf(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** True if a note is a file of the market scan. Only the database has these after the import. */
export function isMarketPath(path: string): boolean {
  return MARKET.test(path);
}

type WatchlistSection = { name: string; items: Map<string, string> };

/** Each `##` section of the watchlist with its `- **key:** value` items. */
function watchlistSections(note: Note | undefined): WatchlistSection[] {
  if (!note) return [];
  const sections: WatchlistSection[] = [];
  let section: WatchlistSection | null = null;
  let item: string[] | null = null;
  let lines = new Map<string, string[]>();
  const close = () => {
    if (!section) return;
    for (const [key, value] of lines) section.items.set(key, value.join("\n").trim());
  };
  for (const line of note.body.split("\n")) {
    if (line.startsWith("## ")) {
      close();
      section = { name: line.slice(3).trim(), items: new Map() };
      sections.push(section);
      lines = new Map();
      item = null;
      continue;
    }
    if (!section) continue;
    const match = ITEM.exec(line);
    if (match) {
      item = [match[2] ?? ""];
      lines.set(match[1] ?? "", item);
    } else if (/^\s+\S/.test(line) || line.trim() === "") {
      // A line with an indent continues the item. Two spaces of the indent belong to the list.
      item?.push(line.replace(/^ {2}/, ""));
    } else {
      item = null;
    }
  }
  close();
  return sections;
}

function watchlistRecord(items: Map<string, string>): WatchlistRecord {
  const text = (key: string) => items.get(key) ?? "";
  const boardItem = text("board");
  const board = WEB_ADDRESS.exec(boardItem)?.[0] ?? "";
  // The rest of the board item, such as a mirror of the board, says how to get the results.
  const boardNote = boardItem.replace(board, "").trim();
  const rendering = [boardNote, text("rendering")].filter(Boolean).join("\n");
  return {
    board,
    recipe: text("recipe"),
    rendering,
    needsBrowser: NEEDS_BROWSER.test(text("rendering")) && !NO_BROWSER.test(text("rendering")),
    notes: text("quirks"),
    pay: text("comp"),
    remote: text("remote"),
    mode: enumValue(MODES, text("mode")),
  };
}

/** The entries of the sweep log of a company index, newest first. */
function sweepLog(body: string): SweepRecord[] {
  const entries = new Map<string, string>();
  let inLog = false;
  for (const line of body.split("\n")) {
    if (line.startsWith("## ")) {
      inLog = line.slice(3).trim().toLowerCase() === "sweep log";
      continue;
    }
    if (!inLog) continue;
    const match = SWEEP.exec(line);
    const day = checkDay(match?.[1]);
    if (day) entries.set(day, [entries.get(day), match?.[2]?.trim() ?? ""].filter(Boolean).join(" "));
  }
  return [...entries].map(([day, log]) => ({ day, log })).sort((a, b) => b.day.localeCompare(a.day));
}

function indexName(note: Note, slug: string): string {
  return splitTitle(note.body).title?.replace(INDEX_TITLE, "").trim() || slug;
}

/**
 * The folder of the company that a watchlist heading names. The heading is the name in a company
 * index, or its slug is the folder, or the slug of one part of a heading such as `Name / Other`.
 */
function folderOf(heading: string, indexes: Map<string, string>): string {
  for (const [slug, name] of indexes) if (name === heading) return slug;
  if (indexes.has(slugOf(heading))) return slugOf(heading);
  for (const part of heading.split("/")) if (indexes.has(slugOf(part))) return slugOf(part);
  return slugOf(heading);
}

/** The frontmatter with each date as `YYYY-MM-DD`, so that the database keeps it as it reads it back. */
function plain(frontmatter: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(frontmatter).map(([key, value]) => [
      key,
      value instanceof Date ? value.toISOString().slice(0, 10) : value,
    ]),
  );
}

/** Reads the companies, the listing records and the sweep logs out of the vault files. */
export function extractMarket(notes: Notes): Pick<StructuredData, "companies" | "listings" | "sweeps"> {
  const indexes = new Map<string, string>();
  const sweeps = new Map<string, SweepRecord[]>();
  const listings: ListingRecord[] = [];
  for (const [path, note] of notes) {
    const index = COMPANY_INDEX.exec(path)?.[1];
    if (index) {
      indexes.set(index, indexName(note, index));
      sweeps.set(index, sweepLog(note.body));
      continue;
    }
    const listing = LISTING.exec(path);
    if (listing?.[1] && listing[2] && path !== WATCHLIST) {
      listings.push({
        company: listing[1],
        slug: listing[2],
        frontmatter: plain(note.frontmatter),
        body: note.body.trim(),
      });
    }
  }

  const companies = new Map<string, CompanyRecord>();
  for (const [slug, name] of indexes) companies.set(slug, { slug, name, lastSwept: null, watchlist: null });
  for (const { name, items } of watchlistSections(notes.get(WATCHLIST))) {
    const slug = folderOf(name, indexes);
    if (!slug || companies.get(slug)?.watchlist) continue;
    companies.set(slug, {
      slug,
      name: indexes.get(slug) ?? name,
      lastSwept: checkDay(items.get("last-swept")),
      watchlist: watchlistRecord(items),
    });
  }
  // A listing record of a folder with no index or watchlist entry still has a company.
  for (const { company } of listings) {
    if (!companies.has(company))
      companies.set(company, { slug: company, name: company, lastSwept: null, watchlist: null });
  }
  return { companies, listings, sweeps };
}

function item(key: string, value: string): string {
  const [first = "", ...rest] = value.split("\n");
  return [`- **${key}:** ${first}`, ...rest.map((line) => (line ? `  ${line}` : line))].join("\n");
}

/** The watchlist as markdown, so that its links resolve like the links of a note. */
function watchlistMarkdown(companies: CompanyRecord[]): string {
  const sections = companies.flatMap(({ name, watchlist }) =>
    watchlist
      ? [
          [
            `## ${name}`,
            "",
            item("board", watchlist.board),
            item("quirks", watchlist.notes),
            item("comp", watchlist.pay),
            item("remote", watchlist.remote),
          ].join("\n"),
        ]
      : [],
  );
  return ["# Watchlist", "", ...sections].join("\n\n");
}

/**
 * The notes of the market scan, built from the data. The pages, the links and the warnings read
 * the listing records and the company indexes as notes, as they did when the vault had the files.
 */
export function marketNotes(data: Pick<StructuredData, "companies" | "listings">): Notes {
  const notes: Notes = new Map();
  const companies = [...data.companies.values()].sort((a, b) => a.slug.localeCompare(b.slug));
  for (const { slug, name } of companies) {
    const path = `search/market/${slug}/index.md`;
    const body = `# ${name} - listing index\n`;
    notes.set(path, { path, slug: "index", type: null, frontmatter: {}, body, links: [], revisits: [] });
  }
  for (const listing of data.listings) {
    const path = `search/market/${listing.company}/${listing.slug}.md`;
    notes.set(path, {
      path,
      slug: listing.slug,
      type: typeof listing.frontmatter.type === "string" ? listing.frontmatter.type : null,
      frontmatter: listing.frontmatter,
      body: listing.body,
      links: findLinks(listing.body),
      revisits: [],
    });
  }
  if (companies.some(({ watchlist }) => watchlist)) {
    notes.set(WATCHLIST, parseNote(WATCHLIST, watchlistMarkdown(companies)));
  }
  return notes;
}

/** The rows of the index of one company. */
export function rowsOf(data: StructuredData, company: string): IndexRecord[] {
  return data.indexRows.filter((row) => row.company === company);
}

/** A listing that a sweep found, as a scan saves it. */
export type ListingInput = {
  /** The file name of the record: `<kebab-title>-<board-id>`. */
  slug: string;
  title: string;
  /** The level label from the job board. */
  level: string;
  triage: Triage;
  /** One line that names what decided the triage. */
  reason: string;
  boardId?: string | null | undefined;
  url?: string | null | undefined;
  /** `sg`, `remote` or the slug of a different place. */
  region?: string | null | undefined;
  /** The posting as the job board has it, without the title line. A new listing needs it. */
  body?: string | null | undefined;
};

export type SaveListingsResult = {
  /** The slugs of the listings that the save added. */
  added: string[];
  /** The slugs of the listings that were there, with a new triage, reason and last-seen day. */
  updated: string[];
  /** The slugs of the new listings that had no body. The save skipped them. */
  skipped: string[];
};

/** Writes the market scan. Each write gives the same result if it runs again. */
export interface MarketWriter {
  /** Adds or updates listings that a sweep on `day` found. Null if the company does not exist. */
  saveListings(company: string, day: string, listings: ListingInput[]): Promise<SaveListingsResult | null>;
  /**
   * Adds the entry of a sweep to the sweep log, and sets each open listing that the sweep did
   * not find to `missing`. Returns the number of listings that changed, or null if the company
   * does not exist.
   */
  recordSweep(company: string, day: string, log: string, missing: "closed" | "unknown"): Promise<number | null>;
  /** Writes the slug of an application on the row of a listing. False if the row does not exist. */
  linkApplication(company: string, slug: string, application: string | null): Promise<boolean>;
  /** Changes the watchlist entry of a company. False if the company does not exist. */
  saveWatchlist(company: string, change: Partial<WatchlistRecord>): Promise<boolean>;
  /** Adds a company to the watchlist. Null if a company has the same name or slug. */
  addCompany(name: string, watchlist: WatchlistRecord): Promise<string | null>;
}
