# Testing

How the code is tested, and how a test maps to the spec. See
[ADR-0011](../adr/0011-three-test-layers.md).

| Layer | Tool | Tests | Runs against | Lives in |
|---|---|---|---|---|
| Unit | Vitest | The parser, the schema check, the link resolver, the queries | Files in `fixtures/vault/` | `apps/api/src/vault/` next to the code |
| API | Vitest | Each endpoint: status codes, and the response against its Zod schema | The API in-process, no network | `apps/api/src/http/` next to the code |
| Browser | Playwright | Each acceptance criterion in the spec | Web, the API and Postgres on ports of their own, a real browser | `apps/web/e2e/` |

## From a criterion to a test

Each numbered criterion in a feature file has one Playwright test with the same name.

```text
docs/features/application-board.md
  ### 2. Finished applications stay out of the way

apps/web/e2e/application-board.spec.ts
  test("application-board 2: finished applications stay out of the way", ...)
```

- One spec file per feature file, with the same name.
- The test title starts with the feature name and the criterion number.
- The criteria in [Every page](../features/every-page.md) have their own spec file.
- Each test runs at a desktop size and a phone size.
- The tests that change data are in `application-board-status.spec.ts`, `watchlist.spec.ts` and
  `company-scan.spec.ts`. They run in the `desktop-writes` and `phone-writes` projects, after all
  other tests, one project at a time and with one Playwright worker. Each test puts the data back.
  The app cannot remove a company, so these files remove the companies that they added in the
  database of the tests with `psql`, and then send a Refresh. The other tests never see the
  changed data.
- The tests of Company scan and Promote a listing check the command that the page shows, and copy
  it. No browser test runs Claude Code or spends money. A criterion that needs a run of Claude Code
  is a skipped test with the reason.
- A criterion that cannot be tested in a browser says so in a skipped test with the reason.
- The browser test of Refresh runs on the fixture vault, where Refresh does not pull. The API
  tests in `apps/api/src/vault/sync.test.ts` make a git repo and a clone of it in a temporary
  folder, and check that a Refresh shows a note that the repo got after the first load.
- The browser test of "The app never changes the vault" compares a hash of the fixture vault before and
  after it uses each feature.

## The services of the browser tests

The browser tests never read or change an app that already runs. `playwright.config.ts` starts
their own Web, API and Postgres for each run. `apps/web/e2e/services.mjs` holds the ports, the
addresses and the database commands. A test takes them from there and does not name a port itself.
[Local development](development.md#browser-tests) has the ports.

- `apps/web/e2e/start-database.mjs` runs first. It stops the run if a port is taken. Then it starts
  an empty Postgres from `compose.dev.yaml`, in the Compose project `job-search-app-e2e`.
- `own-services.spec.ts` covers this setup, not a criterion. It runs before all other tests. It
  writes a company in the database of the tests and reads it through Web. If that fails, no other
  test runs.

## The fixture vault

`fixtures/vault/` is a small made-up vault that follows the vault's schema. It holds no real data.
It has at least one note for each case that a criterion names:

- an application in each status except `offer`, with and without a tailored resume. No
  application has the status `offer`, because a criterion of the board needs an empty column.
- a note with a missing field and a note with a value that the schema does not permit
- a project note with a link that is not a web address, and a listing record with no `board-id`
- an application with a status that the schema does not permit and with no verdict
- a gap that names no bridging action
- a link to a note that does not exist, and a link to an achievement that does not exist
- a story with a link to an achievement, a link with a label, a link to an application, a link to
  a listing, a link to a journal file and a link to a website
- a story whose facts name a role that does not exist, and a role whose facts name a programme
  that does not exist
- a link in the verdict of a fit analysis, and a link in a gap
- a direction with a month as its last update, four sections and a link to a story
- targets with a day as their last update, waves and groups, a company in a list and in a table,
  a company whose name has two parts, a company with text after its name, and two companies that
  the market scan does not have
- an application with a link to the posting, a source listing, each grade and each bridging
  action, and an application with none of these
- an application with no fit analysis, and a fit analysis that writes its gaps as a table
- a company with open, closed, rejected and promoted listings
- three companies with shortlisted listings, one of them with listings first seen on different
  days, and a company with no shortlisted listing
- a closed listing with the triage `shortlist`
- a listing with the state `unknown`, and a sweep log with more than one day for each company
  but one
- a watchlist entry with notes on more than one line, a company with the mode `watch`, and a
  company on the watchlist with no sweep and a job board that needs a browser
- a current role, a programme with two stints, and role notes with and without a `#` heading
- a project of three kinds, one that cannot go on a resume, and one with no link
- three stories with different competencies, one of them from two roles
- a skills inventory with a `Pinned` section and a name on two lines, and a skill that a note
  lists and the inventory does not have
- a `#revisit` tag in the text of a note, and one in a comment of the frontmatter
