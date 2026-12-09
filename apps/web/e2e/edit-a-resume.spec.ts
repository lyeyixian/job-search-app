import { readFile } from "node:fs/promises";
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";

// One test for each criterion of docs/features/edit-a-resume.md, with the same name. Claude Code
// edits a resume through the MCP tools of the API, so each test calls the tools as Claude Code
// does, then looks at the resume tab. The fixture vault has a stand-in for the render script: its
// PDF holds the name and the title line in plain text. The tests change the database of the dev
// API, so the "writes" projects run them after all other tests.

const API = "http://localhost:3001/api";
const SLUG = "northgate-systems-software-engineer";
const PAGE = `/applications/${SLUG}`;

test.describe.configure({ mode: "serial" });

type ToolResult = { isError?: boolean; content: { type: string; text: string }[]; structuredContent?: unknown };

async function callTool(request: APIRequestContext, name: string, args: Record<string, string>): Promise<ToolResult> {
  const response = await request.post(`${API}/mcp`, {
    headers: { Accept: "application/json, text/event-stream" },
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()).result;
}

async function getResume(request: APIRequestContext): Promise<string> {
  const result = await callTool(request, "get_resume", { slug: SLUG });
  expect(result.isError).toBeFalsy();
  return (result.structuredContent as { resume: { yaml: string } }).resume.yaml;
}

/** The text of the resume that the download of the resume tab gives. */
async function downloadedResume(page: Page): Promise<string> {
  await page.goto(PAGE);
  await page.getByRole("tab", { name: "Resume" }).click();
  const resume = page.getByTestId("resume");
  await expect(resume).toHaveAttribute("data-state", "ready");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    resume.getByRole("link", { name: "Download the resume" }).click(),
  ]);
  return readFile(await download.path(), "latin1");
}

let original: string;

test.beforeAll(async ({ request }) => {
  original = await getResume(request);
});

test.afterAll(async ({ request }) => {
  await callTool(request, "save_resume", { slug: SLUG, yaml: original });
});

const retitled = (yaml: string, title: string) => yaml.replace(/title_line: .*/, `title_line: ${title}`);

test("edit-a-resume 1: claude code reads the resume text", async ({ request }) => {
  const yaml = await getResume(request);
  expect(yaml).toContain("name: Alex Tan");
  expect(yaml).toMatch(/title_line: .+/);
});

test("edit-a-resume 2: claude code makes the resume again", async ({ page, request }) => {
  const result = await callTool(request, "save_resume", {
    slug: SLUG,
    yaml: retitled(await getResume(request), "Tuned Systems Engineer"),
  });
  expect(result.isError).toBeFalsy();
  expect(result.structuredContent).toEqual({ resume: { slug: SLUG, pdf: `/api/applications/${SLUG}/resume.pdf` } });

  expect(await downloadedResume(page)).toContain("Tuned Systems Engineer");
});

test("edit-a-resume 3: a resume that does not fit on one page", async ({ page, request }) => {
  await callTool(request, "save_resume", { slug: SLUG, yaml: retitled(original, "Before Pages") });
  const bullet = "      - text: Cut the build time.\n        source: northwind-software-engineer#cut-build-time\n";
  const long = retitled(original, "Too Long").replace("    bullets:\n", `    bullets:\n${bullet.repeat(6)}`);

  const result = await callTool(request, "save_resume", { slug: SLUG, yaml: long });
  expect(result.isError).toBe(true);
  expect(result.content[0]?.text).toBe("resume_rejected: The resume is 2 pages. It must fit on 1 page.");

  const shown = await downloadedResume(page);
  expect(shown).toContain("Before Pages");
  expect(shown).not.toContain("Too Long");
});

test("edit-a-resume 4: a bullet that names no achievement of the vault", async ({ page, request }) => {
  await callTool(request, "save_resume", { slug: SLUG, yaml: retitled(original, "Before Bullets") });
  const broken = retitled(original, "Bad Bullet").replace(
    "northwind-software-engineer#service-catalogue",
    "northwind-software-engineer#on-call",
  );

  const result = await callTool(request, "save_resume", { slug: SLUG, yaml: broken });
  expect(result.isError).toBe(true);
  expect(result.content[0]?.text).toBe(
    "resume_rejected: Experience 1, bullet 2: no achievement with this name: northwind-software-engineer#on-call",
  );

  const shown = await downloadedResume(page);
  expect(shown).toContain("Before Bullets");
  expect(shown).not.toContain("Bad Bullet");
});

test("edit-a-resume 5: text that the app cannot read", async ({ page, request }) => {
  await callTool(request, "save_resume", { slug: SLUG, yaml: retitled(original, "Before Text") });

  const unreadable = await callTool(request, "save_resume", { slug: SLUG, yaml: "header:\n  name: [Alex\n" });
  expect(unreadable.isError).toBe(true);
  expect(unreadable.content[0]?.text).toMatch(/^resume_rejected: Line \d+: the text is not valid YAML/);

  const noTitle = await callTool(request, "save_resume", {
    slug: SLUG,
    yaml: original.replace(/ {2}title_line: .*\n/, ""),
  });
  expect(noTitle.content[0]?.text).toBe("resume_rejected: The resume has no title_line. Each resume needs it.");

  expect(await downloadedResume(page)).toContain("Before Text");
});

test("edit-a-resume 6: a new run of the resume skill replaces the edit", async ({ page, request }) => {
  await callTool(request, "save_resume", { slug: SLUG, yaml: retitled(original, "Hand Edit") });
  // The resume skill saves its resume through the same tool.
  await callTool(request, "save_resume", { slug: SLUG, yaml: retitled(original, "Skill Run") });

  const shown = await downloadedResume(page);
  expect(shown).toContain("Skill Run");
  expect(shown).not.toContain("Hand Edit");
});
