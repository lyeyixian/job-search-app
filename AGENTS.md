# Job search app

A web app that shows a private markdown vault in a browser: job applications, a market scan,
experience notes and the plan of the search. The app never writes to the vault. The only data it
changes is the status of an application, which the database owns.

The app is two services in one repo. **Web** is a Next.js app that renders pages. **API** is a
Hono service that owns the vault clone and serves a REST API.

## Read before you change something

| To learn | Read |
|---|---|
| What the app does for the person | `docs/features/`, one file per feature, with numbered acceptance criteria |
| How the app is built | `docs/architecture/README.md`, then the page for your area |
| Why a choice was made | `docs/adr/`, one file per decision |
| The shape of the API | `docs/api/openapi.json`, generated from the code |
| The terms: application, verdict, listing, triage | The glossary of the vault. Ask the owner if you cannot read it. |

## Rules

- This repo is public. Do not commit vault content, personal data, keys or tokens. Tests and
  examples use the made-up notes in `fixtures/vault/`.
- `apps/web` and `apps/api` do not import from each other. Web learns the API from
  `docs/api/openapi.json`.
- In the API, `src/vault/` does not import from `src/http/`.
- Do not edit `docs/api/openapi.json` or the generated Web types by hand. Run `pnpm openapi`.
- Web decides what to show from the `code` of an API error, not from its text.
- Logs do not hold note content.

## What only the owner approves

The owner approves each change to `docs/adr/` and `docs/features/`. The owner reads these changes
in the pull request and decides to merge or not. Keep all other docs the same as the code, with
no approval.

- In the description of the pull request, name each acceptance criterion that you added, changed
  or removed, and each ADR that you added.
- If you find a choice in the build that the owner did not make, stop and ask the owner. Do not
  record your own choice as a decision.

## When you change behaviour

- Change the feature file in `docs/features/` in the same pull request.
- A behaviour that the person sees is an acceptance criterion. Do not write it as a decision or
  an assumption.
- A decision in a feature file is a choice that the owner made. Do not add your own.
- Each acceptance criterion has one Playwright test with the same name:
  `"application-board 2: finished applications stay out of the way"`. Change the test with the
  criterion.
- A feature is done when the tests for its criteria pass.

## When you change the design

- Ask the owner before you make a choice that an ADR records. Add the ADR as a new file in
  `docs/adr/`. Use the next number. Follow the sections of the existing files: Status, Context,
  Decision, Consequences.
- If the owner made the decision or agreed to it in words, write the ADR with the status
  `Accepted`. If the owner did not answer yet, write it with the status `Proposed`, and change
  the status after the owner agrees.
- An approval of a feature or of a pull request does not accept an ADR.
- Do not write code that depends on a proposed ADR.
- Do not write an ADR for a detail of the code that is easy to reverse, such as how a reader
  handles one form of a note. Put that detail on the page in `docs/architecture/`.
- Do not rewrite an accepted ADR. Write a new one, and set the old status to "Superseded by".
- Update the page in `docs/architecture/` that shows the part you changed.
- Start each diagram from a template in `docs/architecture/diagram-templates.md`. Keep the theme
  line and the style lines as they are.

## Commits and pull request titles

- Write each commit message and each pull request title as a
  [Conventional Commit](https://www.conventionalcommits.org/en/v1.0.0/): `type(scope): subject`.
  A squash merge puts the pull request title on `main`.
- The types are `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `build`, `ci` and `chore`.
- The scope is `web` or `api`. Omit the scope if the change is in both apps or in neither.
- Example: `feat(web): show the application board`.

## Commands

| Command | Result |
|---|---|
| `pnpm install` | Installs both apps |
| `pnpm dev` | Starts the API and Web on the fixture vault |
| `pnpm dev:worker` | Starts the worker with a stand-in agent that needs no key |
| `pnpm test` | Runs the unit tests and the API tests |
| `pnpm e2e` | Runs the browser tests |
| `pnpm openapi` | Writes the OpenAPI document and the Web types again |
| `pnpm lint` | Runs Biome and the type check |
| `pnpm format` | Lets Biome fix the format and the import order |
| `pnpm docs:check` | Checks the links between docs and parses each Mermaid diagram |

Run `pnpm lint`, `pnpm test`, `pnpm openapi` and `pnpm e2e` before you open a pull request. Run
`pnpm docs:check` if you changed a doc. The pull request
checks are in `docs/architecture/checks.md`.
