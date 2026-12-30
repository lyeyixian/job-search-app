# Promote a listing

You promote a listing to an application in Claude Code. The page of the listing gives
you the command to run. You can promote a listing with any triage, so you can also apply to a
listing that the scan rejected, for example as practice.

**As** the person who runs this job search,
**I want** to get the command that promotes a listing from the page of the listing,
**so that** I get an application with a fit analysis for each listing that I want to apply to.

## Acceptance criteria

### 1. Copy the promote command

- **Given** I am on the page of a listing that I did not promote
- **And** its state is `open` or `unknown`
- **When** I look at the page
- **Then** I see the command `/fit --listing <company>/<listing>`, for example
  `/fit --listing kestrel-pay/backend-engineer-1001`
- **When** I select `Copy`
- **Then** the command is on my clipboard, and the button shows `Copied`

### 2. Promote a listing with any triage

- **Given** a listing has the triage `shortlist`, `maybe` or `reject`
- **And** its state is `open` or `unknown`
- **When** I open its page
- **Then** I see the promote command

### 3. A closed listing cannot be promoted

- **Given** a listing has the state `closed`
- **And** I did not promote it
- **When** I open its page
- **Then** I do not see the promote command

### 4. Find the new application

- **Given** I ran the promote command of a listing in Claude Code, and it ended
- **When** I open the board
- **Then** I see the new application as a card in the `analyzed` column
- **And** its application page shows the full fit analysis

### 5. A listing that I promoted already

- **Given** I promoted the listing to an application
- **When** I open the page of the listing
- **Then** I do not see the promote command
- **And** I see the link to the application page

## Assumptions

- A fit analysis of one listing takes about 3 minutes. Two runs on 9 December 2026 took 11 and
  48 turns.
- The labels `Copy` and `Copied` are my proposals.
- A listing with the state `unknown` can still be promoted, because the job board can still have
  it. This is my proposal.

## Decisions

- **The fit analysis runs in Claude Code.** It uses your subscription, on your Mac or through
  Infinitary on the home server ([ADR-0037](../adr/0037-agent-work-runs-on-a-schedule-on-the-home-server.md)). You rejected a fit analysis in the app with an
  API key, which cost about $1.50 for each listing. You chose this on 9 December 2026.
- **The command is on the page of the listing.** You asked for the action on that page on 9
  December 2026.
- **The triage does not limit the action.** You want to apply to a rejected listing as practice,
  and to a listing with the triage `maybe`. You asked for this on 9 December 2026.
- **A closed listing cannot be promoted.** Its posting is not on the job board anymore, so you
  cannot apply to it. You chose this on 9 December 2026.
