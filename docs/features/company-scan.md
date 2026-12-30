# Company scan

A scan checks the job board of one company for new, changed and closed listings, and triages each
new listing. You run a scan in Claude Code. The listings page of the company gives you
the command to run, and shows the result after the scan.

**As** the person who runs this job search,
**I want** to get the scan command of a company from its listings page,
**so that** I can bring the listings of that company up to date in Claude Code.

## Acceptance criteria

### 1. Copy the scan command

- **Given** I am on the listings page of a company that is on the watchlist
- **When** I look at the page
- **Then** I see the command `/scan <company>` with the short name of the company, for example
  `/scan kestrel-pay`
- **When** I select `Copy`
- **Then** the command is on my clipboard, and the button shows `Copied`

### 2. See the result of a scan

- **Given** I ran the scan command of a company in Claude Code, and the scan ended
- **When** I open the listings page of the company, or reload it
- **Then** the list of listings shows the new listings and the new states
- **And** the sweeps of the company show the day of this scan first

### 3. A company that is not on the watchlist

- **Given** a company is not on the watchlist
- **When** I open its listings page
- **Then** I do not see a scan command

## Assumptions

- The labels `Copy` and `Copied` are my proposals.

## Decisions

- **Scans run in Claude Code.** They use your subscription and save to the app. You rejected a
  scan in the app with an API key, which cost about $0.30 for each company. You chose this on 9
  December 2026. Infinitary runs them on a schedule on the home server, as [ADR-0037](../adr/0037-agent-work-runs-on-a-schedule-on-the-home-server.md)
  records. You chose the schedule on 28 December 2026.
- **One company at a time from the page.** `/scan` with no company in Claude Code scans each
  company that has the mode `Scan`. You chose this on 9 December 2026.
- **A job board that needs a browser is scanned with the browser of Infinitary.** You agreed to
  Chrome on your Mac on 8 December 2026. [ADR-0037](../adr/0037-agent-work-runs-on-a-schedule-on-the-home-server.md) changes the browser on 30 December
  2026.
