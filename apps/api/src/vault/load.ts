import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { applicationNotes, extractApplications, extractFitTables, isPostingPath } from "./applications.js";
import { extractMarket, isMarketPath, marketNotes } from "./market.js";
import { type Note, parseNote } from "./parser.js";
import { extractIndexRows } from "./shortlist.js";
import type { Notes, StructuredData } from "./structured.js";

export type VaultIndex = {
  /** Every parsed note, keyed by its path from the vault root. */
  notes: Map<string, Note>;
  /** The path of every file in the vault, notes and other files, from the vault root. */
  files: Set<string>;
  /** The time that this index was built. */
  loadedAt: Date;
  /** The commit of the vault clone that the index shows. `null` if the vault is not a git clone. */
  commit: string | null;
  /**
   * The structured data of the vault. `loadVault` reads it from the files. The store replaces it
   * with the data that it saved to the database and read back.
   */
  structured: StructuredData;
};

/** Reads the structured data out of the notes. */
export function extractStructured(notes: Notes): StructuredData {
  return {
    applications: extractApplications(notes),
    fitTables: extractFitTables(notes),
    indexRows: extractIndexRows(notes),
    ...extractMarket(notes),
  };
}

async function allFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await allFiles(full)));
    } else {
      files.push(full);
    }
  }
  return files.sort();
}

/** Reads every markdown file below `vaultPath`, records the path of every file, and builds a new index. */
export async function loadVault(vaultPath: string, commit: string | null = null): Promise<VaultIndex> {
  const notes = new Map<string, Note>();
  const files = new Set<string>();
  for (const file of await allFiles(vaultPath)) {
    const path = relative(vaultPath, file).split(sep).join("/");
    files.add(path);
    if (path.endsWith(".md")) {
      notes.set(path, parseNote(path, await readFile(file, "utf8")));
    }
  }
  const structured = extractStructured(notes);
  return { notes: withOwnedNotes(notes, structured), files, loadedAt: new Date(), commit, structured };
}

/**
 * The notes with the notes that the database owns built from `structured`: the market scan
 * (ADR-0028) and, once the database owns them, the applications (ADR-0034). A file of the vault
 * under `search/market/`, or a `posting.md` of an application, then does not count.
 */
export function withOwnedNotes(notes: Notes, structured: StructuredData): Notes {
  const owned = [...structured.applications.values()].some(({ body }) => body !== null);
  const result: Notes = new Map();
  for (const [path, note] of notes) {
    if (isMarketPath(path) || (owned && isPostingPath(path))) continue;
    result.set(path, note);
  }
  for (const [path, note] of marketNotes(structured)) result.set(path, note);
  if (owned) for (const [path, note] of applicationNotes(structured.applications.values())) result.set(path, note);
  return result;
}
