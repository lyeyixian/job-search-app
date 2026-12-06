import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { extractApplications, extractFitTables } from "./applications.js";
import { extractSweeps } from "./companies.js";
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
    sweeps: extractSweeps(notes),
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
  return { notes, files, loadedAt: new Date(), commit, structured: extractStructured(notes) };
}
