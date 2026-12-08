# Company scan

A scan checks the job board of one company for new, changed and closed listings, and triages each
new listing. You start a scan from the listings page of the company, and you watch it on the same
page. You use it when you want fresh listings for one company without a session on your Mac.

**As** the person who runs this job search,
**I want** to scan the job board of one company from the app,
**so that** the listings of that company are up to date when I look at them.

## Acceptance criteria

### 1. Start a scan

- **Given** I am on the listings page of a company that is on the watchlist
- **And** no scan of that company is waiting or running
- **When** I select `Scan now`
- **Then** I see the scan with the label `Waiting` or `Scanning`
- **And** `Scan now` is not available until the scan ends

### 2. Watch a scan as it runs

- **Given** a scan of the company is running
- **When** I look at its listings page
- **Then** I see the label `Scanning` and the minutes since the scan started
- **And** I see the label change to the result the moment the scan ends, with no reload of the page

### 3. See the result of a scan

- **Given** a scan of the company ended with the label `Done`
- **When** I look at its listings page
- **Then** I see the number of listings in scope, the number of new listings and the number of
  listings that closed
- **And** I see the cost of the scan in US dollars and its length in minutes
- **And** the list of listings shows the new listings and the new states with no reload of the page
- **And** the sweeps of the company show the day of this scan first

### 4. Leave a scan and come back

- **Given** I started a scan
- **When** I leave the page and open it again before the scan ends
- **Then** I see the scan with the label `Scanning` and the minutes since it started
- **When** I open the page after the scan ended
- **Then** I see the result of the last scan

### 5. A scan that stops at a limit

- **Given** a scan reached 60 turns or a cost of $3 before it triaged all new listings
- **When** I look at the listings page of the company
- **Then** I see the label `Stopped at a limit` and the limit that it reached
- **And** I see the listings that the scan triaged before it stopped
- **And** `Scan now` is available, and a new scan continues with the listings that are not triaged

### 6. A scan that fails

- **Given** a scan could not finish, for example because the job board did not answer
- **When** I look at the listings page of the company
- **Then** I see the label `Failed` and the reason in one sentence
- **And** the listings that the scan saved before it failed stay, and the other listings are as
  they were before the scan
- **And** `Scan now` is available

### 7. A job board that needs a browser

- **Given** the watchlist says that the job board of the company needs a browser
- **When** I look at its listings page
- **Then** I do not see `Scan now`
- **And** I see the text `Scan this job board from Claude Code on your Mac.`

## Assumptions

- A scan of one company takes 2 to 3 minutes and costs about $1 today. A first scan of a large
  job board costs more, because each listing is new.
- All the labels and texts on this page are my proposals: `Scan now`, `Waiting`, `Scanning`,
  `Done`, `Stopped at a limit`, `Failed` and `Scan this job board from Claude Code on your Mac.`

## Decisions

- **One company at a time comes first.** A scan of more than one company in one action comes
  later. You chose this on 8 December 2026.
- **The limits of a scan are 60 turns and $3.** A first scan of a large job board fits in them.
  You rejected 40 turns and $2 as too tight. You chose this on 8 December 2026.
- **You watch the scan as it happens.** The page shows each change the moment it happens. You
  rejected a page that checks for changes at a fixed interval. You chose this on 8 December 2026.
- **A job board that needs a browser is scanned from your Mac.** The app cannot open such a job
  board. You agreed to this on 8 December 2026.
