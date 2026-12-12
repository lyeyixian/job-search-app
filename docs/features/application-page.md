# Application page

The application page shows the facts about one application, its fit analysis and its tailored
resume. You use it to decide if you will apply, and to prepare when you do. You read the posting on
the job board.

**As** the person who runs this job search,
**I want** to read the fit analysis and the tailored resume of one application in one place,
**so that** I can decide what to do with the application and prepare for it.

## Acceptance criteria

### 1. See the facts of the application

- **Given** I open the page of an application
- **When** I look at the top of the page
- **Then** I see the company, the title, the region and the status
- **And** I see the verdict, the direction check, the day it was captured and the day of the last
  fit analysis

### 2. Open the posting on the job board

- **Given** the application has a link to the posting on the job board
- **When** I select the link
- **Then** the job board opens in a new tab
- **Given** the application has no link
- **When** I look at the top of the page
- **Then** the page shows no link and no empty space for one

### 3. Read the fit analysis and the resume as two parts

- **Given** I am on the page of an application
- **When** I look at the page
- **Then** the fit analysis and the resume are two tabs, and one tab shows at a time
- **And** I can go to each tab with one selection
- **And** the page does not show the text of the posting

### 4. The fit analysis comes first

- **Given** the application has a fit analysis
- **When** I open the page
- **Then** I see the fit analysis before the resume
- **Given** the application has no fit analysis
- **When** I open the page
- **Then** the page opens at the fit analysis and tells me that no fit analysis exists yet

### 5. Read the requirements table

- **Given** the fit analysis has a requirements table
- **When** I look at the table
- **Then** each requirement shows its kind, its firmness, its grade and its evidence
- **And** I can tell the grades `met`, `partial` and `gap` apart at a glance
- **When** I look at the table on my phone
- **Then** each requirement is a card, and each value has the name of its column
- **And** I can read each requirement in full

### 6. Go from evidence to the achievement

- **Given** a requirement names an achievement as evidence
- **When** I select the evidence
- **Then** I see that achievement in its role note or project note

### 7. Read the gaps

- **Given** the fit analysis lists gaps
- **When** I look at the gaps
- **Then** each gap shows its bridging action, `positioning` or `learning`
- **And** a gap that names no bridging action says so

### 8. See the tailored resume

- **Given** the application has a tailored resume
- **When** I go to the resume part of the page
- **Then** I see the resume as it prints
- **And** I can download it
- **Given** the application has no tailored resume
- **When** I go to the resume part of the page
- **Then** the page tells me that no resume exists yet

### 9. Go to the listing that the application came from

- **Given** I promoted the application from a listing
- **When** I look at the top of the page
- **Then** I see a link to that listing

### 10. Go back to the board

- **Given** I came to the page from the board with filters set
- **When** I go back
- **Then** the board shows the same filters

## Assumptions

- You do not change the posting or the fit analysis by hand. You change only the tailored resume.
- A fit analysis always has the same four parts: the verdict, the direction check, the
  requirements table and the gaps.

## Decisions

- **The fit analysis comes first.** The fit analysis is what you act on.
- **No posting in the app.** You read the posting on the job board. You said on 12 Dec 2026 that
  you do not read it in the app. The vault keeps the text of the posting, because `/fit` and
  `/resume` read it.
- **The page shows the resume as it prints.** The page does not show the text that makes the
  resume. Claude Code edits that text. See [Edit a resume](edit-a-resume.md).
- **No fit analysis from before.** When a new fit analysis replaces an old one, the page shows only
  the new one.
- **No older resume.** The page shows only the current tailored resume. You said on 14 Nov 2026
  that you do not need the older one.
