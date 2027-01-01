import type { Processor } from "unified";
import { describe, expect, it, vi } from "vitest";
import { findLinks, findRevisits, parseNote } from "./parser.js";

/** Records each text that the markdown parser reads. The real parser still reads it. */
const readAsMarkdown = vi.hoisted(() => vi.fn<(text: string) => void>());

vi.mock("remark-parse", async (importOriginal) => {
  const real = await importOriginal<typeof import("remark-parse")>();
  return {
    default: function (this: Processor) {
      real.default.call(this as never, undefined as never);
      const parse = this.parser as (...args: unknown[]) => unknown;
      this.parser = ((text: string, ...rest: unknown[]) => {
        readAsMarkdown(text);
        return parse(text, ...rest);
      }) as never;
    },
  };
});

describe("parseNote", () => {
  it("splits the frontmatter from the body", () => {
    const note = parseNote("experience/roles/example-role.md", "---\ntype: role\ntitle: Engineer\n---\n\n# Body\n");

    expect(note.slug).toBe("example-role");
    expect(note.type).toBe("role");
    expect(note.frontmatter.title).toBe("Engineer");
    expect(note.body.trim()).toBe("# Body");
  });

  it("gives a note with no frontmatter a null type", () => {
    expect(parseNote("README.md", "# Title\n").type).toBeNull();
  });
});

describe("findLinks", () => {
  it("finds a wikilink, its anchor and ignores its label", () => {
    const links = findLinks("See [[example-role#cut-build-time|the build work]] and [[example-story]].");

    expect(links).toEqual([
      { target: "example-role", anchor: "cut-build-time" },
      { target: "example-story", anchor: null },
    ]);
  });

  it("skips a wikilink in code", () => {
    expect(findLinks("Write `[[slug]]` to link.\n\n```\n[[other]]\n```\n")).toEqual([]);
  });

  // A save builds each stored text again, and this read blocked the API for seconds (JOSA-15).
  it("does not read a text with no link as markdown", () => {
    const listing = "## About the role\n\nYou build APIs [remote] with [our team](https://example.com/team).\n";

    expect(findLinks(listing)).toEqual([]);
    expect(readAsMarkdown).not.toHaveBeenCalledWith(listing);
  });

  // A save must give the same links as a full read of the text: markdown can write "[" in other ways.
  it.each([
    String.raw`\[\[example-story]]`,
    String.raw`[\[example-story]]`,
    "&#91;&#91;example-story]]",
    "[&#x5B;example-story]]",
    "&lbrack;&lsqb;example-story]]",
  ])("finds the link that markdown reads in %s", (body) => {
    expect(findLinks(body)).toEqual([{ target: "example-story", anchor: null }]);
  });
});

describe("findRevisits", () => {
  it("finds each key whose comment has the tag, and returns the comment without the tag", () => {
    const frontmatter = "type: project\nstart: 2020-01    # semester 2 #revisit exact months\nend: 2020-05 # checked\n";

    expect(findRevisits(frontmatter)).toEqual([{ field: "start", text: "semester 2 exact months" }]);
  });

  it("finds a comment that is only the tag", () => {
    expect(findRevisits("end: 2020-05 #revisit")).toEqual([{ field: "end", text: "" }]);
  });

  it("does not read a tag in a value as a comment", () => {
    expect(findRevisits('team: "the#revisit team"')).toEqual([]);
  });
});

describe("parseNote, a second time", () => {
  it("finds the revisit marks again in the same text", () => {
    const source = "---\ntype: project\nstart: 2020-01    # semester 2 #revisit\n---\nBody\n";

    parseNote("experience/projects/a.md", source);
    const second = parseNote("experience/projects/a.md", source);

    expect(second.revisits).toEqual([{ field: "start", text: "semester 2" }]);
  });
});
