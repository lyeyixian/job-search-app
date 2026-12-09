import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { VaultStore } from "../vault/store.js";
import type { Result } from "./applications.js";

const run = promisify(execFile);

/** The longest time that one render can take. The first `uv run` installs Typst. */
const RENDER_TIMEOUT_MS = 180_000;

type ResumeCode = "index_not_ready" | "note_not_found" | "resume_not_found";

const notReady = { ok: false, code: "index_not_ready", detail: "The API has no vault index yet." } as const;

function noApplication(slug: string) {
  return { ok: false, code: "note_not_found", detail: `No application has the slug ${slug}.` } as const;
}

/** The `resume.yaml` of one application, as the render script of the vault last made it. */
export async function getResumeText(store: VaultStore, slug: string): Promise<Result<string, ResumeCode>> {
  const index = store.index;
  if (!index) return notReady;
  if (!index.structured.applications.has(slug)) return noApplication(slug);
  const resume = await store.getResume(slug);
  if (!resume) return { ok: false, code: "resume_not_found", detail: `The application ${slug} has no resume.` };
  return { ok: true, value: resume.yaml };
}

/** What the render script printed when it refused a resume. */
export class RenderRefused extends Error {}

/**
 * Runs the render script of the vault on `yaml` in a temporary folder, and returns the PDF. The
 * script runs the bullet check against the vault clone of the API, and the one-page cap. See
 * ADR-0036. Throws `RenderRefused` with the output of the script if it writes no PDF.
 */
export async function renderResume(vaultPath: string, command: string, yaml: string): Promise<Uint8Array> {
  const folder = await mkdtemp(join(tmpdir(), "resume-"));
  try {
    await writeFile(join(folder, "resume.yaml"), yaml, "utf8");
    const [program = "", ...args] = command.split(/\s+/).filter(Boolean);
    try {
      await run(program, [...args, folder], { cwd: vaultPath, timeout: RENDER_TIMEOUT_MS });
    } catch (error) {
      const output = (error as { stderr?: unknown }).stderr;
      // A script that exits with an error explains why. A missing program does not.
      if (typeof output === "string" && output.trim()) throw new RenderRefused(output);
      throw error;
    }
    return new Uint8Array(await readFile(join(folder, "resume.pdf")));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

const SECTIONS: Record<string, string> = { experience: "Experience", projects: "Project" };

function place(section: string, entry: string, bullet?: string): string {
  const name = `${SECTIONS[section] ?? section} ${Number(entry) + 1}`;
  return bullet === undefined ? name : `${name}, bullet ${Number(bullet) + 1}`;
}

function bulletProblem(line: string): string {
  const count = /^(\w+)\.(\d+): has (\d+) bullets \((\d+)-(\d+)\)$/.exec(line);
  if (count) {
    const [, section = "", entry = "", has, , max] = count;
    return `${place(section, entry)}: has ${has} bullets. It must have 1 to ${max}.`;
  }
  const source = /^(\w+)\.(\d+)\.bullets\.(\d+): (.*) \(([^()]*(?:\([^()]*\))?[^()]*)\)$/.exec(line);
  if (source) {
    const [, section = "", entry = "", bullet = "", ref, reason = ""] = source;
    const why = reason.startsWith("not a string")
      ? "write the source as plain text, not as a [[wikilink]]"
      : reason.startsWith("malformed-ref")
        ? `the source ${ref} has no #`
        : `no achievement with this name: ${ref}`;
    return `${place(section, entry, bullet)}: ${why}`;
  }
  return line;
}

/**
 * The problems in the output of the render script, in the words of the feature spec
 * `edit-a-resume`. An output that the script does not print today comes back as it is.
 */
export function renderProblems(output: string): string[] {
  const text = output.trim();
  const pages = /Resume renders to (\d+) pages; the hard cap is (\d+)\./.exec(text);
  if (pages) return [`The resume is ${pages[1]} pages. It must fit on ${pages[2]} page.`];

  const bullets = /^\d+ bullet problem\(s\):\n([\s\S]*)$/.exec(text);
  if (bullets) {
    return (bullets[1] ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map(bulletProblem);
  }

  const yaml = /^resume\.yaml is not valid YAML:\n([\s\S]*)$/.exec(text);
  if (yaml) {
    const detail = yaml[1] ?? "";
    const last = [...detail.matchAll(/line (\d+), column (\d+)/g)].at(-1);
    // PyYAML prints the problem, then the place with a copy of the line. Keep the problem.
    const lines = detail.split("\n").map((line) => line.trim());
    const placeAt = lines.findLastIndex((line) => line.startsWith("in "));
    const problem = (placeAt === -1 ? lines : lines.slice(0, placeAt)).filter(Boolean).at(-1);
    const where = last ? `Line ${last[1]}` : "The resume text";
    return [`${where}: the text is not valid YAML${problem ? `: ${problem}` : "."}`];
  }

  if (text.startsWith("resume.yaml must be a mapping")) {
    return ["The resume text must be a mapping of keys, such as header and summary."];
  }

  const typst = /^Typst could not render resume\.yaml:\n([\s\S]*)$/.exec(text);
  if (typst) {
    const detail = (typst[1] ?? "").trim();
    const key = /dictionary does not contain key "([^"]+)"/.exec(detail);
    if (key) return [`The resume has no ${key[1]}. Each resume needs it.`];
    return [`The resume cannot be made: ${detail}`];
  }

  return [text];
}

export type SavedResume = { slug: string };

/**
 * Makes the resume of one application from `yaml` with the render script of the vault, and saves
 * the YAML and the PDF together. A resume that the script refuses is not saved, and the result has
 * each problem, one for each line of `detail`. See ADR-0036.
 */
export async function saveResume(
  store: VaultStore,
  renderCommand: string,
  slug: string,
  yaml: string,
): Promise<Result<SavedResume, ResumeCode | "resume_rejected">> {
  const index = store.index;
  if (!index) return notReady;
  if (!index.structured.applications.has(slug)) return noApplication(slug);
  let pdf: Uint8Array;
  try {
    pdf = await renderResume(store.vaultPath, renderCommand, yaml);
  } catch (error) {
    if (!(error instanceof RenderRefused)) throw error;
    return { ok: false, code: "resume_rejected", detail: renderProblems(error.message).join("\n") };
  }
  const saved = await store.write("db.save_resume", (structured) => structured.saveResume({ slug, yaml, pdf }));
  if (saved === null) return notReady;
  return { ok: true, value: { slug } };
}
