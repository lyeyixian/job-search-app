# Company scan

A scan checks the job board of one company for new, changed and closed listings, and triages each
new listing. You start a scan of one company from its listings page, or a scan of all companies
from the list of companies. You watch a scan on the same page where you started it. You use it
when you want fresh listings without a session on your Mac.

**As** the person who runs this job search,
**I want** to scan the job board of one company, or of all companies, from the app,
**so that** the listings are up to date when I look at them.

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

### 8. Start a scan of all companies

- **Given** I am on the list of companies
- **And** no scan of all companies is waiting or running
- **When** I select `Scan all`
- **Then** I see `Scanning 0 of 104 companies`, where 104 is the number of companies in the scan
- **And** `Scan all` is not available until the scan ends
- **And** the listings page of each company in the scan shows the label `Waiting` or `Scanning`

### 9. The companies in a scan of all companies

- **Given** I select `Scan all`
- **When** the scan starts
- **Then** the scan has each company with the mode `Scan`
- **And** the scan does not have a company with the mode `Don't scan`
- **And** the scan does not have a company whose job board needs a browser
- **And** the scan does not have a company that has a scan that is waiting or running
- **And** the scan does not have a company that a scan swept today

### 10. Watch a scan of all companies as it runs

- **Given** a scan of all companies is running
- **When** I look at the list of companies
- **Then** I see `Scanning 12 of 104 companies` and the cost so far in US dollars
- **And** I see the numbers change the moment each company ends, with no reload of the page
- **And** the row of each company that ended shows the new last sweep and the new number of
  listings, with no reload of the page

### 11. See the result of a scan of all companies

- **Given** a scan of all companies ended
- **When** I look at the list of companies
- **Then** I see the label `Done`, the number of companies that the scan swept, the number of new
  listings and the number of listings that closed
- **And** I see the cost of the scan in US dollars and its length in minutes
- **And** I see the name of each company whose scan ended with `Stopped at a limit` or `Failed`,
  with a link to its listings page

### 12. No company needs a scan

- **Given** each company in a scan of all companies has a scan that is waiting or running, or a
  scan swept it today
- **When** I select `Scan all`
- **Then** I see `No company needs a scan today.`
- **And** `Scan all` is available

## Assumptions

- A scan of one company takes 2 to 3 minutes and costs about $1 today. A first scan of a large
  job board costs more, because each listing is new.
- There are about 110 companies with the mode `Scan` today. A scan of one company costs about
  $0.30 in the middle case, so a scan of all of them costs about $33. No limit stops the total.
- All the labels and texts on this page are my proposals: `Scan now`, `Waiting`, `Scanning`,
  `Done`, `Stopped at a limit`, `Failed`, `Scan this job board from Claude Code on your Mac.`,
  `Scan all`, `Scanning 12 of 104 companies` and `No company needs a scan today.`

## Decisions

- **A scan of all companies is one scan for each company.** Each company keeps the limits of 60
  turns and $3, and the scan of all companies has no limit of its own. You rejected a limit of $40
  for all companies, a limit of $10 that stops after about 30 companies, and a scan of only the
  companies that no scan swept in 7 days. You chose this on 9 December 2026.
- **The limits of a scan are 60 turns and $3.** A first scan of a large job board fits in them.
  You rejected 40 turns and $2 as too tight. You chose this on 8 December 2026.
- **You watch the scan as it happens.** The page shows each change the moment it happens. You
  rejected a page that checks for changes at a fixed interval. You chose this on 8 December 2026.
- **A job board that needs a browser is scanned from your Mac.** The app cannot open such a job
  board. You agreed to this on 8 December 2026.
