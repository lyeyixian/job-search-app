import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { config } from "../config.js";
import {
  findApplications,
  getApplicationNote,
  type Result,
  saveApplication,
  setApplicationStatus,
} from "../service/applications.js";
import {
  addCompany,
  getCompanyListings,
  getListingRecord,
  getWatchlist,
  linkApplication,
  recordSweep,
  saveListings,
  today,
  updateWatchlist,
} from "../service/market.js";
import { getResumeText, saveResume } from "../service/resumes.js";
import type { ApplicationSummary } from "../vault/applications.js";
import { MODES } from "../vault/market.js";
import { DIRECTIONS, REGIONS, STATUSES, VERDICTS } from "../vault/schema.js";
import { TRIAGES } from "../vault/shortlist.js";
import type { VaultStore } from "../vault/store.js";

/** The fields of an application that a tool returns. Enough to name it and to pass its slug on. */
function brief({ slug, company, title, status, verdict }: ApplicationSummary) {
  return { slug, company, title, status, verdict };
}

function answer<T>(result: Result<T, string>, shape: (value: T) => Record<string, unknown>) {
  if (!result.ok) {
    return { isError: true, content: [{ type: "text" as const, text: `${result.code}: ${result.detail}` }] };
  }
  const structured = shape(result.value);
  return { content: [{ type: "text" as const, text: JSON.stringify(structured) }], structuredContent: structured };
}

/** The MCP server, with a few tools that each do one task. See ADR-0026. */
export function createMcpServer(store: VaultStore, renderCommand = config.resumeRender): McpServer {
  const server = new McpServer({ name: "job-search", version: "0.1.0" });

  server.registerTool(
    "find_applications",
    {
      title: "Find applications",
      description:
        "Find job applications by company, role title or status. Returns each match with its slug, best fit first. " +
        "Use it to get the slug before you change an application. With no input, returns all applications.",
      inputSchema: {
        text: z
          .string()
          .optional()
          .describe("Words that the company or the role title must contain, for example 'example co platform'."),
        status: z.enum(STATUSES).optional().describe("Only applications with this status."),
      },
      annotations: { readOnlyHint: true },
    },
    async (query) =>
      answer(findApplications(store, query), (applications) => ({ applications: applications.map(brief) })),
  );

  server.registerTool(
    "set_application_status",
    {
      title: "Set the status of an application",
      description:
        "Set the status of one job application, for example to 'applied' after the owner sends the application. " +
        "The board in the app shows the new status at once. Get the slug from find_applications.",
      inputSchema: {
        slug: z.string().describe("The slug of the application, from find_applications."),
        status: z.enum(STATUSES).describe("The new status."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ slug, status }) =>
      answer(await setApplicationStatus(store, slug, status), (application) => ({ application: brief(application) })),
  );

  const company = z.string().describe("The slug of the company, from get_watchlist, for example 'example-co'.");
  const day = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("The day of the sweep as YYYY-MM-DD. Today if left out.");
  const watchlistFields = {
    board: z.string().optional().describe("The web address of the job board."),
    recipe: z.string().optional().describe("The query parameters that work on the job board, as markdown."),
    rendering: z.string().optional().describe("How a sweep gets the results and the bodies, as markdown."),
    needsBrowser: z.boolean().optional().describe("True if a sweep needs a real browser for this job board."),
    notes: z.string().optional().describe("The quirks of the company, as markdown."),
    pay: z.string().optional().describe("What is known about the pay, as markdown."),
    remote: z.string().optional().describe("What is known about remote work, as markdown."),
    mode: z
      .enum(MODES)
      .optional()
      .describe("'active' companies are in a scan of all companies. 'watch' companies are scanned only by name."),
  };

  server.registerTool(
    "get_watchlist",
    {
      title: "Get the watchlist",
      description:
        "Get the watchlist entry of one company, or of each company: the job board, the recipe, the rendering, " +
        "the quirks, the mode, and the newest entry of the sweep log. A scan reads it before it sweeps a job board.",
      inputSchema: { company: company.optional().describe("The slug of one company. Leave out for all companies.") },
      annotations: { readOnlyHint: true },
    },
    async (input) => answer(getWatchlist(store, input.company), (companies) => ({ companies })),
  );

  server.registerTool(
    "get_company_listings",
    {
      title: "Get the listings of a company",
      description:
        "Get each listing that the market scan has for one company, with its triage, reason, first-seen and " +
        "last-seen days, state and application. A scan compares the job board with this list.",
      inputSchema: { company },
      annotations: { readOnlyHint: true },
    },
    async (input) =>
      answer(getCompanyListings(store, input.company), (listings) => ({
        listings: listings.map(({ warnings: _warnings, application, ...row }) => ({
          ...row,
          application: application?.slug ?? null,
        })),
      })),
  );

  server.registerTool(
    "save_listings",
    {
      title: "Save the listings of a sweep",
      description:
        "Save listings that a sweep found on a job board, with the triage of each. A new listing needs its full body, " +
        "which is saved one time and never changed. A listing that is there gets the new triage, reason and last-seen " +
        "day. Save in batches of about 10 while you triage, so that a stop keeps the work. Running the same save again " +
        "gives the same result.",
      inputSchema: {
        company,
        day,
        listings: z
          .array(
            z.object({
              slug: z.string().describe("'<kebab-title>-<board-id>', for example 'backend-engineer-1001'."),
              title: z.string(),
              level: z.string().describe("The level label from the job board, not your opinion."),
              triage: z.enum(TRIAGES),
              reason: z.string().describe("One line that names what decided the triage."),
              boardId: z.string().optional(),
              url: z.string().optional().describe("The web address of the listing on the job board."),
              region: z.string().optional().describe("'sg', 'remote' or the slug of a different place."),
              body: z
                .string()
                .optional()
                .describe(
                  "The job body verbatim as fetched, as markdown, without the title. Needed for a new listing.",
                ),
            }),
          )
          .max(50),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async (input) =>
      answer(await saveListings(store, input.company, input.day ?? today(), input.listings), (result) => result),
  );

  server.registerTool(
    "record_sweep",
    {
      title: "Record a sweep",
      description:
        "Call this once at the end of a sweep, after each listing is saved. Adds the entry to the sweep log, and sets " +
        "each open listing that the sweep did not find to 'closed', or to 'unknown' if the recipe changed since the " +
        "last sweep. Do not call it for a sweep that stopped before it listed all the results.",
      inputSchema: {
        company,
        day,
        log: z
          .string()
          .describe(
            "The entry: the recipe exactly, the totals, the bodies fetched, new and gone. One line of markdown.",
          ),
        recipeChanged: z.boolean().describe("True if the recipe differs from the recipe in the last sweep entry."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async (input) =>
      answer(
        await recordSweep(store, input.company, input.day ?? today(), input.log, input.recipeChanged),
        (result) => result,
      ),
  );

  server.registerTool(
    "update_watchlist",
    {
      title: "Update the watchlist of a company",
      description:
        "Change what the watchlist says about a company, for example a recipe that works now, a new quirk, or a " +
        "change in how the job board renders. Only the fields that you give change.",
      inputSchema: { company, ...watchlistFields },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ company: slug, ...change }) =>
      answer(await updateWatchlist(store, slug, change), (watchlist) => ({ company: watchlist })),
  );

  server.registerTool(
    "add_company",
    {
      title: "Add a company to the watchlist",
      description: "Add a company to the watchlist, with the mode 'active' unless you give a different mode.",
      inputSchema: { name: z.string().min(1).describe("The name of the company."), ...watchlistFields },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async ({ name, ...watchlist }) => answer(await addCompany(store, name, watchlist), (added) => ({ company: added })),
  );

  server.registerTool(
    "get_listing",
    {
      title: "Get a listing",
      description:
        "Get one listing with its full posting text, its triage and its application. /fit --listing reads the " +
        "posting from here.",
      inputSchema: { company, slug: z.string().describe("The slug of the listing, from get_company_listings.") },
      annotations: { readOnlyHint: true },
    },
    async (input) =>
      answer(
        getListingRecord(store, input.company, input.slug),
        ({ warnings: _warnings, application, ...listing }) => ({
          listing: { ...listing, application: application?.slug ?? null },
        }),
      ),
  );

  server.registerTool(
    "link_application",
    {
      title: "Link a listing to its application",
      description:
        "Write the slug of the application that a listing became. save_application already does this for an " +
        "application with a source listing. Give no application to remove the link.",
      inputSchema: {
        company,
        slug: z.string().describe("The slug of the listing."),
        application: z.string().nullable().describe("The slug of the application, or null."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async (input) =>
      answer(await linkApplication(store, input.company, input.slug, input.application), ({ slug, application }) => ({
        listing: { slug, application: application?.slug ?? null },
      })),
  );

  server.registerTool(
    "get_application",
    {
      title: "Get an application",
      description:
        "Get one application as /fit wrote it: its frontmatter and its note body, which is the posting text and " +
        "the ## Fit analysis section. /fit reads it to analyze an application again. /resume reads the posting " +
        "and the fit analysis from here.",
      inputSchema: { slug: z.string().describe("The slug of the application, from find_applications.") },
      annotations: { readOnlyHint: true },
    },
    async ({ slug }) => answer(getApplicationNote(store, slug), (note) => ({ application: note })),
  );

  server.registerTool(
    "save_application",
    {
      title: "Save an application",
      description:
        "Create an application, or replace all of the application with the same slug, with its fit analysis. " +
        "/fit calls it one time, at the end, in place of a write of posting.md. An application that exists keeps " +
        "its status; a new one starts as analyzed. With a sourceListing, the listing links to the application in " +
        "the same step, so /fit --listing needs no link_application call.",
      inputSchema: {
        slug: z.string().describe("<company>-<title> in kebab-case, for example 'example-co-platform-engineer'."),
        company: z.string(),
        title: z.string(),
        region: z.enum(REGIONS),
        url: z.string().nullable().describe("The web address of the posting, or null."),
        sourceListing: z
          .string()
          .nullable()
          .describe("<company>/<listing-slug> when /fit --listing promotes a listing. Null for a pasted posting."),
        captured: z.string().describe("The day that the application was created, YYYY-MM-DD."),
        verdict: z.enum(VERDICTS).nullable(),
        direction: z.enum(DIRECTIONS).nullable(),
        analyzed: z.string().nullable().describe("The day of the fit analysis, YYYY-MM-DD."),
        body: z
          .string()
          .describe("The posting text, verbatim, then the ## Fit analysis section. Markdown, with no frontmatter."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async (input) =>
      answer(await saveApplication(store, input), (application) => ({ application: brief(application) })),
  );

  server.registerTool(
    "get_resume",
    {
      title: "Get a resume",
      description:
        "Get the resume.yaml of the tailored resume of one application: the text that made the PDF that the app " +
        "shows. Read it before you edit a resume with save_resume. tools/resume/resume.typ in the vault defines " +
        "its keys.",
      inputSchema: { slug: z.string().describe("The slug of the application, from find_applications.") },
      annotations: { readOnlyHint: true },
    },
    async ({ slug }) => answer(await getResumeText(store, slug), (yaml) => ({ resume: { slug, yaml } })),
  );

  server.registerTool(
    "save_resume",
    {
      title: "Save a resume",
      description:
        "Make the tailored resume PDF of one application from a resume.yaml, and save both. The app runs the " +
        "render script of the vault: the bullet check, the one-page cap and the Typst compile. If a check fails, " +
        "nothing is saved, the app keeps the resume from before, and the error lists each problem, one on each " +
        "line. Correct them and call again. Use it for a hand edit of a resume, and at the end of /resume in place " +
        "of a write of resume.yaml and a run of render.py. A save replaces the resume of the application.",
      inputSchema: {
        slug: z.string().describe("The slug of the application, from find_applications."),
        yaml: z.string().describe("All of the resume.yaml, with the keys of tools/resume/resume.typ."),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ slug, yaml }) =>
      answer(await saveResume(store, renderCommand, slug, yaml), (saved) => ({
        resume: { slug: saved.slug, pdf: `/api/applications/${saved.slug}/resume.pdf` },
      })),
  );

  return server;
}

/** Handles one MCP request. A new server and transport for each request, with no session. */
export async function handleMcpRequest(store: VaultStore, request: Request): Promise<Response> {
  const server = createMcpServer(store);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
