import type { VaultIndex } from "./load.js";
import { type CompanyRecord, MODES, type Mode, slugOf, type WatchlistRecord } from "./market.js";
import { checkDay, checkNote, type Warning } from "./schema.js";
import { type IndexRow, indexRows, type ListingState, type Promotion, type Triage } from "./shortlist.js";
import { splitTitle } from "./experience.js";

export { MODES, type Mode };

/** What the watchlist says about one company. */
export type WatchlistEntry = WatchlistRecord & {
  /** The newest day of the sweep log, or the last sweep that the watchlist recorded. */
  lastSwept: string | null;
};

export type CompanySummary = {
  /** The folder of the company in `search/market/`. */
  slug: string;
  name: string;
  /** `null` if the company is not on the watchlist. */
  mode: Mode | null;
  /** The newest day of the sweep log. `null` if the company has no sweep. */
  lastSwept: string | null;
  /** The number of open listings with the triage `shortlist`. */
  openShortlisted: number;
  /** The number of listings in the company index. */
  listings: number;
};

export type Company = {
  slug: string;
  name: string;
  /** `null` if the company is not on the watchlist. */
  watchlist: WatchlistEntry | null;
  /** The day of each sweep, newest first. */
  sweeps: string[];
  /** Each row of the company index. `shortlist` first, then `maybe`, then `reject`. */
  listings: IndexRow[];
};

export type Listing = {
  company: string;
  companyName: string;
  slug: string;
  title: string;
  /** `sg`, `remote` or the slug of a different place. */
  region: string | null;
  level: string;
  firstSeen: string | null;
  /** The web address of the listing on the job board. */
  url: string | null;
  /** The fields of the row in the company index. `null` if the index has no row for the listing. */
  triage: Triage | null;
  reason: string;
  lastSeen: string | null;
  state: ListingState | null;
  application: Promotion | null;
  /** The text of the listing as markdown, without the title line. */
  body: string;
  /** Each field of the listing record that breaks the vault's rules. */
  warnings: Warning[];
};

function lastSwept(index: VaultIndex, company: CompanyRecord): string | null {
  return index.structured.sweeps.get(company.slug)?.[0]?.day ?? company.lastSwept;
}

function entryOf(index: VaultIndex, company: CompanyRecord): WatchlistEntry | null {
  return company.watchlist ? { ...company.watchlist, lastSwept: lastSwept(index, company) } : null;
}

/**
 * The folder of the company that a text names, or null if the market scan has no such company.
 * The text is the name of a company, or its slug is the folder, or the slug of one part of a name
 * such as `Name / Other name` is the folder. Upper case and lower case are the same.
 */
export function companyOf(index: VaultIndex, name: string): string | null {
  const companies = [...index.structured.companies.values()];
  const wanted = name.trim().toLowerCase();
  if (!wanted) return null;
  const found =
    companies.find((company) => company.name.toLowerCase() === wanted) ??
    companies.find((company) => company.slug === slugOf(wanted)) ??
    companies.find((company) => wanted.split("/").some((part) => slugOf(part) === company.slug));
  return found?.slug ?? null;
}

/** Each company of the market scan, in the order of the names. */
export function getCompanies(index: VaultIndex): CompanySummary[] {
  const rows = indexRows(index);
  return [...index.structured.companies.values()]
    .map((company) => {
      const own = rows.filter((row) => row.company === company.slug);
      return {
        slug: company.slug,
        name: company.name,
        mode: company.watchlist?.mode ?? null,
        lastSwept: lastSwept(index, company),
        openShortlisted: own.filter((row) => row.triage === "shortlist" && row.state === "open").length,
        listings: own.length,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug));
}

const TRIAGE_ORDER: Record<string, number> = { shortlist: 0, maybe: 1, reject: 2 };
const STATE_ORDER: Record<string, number> = { open: 0, unknown: 1, closed: 2 };

/** `shortlist`, `maybe`, a triage that the rules do not permit, then `reject`. Open listings first, then the newest. */
function byTriageThenNewest(a: IndexRow, b: IndexRow): number {
  return (
    (TRIAGE_ORDER[a.triage ?? ""] ?? 1.5) - (TRIAGE_ORDER[b.triage ?? ""] ?? 1.5) ||
    (STATE_ORDER[a.state ?? ""] ?? 1) - (STATE_ORDER[b.state ?? ""] ?? 1) ||
    (b.firstSeen ?? "").localeCompare(a.firstSeen ?? "") ||
    a.title.localeCompare(b.title) ||
    a.slug.localeCompare(b.slug)
  );
}

/** One company with each row of its index, or null if the market scan has no such company. */
export function getCompany(index: VaultIndex, slug: string): Company | null {
  const company = index.structured.companies.get(slug);
  if (!company) return null;
  return {
    slug,
    name: company.name,
    watchlist: entryOf(index, company),
    sweeps: (index.structured.sweeps.get(slug) ?? []).map(({ day }) => day),
    listings: indexRows(index)
      .filter((row) => row.company === slug)
      .sort(byTriageThenNewest),
  };
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** One listing record with the row of its company index, or null if the vault has no such record. */
export function getListing(index: VaultIndex, company: string, slug: string): Listing | null {
  const note = slug === "index" ? undefined : index.notes.get(`search/market/${company}/${slug}.md`);
  if (!note) return null;
  const row = indexRows(index).find((candidate) => candidate.company === company && candidate.slug === slug);
  const { title, body } = splitTitle(note.body);
  const { frontmatter } = note;
  const url = text(frontmatter.url);
  return {
    company,
    companyName:
      row?.companyName ?? index.structured.companies.get(company)?.name ?? company,
    slug,
    title: text(frontmatter.title) ?? title ?? row?.title ?? slug,
    region: text(frontmatter.region),
    level: text(frontmatter["level-hint"]) ?? row?.level ?? "",
    firstSeen: checkDay(frontmatter["first-seen"]) ?? row?.firstSeen ?? null,
    // Only a web address can become a link on the page.
    url: url && /^https?:\/\//.test(url) ? url : null,
    triage: row?.triage ?? null,
    reason: row?.reason ?? "",
    lastSeen: row?.lastSeen ?? null,
    state: row?.state ?? null,
    application: row?.application ?? null,
    body,
    warnings: checkNote("listing", frontmatter),
  };
}
