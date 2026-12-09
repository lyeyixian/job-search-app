# Promote a listing

You promote a listing from its page. The app makes an application from the listing and writes
its fit analysis. You can promote a listing with any triage, so you can also apply to a listing
that the scan rejected, for example as practice. You watch the fit analysis on the page of the
listing.

**As** the person who runs this job search,
**I want** to make an application from any listing with one action in the app,
**so that** I get a fit analysis for each listing that I want to apply to, without a session on
my Mac.

## Acceptance criteria

### 1. Start a fit analysis

- **Given** I am on the page of a listing that I did not promote
- **And** no fit analysis of that listing is waiting or running
- **When** I select `Create application`
- **Then** I see the fit analysis with the label `Waiting` or `Analyzing`
- **And** `Create application` is not available until the fit analysis ends

### 2. Promote a listing with any triage

- **Given** a listing has the triage `shortlist`, `maybe` or `reject`
- **And** its state is `open` or `unknown`
- **When** I open its page
- **Then** I see `Create application`

### 3. A closed listing cannot be promoted

- **Given** a listing has the state `closed`
- **And** I did not promote it
- **When** I open its page
- **Then** I do not see `Create application`

### 4. Watch a fit analysis as it runs

- **Given** a fit analysis of the listing is running
- **When** I look at the page of the listing
- **Then** I see the label `Analyzing` and the minutes since the fit analysis started
- **And** I see the label change to the result the moment the fit analysis ends, with no reload
  of the page

### 5. See the result of a fit analysis

- **Given** a fit analysis of the listing ended with the label `Done`
- **When** I look at the page of the listing
- **Then** I see the verdict and the direction of the new application
- **And** I see the cost of the fit analysis in US dollars and its length in minutes
- **And** I see the link to the application page in place of `Create application`, with no reload
  of the page

### 6. Find the new application

- **Given** a fit analysis of a listing ended with the label `Done`
- **When** I open the board
- **Then** I see the new application as a card in the `analyzed` column
- **And** its application page shows the posting and the full fit analysis

### 7. Leave a fit analysis and come back

- **Given** I started a fit analysis
- **When** I leave the page and open it again before the fit analysis ends
- **Then** I see the fit analysis with the label `Analyzing` and the minutes since it started
- **When** I open the page after the fit analysis ended
- **Then** I see the result of the fit analysis

### 8. A fit analysis that stops at a limit

- **Given** a fit analysis reached 100 turns or a cost of $3 before it ended
- **When** I look at the page of the listing
- **Then** I see the label `Stopped at a limit` and the limit that it reached
- **And** no application for the listing is on the board
- **And** `Create application` is available

### 9. A fit analysis that fails

- **Given** a fit analysis could not finish
- **When** I look at the page of the listing
- **Then** I see the label `Failed` and the reason in one sentence
- **And** no application for the listing is on the board
- **And** `Create application` is available

### 10. A listing that I promoted already

- **Given** I promoted the listing to an application
- **When** I open the page of the listing
- **Then** I do not see `Create application`
- **And** I see the link to the application page

## Assumptions

- A fit analysis of one listing takes about 3 minutes and costs about $1.40 to $1.60. Two runs
  on 9 December 2026 took 11 and 48 turns.
- All the labels and texts on this page are my proposals: `Create application`, `Waiting`,
  `Analyzing`, `Done`, `Stopped at a limit` and `Failed`.
- A listing with the state `unknown` can still be promoted, because the job board can still have
  it. This is my proposal.
- The limits of 100 turns and $3 are my proposal. The cost is the real limit, because the number of turns varies a lot from one run to the next.

## Decisions

- **The action is on the page of the listing.** You chose a button in the app over the command
  on your Mac on 9 December 2026.
- **The triage does not limit the action.** You want to apply to a rejected listing as practice,
  and to a listing with the triage `maybe`. You asked for this on 9 December 2026.
- **A closed listing cannot be promoted.** Its posting is not on the job board anymore, so you
  cannot apply to it. You chose this on 9 December 2026.
