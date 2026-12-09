# Watchlist

The watchlist holds the companies that a scan sweeps, and what you know about the job board of
each one. You add a company on the list of companies, and you edit a company on its listings page.
A scan also saves what it learns about a job board, and you see that in the same place.

**As** the person who runs this job search,
**I want** to add a company to the watchlist and to change what the watchlist says about it,
**so that** each scan sweeps the right job board with the right recipe.

## Acceptance criteria

### 1. Edit the watchlist of a company

- **Given** I am on the listings page of a company that is on the watchlist
- **When** I select `Edit watchlist`
- **Then** I see a form with the job board, the recipe, the rendering, `Needs a browser`, the
  notes, the pay, the remote work and the mode, each with its current value
- **When** I change a value and select `Save`
- **Then** the form closes and the page shows the new value

### 2. Stop an edit

- **Given** I changed a value in the form
- **When** I select `Cancel`
- **Then** the form closes and the page shows the values from before

### 3. A job board that is not a web address

- **Given** the job board in the form does not start with `https://` or `http://`
- **When** I select `Save`
- **Then** I see `The job board must be a web address.` below the job board
- **And** the form stays open with my values

### 4. Add a company

- **Given** I am on the list of companies
- **When** I select `Add a company`, write the name and the job board, and select `Save`
- **Then** the listings page of the new company opens
- **And** it shows the mode `Scan`, the job board, no listings and the scan command of the company

### 5. A company that is already on the watchlist

- **Given** a company with the same name is on the watchlist
- **When** I add a company with that name and select `Save`
- **Then** I see `Name is already on the watchlist.` with the name of the company
- **And** the form stays open with my values

### 6. See what a scan learned about a job board

- **Given** a scan saved a new recipe, rendering or note for a company
- **When** I open the listings page of the company and select `Edit watchlist`
- **Then** I see the values that the scan saved

## Assumptions

- The watchlist has about 120 companies today.
- You cannot remove a company from the watchlist in the app. The mode `Don't scan` keeps a company
  out of a scan of all companies. You can still scan it with its own scan command.
- The labels and texts are my proposals: `Edit watchlist`, `Save`, `Cancel`, `Add a company`,
  `Needs a browser`, `The job board must be a web address.` and `Name is already on the
  watchlist.`

## Decisions

- **The modes are `Scan` and `Don't scan`.** You found `watch` unclear. You chose `Don't scan` on
  8 December 2026.
- **The app owns the watchlist.** A scan saves what it learns about a job board, and you edit the
  rest in the app or through Claude Code on your Mac. Obsidian no longer shows it. You rejected a
  scan that only reports what it learned, and a scan that changes the vault. You chose this on
  8 December 2026.
