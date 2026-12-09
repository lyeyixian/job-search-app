import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { testStructuredStore } from "../db/test-database.js";
import { VaultStore } from "../vault/store.js";
import { renderProblems, saveResume } from "./resumes.js";

const fixtureVault = fileURLToPath(new URL("../../../../fixtures/vault", import.meta.url));
const RENDER = "uv run --quiet tools/resume/render.py";
const SLUG = "example-co-backend-engineer";

describe("renderProblems", () => {
  // Each output is what the render script of the vault prints for the fault.
  it("names the pages of a resume that does not fit on one page", () => {
    const output =
      "Resume renders to 2 pages; the hard cap is 1. Cut content: drop projects first, then the weakest " +
      "bullets on the oldest entries.";
    expect(renderProblems(output)).toEqual(["The resume is 2 pages. It must fit on 1 page."]);
  });

  it("names the place of each bullet problem", () => {
    const output = [
      "4 bullet problem(s):",
      "  experience.0: has 11 bullets (1-10)",
      "  experience.0.bullets.2: gic#nope (unknown-heading)",
      "  projects.1.bullets.0: ['gic'] (not a string (a [[wikilink]] needs to be written bare))",
      "  experience.1.bullets.0: gic (malformed-ref: no '#')",
    ].join("\n");
    expect(renderProblems(output)).toEqual([
      "Experience 1: has 11 bullets. It must have 1 to 10.",
      "Experience 1, bullet 3: no achievement with this name: gic#nope",
      "Project 2, bullet 1: write the source as plain text, not as a [[wikilink]]",
      "Experience 2, bullet 1: the source gic has no #",
    ]);
  });

  it("names the line of YAML that does not parse", () => {
    const output = [
      "resume.yaml is not valid YAML:",
      "  mapping values are not allowed here",
      '  in "<unicode string>", line 4, column 13:',
      "        title_line: a: b",
      "                ^",
    ].join("\n");
    expect(renderProblems(output)).toEqual(["Line 4: the text is not valid YAML: mapping values are not allowed here"]);
  });

  it("names a key that the template needs", () => {
    const output = 'Typst could not render resume.yaml:\n  error: dictionary does not contain key "title_line"';
    expect(renderProblems(output)).toEqual(["The resume has no title_line. Each resume needs it."]);
  });

  it("gives back an output that it does not know", () => {
    expect(renderProblems("Something new\n")).toEqual(["Something new"]);
  });
});

describe("saveResume", () => {
  const store = new VaultStore(fixtureVault, testStructuredStore());
  let yaml: string;
  beforeAll(async () => {
    await store.load();
    yaml = await readFile(`${fixtureVault}/applications/${SLUG}/resume.yaml`, "utf8");
  });

  it("imports the resumes of the vault one time", async () => {
    const resume = await store.getResume(SLUG);
    expect(resume?.yaml).toBe(yaml);
    expect(new TextDecoder().decode(resume?.pdf.slice(0, 5))).toBe("%PDF-");
    expect(await store.getResume("pine-street-backend-engineer")).toBeNull();
  });

  it("saves the YAML and the PDF that the render script made", async () => {
    const edited = yaml.replace("title_line: Backend Engineer", "title_line: Payments Engineer");
    expect(await saveResume(store, RENDER, SLUG, edited)).toEqual({ ok: true, value: { slug: SLUG } });
    const resume = await store.getResume(SLUG);
    expect(resume?.yaml).toBe(edited);
    expect(new TextDecoder().decode(resume?.pdf)).toContain("Payments Engineer");

    // A second load of the vault does not import the resume of the vault again.
    await store.load();
    expect((await store.getResume(SLUG))?.yaml).toBe(edited);
  });

  it("refuses a resume longer than one page", async () => {
    const before = await store.getResume(SLUG);
    const bullet = "      - text: Cut the build time.\n        source: northwind-software-engineer#cut-build-time\n";
    const long = yaml.replace("    bullets:\n", `    bullets:\n${bullet.repeat(6)}`);
    expect(await saveResume(store, RENDER, SLUG, long)).toEqual({
      ok: false,
      code: "resume_rejected",
      detail: "The resume is 2 pages. It must fit on 1 page.",
    });
    expect(await store.getResume(SLUG)).toEqual(before);
  });

  it("refuses text that is not YAML, with its line", async () => {
    const result = await saveResume(store, RENDER, SLUG, "header:\n  name: [Alex\n");
    expect(result).toMatchObject({ ok: false, code: "resume_rejected" });
    expect(!result.ok && result.detail).toMatch(/^Line \d+: the text is not valid YAML/);
  });

  it("refuses a resume with no title line", async () => {
    const result = await saveResume(store, RENDER, SLUG, yaml.replace(/ {2}title_line: .*\n/, ""));
    expect(result).toEqual({
      ok: false,
      code: "resume_rejected",
      detail: "The resume has no title_line. Each resume needs it.",
    });
  });

  it("refuses an application that does not exist", async () => {
    expect(await saveResume(store, RENDER, "no-such-application", yaml)).toMatchObject({
      ok: false,
      code: "note_not_found",
    });
  });
});

describe("VaultStore.getResume with no database", () => {
  const store = new VaultStore(fixtureVault);
  beforeAll(async () => {
    await store.load();
  });

  it("reads the resume of the vault, and nothing outside it", async () => {
    expect((await store.getResume(SLUG))?.yaml).toContain("Alex Tan");
    expect(await store.getResume("pine-street-backend-engineer")).toBeNull();
    expect(await store.getResume("../../..")).toBeNull();
  });
});
